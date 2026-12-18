import { createCipheriv, createDecipheriv, randomBytes, scrypt } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { promisify } from 'node:util'

const derive = promisify(scrypt)
const settings = { N: 2 ** 17, r: 8, p: 1, maxmem: 192 * 1024 * 1024 }
const encoding = 'base64url'
const bytes = (value) => Buffer.from(value, encoding)
const validName = name => typeof name === 'string' && name.trim() && Array.from(name).length <= 40 &&
  !/[\u0000-\u001f\u007f]/u.test(name)
const validPassword = value => typeof value === 'string' && value.trim() &&
  Array.from(value).length >= 12 && Array.from(value).length <= 128

export class AccountError extends Error {
  constructor(status, message) { super(message); this.status = status }
}

// Only the wrapped random data key is persisted. Rewrapping the same key
// preserves encrypted browser data, including copies in other browser profiles.
async function wrap(username, password, key) {
  const salt = randomBytes(16), iv = randomBytes(12)
  const secret = await derive(password, salt, 32, settings)
  try {
    const cipher = createCipheriv('aes-256-gcm', secret, iv)
    cipher.setAAD(Buffer.from(username))
    const sealed = Buffer.concat([cipher.update(key), cipher.final(), cipher.getAuthTag()])
    return { version: 1, username, salt: salt.toString(encoding), iv: iv.toString(encoding), sealed: sealed.toString(encoding) }
  } finally { secret.fill(0) }
}

async function unwrap(record, password) {
  const secret = await derive(password, bytes(record.salt), 32, settings)
  try {
    const sealed = bytes(record.sealed)
    const decipher = createDecipheriv('aes-256-gcm', secret, bytes(record.iv))
    decipher.setAAD(Buffer.from(record.username))
    decipher.setAuthTag(sealed.subarray(-16))
    return Buffer.concat([decipher.update(sealed.subarray(0, -16)), decipher.final()])
  } catch { return null }
  finally { secret.fill(0) }
}

export function localAccount(dataDir) {
  const file = join(dataDir, 'account.json')
  let record = null
  try {
    const r = JSON.parse(readFileSync(file, 'utf8'))
    if (r.version !== 1 || !validName(r.username) || bytes(r.salt).length !== 16 ||
        bytes(r.iv).length !== 12 || bytes(r.sealed).length !== 48) throw new Error('Invalid account')
    record = r
  } catch (e) {
    if (e.code !== 'ENOENT') throw new Error('无法读取本机账号文件，请保留原文件并检查权限或备份。')
  }
  function save(next) {
    mkdirSync(dataDir, { recursive: true, mode: 0o700 })
    const data = JSON.stringify(next) + '\n'
    if (!record) {
      // Exclusive creation also guards against a second process doing setup.
      writeFileSync(file, data, { mode: 0o600, flag: 'wx' })
    } else {
      const temp = file + '.' + randomBytes(8).toString('hex')
      writeFileSync(temp, data, { mode: 0o600, flag: 'wx' })
      try { renameSync(temp, file) }
      catch (error) { unlinkSync(temp); throw error }
    }
    record = next
  }

  let busy = false, failures = 0, blockedUntil = 0
  return {
    get username() { return record?.username },
    async verify(action, input) {
      if (busy) throw new AccountError(429, '正在验证，请稍后重试。')
      if (Date.now() < blockedUntil) throw new AccountError(429, '尝试次数较多，请稍后再试。')
      if (action === 'setup' && record) throw new AccountError(409, '本机已设置账号，请刷新后登录。')
      if (action !== 'setup' && !record) throw new AccountError(409, '请先设置本机账号。')
      const username = typeof input.username === 'string' ? input.username.trim() : ''
      if (action === 'setup' && !validName(username)) throw new AccountError(400, '请输入 1 至 40 个字符的用户名。')
      if (action !== 'login' && !validPassword(input.password)) throw new AccountError(400, '密码需要 12 至 128 个字符，不能全为空格。')
      busy = true
      try {
        let key
        if (action === 'setup') {
          key = randomBytes(32)
          save(await wrap(username, input.password, key))
        } else {
          const supplied = action === 'password' ? input.currentPassword : input.password
          key = typeof supplied === 'string' ? await unwrap(record, supplied) : null
          if (!key || (action === 'login' && username !== record.username)) {
            key?.fill(0)
            if (++failures >= 5) blockedUntil = Date.now() + Math.min(60000, 2000 * 2 ** (failures - 5))
            throw new AccountError(401, action === 'password' ? '当前密码不正确。' : '用户名或密码不正确。')
          }
          if (action === 'password') save(await wrap(record.username, input.password, key))
        }
        failures = blockedUntil = 0
        return key
      } finally { busy = false }
    },
  }
}
