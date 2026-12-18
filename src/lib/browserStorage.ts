import { xchacha20poly1305 } from '@noble/ciphers/chacha.js'
import { strFromU8, strToU8 } from 'fflate'

const PREFIX = 'enc:v1:'
const NONCE_SIZE = 24
let accountKey: Uint8Array | undefined

/** Call before mounting the account editor. The key stays in this tab's memory. */
export function enableAccountStorage(key: Uint8Array) {
  if (!(key instanceof Uint8Array) || key.length !== 32) throw new Error('账号存储密钥无效')
  accountKey?.fill(0)
  accountKey = new Uint8Array(key)
}

function seal(name: string, value: string): string {
  if (!accountKey) return value
  const nonce = crypto.getRandomValues(new Uint8Array(NONCE_SIZE))
  const cipher = xchacha20poly1305(accountKey, nonce, strToU8(name))
  // Latin-1 mode in fflate converts binary data in bounded chunks, including large PNGs.
  return PREFIX + btoa(strFromU8(nonce, true) + strFromU8(cipher.encrypt(strToU8(value)), true))
}

function open(name: string, value: string | null): string | null {
  if (value === null || !accountKey) return value
  if (!value.startsWith(PREFIX)) throw new Error('无法识别加密存储格式')
  const encoded = value.slice(PREFIX.length)
  const binary = atob(encoded)
  if (btoa(binary) !== encoded) throw new Error('加密数据编码异常')
  const bytes = strToU8(binary, true)
  const cipher = xchacha20poly1305(accountKey, bytes.subarray(0, NONCE_SIZE), strToU8(name))
  return strFromU8(cipher.decrypt(bytes.subarray(NONCE_SIZE)))
}

// Snapshots remain plaintext in memory so fresh nonces never change conflict
// detection. Propagate read errors to each caller's existing overwrite guard.
export const browserStorage = {
  getItem(name: string) { return open(name, globalThis.localStorage.getItem(name)) },
  setItem(name: string, value: string) { globalThis.localStorage.setItem(name, seal(name, value)) },
  removeItem(name: string) { globalThis.localStorage.removeItem(name) },
}

export function readStorageChange(event: StorageEvent): string | null | undefined {
  try {
    if (event.newValue === null) return null
    return event.key === null ? undefined : open(event.key, event.newValue)
  } catch { return undefined }
}
