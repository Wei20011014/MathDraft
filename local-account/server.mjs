import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { dirname, extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { AccountError, localAccount } from './account.mjs'

const authDir = dirname(fileURLToPath(import.meta.url))
const media = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2', '.svg': 'image/svg+xml' }
const lifetime = 12 * 60 * 60
const randomId = () => randomBytes(32).toString('base64url')

async function readForm(req) {
  if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json') throw new AccountError(415, '请求格式无效。')
  const chunks = []
  let length = 0
  for await (const chunk of req) {
    length += chunk.length
    if (length > 4096) throw new AccountError(413, '输入过长。')
    chunks.push(chunk)
  }
  try {
    const input = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    if (input && typeof input === 'object' && !Array.isArray(input)) return input
  } catch { /* use the same response for invalid bodies */ }
  throw new AccountError(400, '请检查输入后重试。')
}

export function createAccountServer({ dataDir, webDir }) {
  const account = localAccount(dataDir)
  const sessions = new Map()
  function forget(token) {
    sessions.get(token)?.key.fill(0)
    sessions.delete(token)
  }
  function prune() {
    for (const [token, session] of sessions) if (session.until <= Date.now()) forget(token)
  }
  const server = createServer({ requestTimeout: 15000, headersTimeout: 10000 }, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
    function json(status, data) {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify(data))
    }
    function send(dir, file) {
      let body = readFileSync(join(dir, file))
      if (file === 'index.html') {
        body = body.toString().replace('</head>', '<meta name="mathdraft-account" content="local"></head>')
      }
      res.writeHead(200, { 'Content-Type': media[extname(file)] })
      res.end(body)
    }
    function redirect(path) {
      res.writeHead(303, { Location: path })
      res.end()
    }
    try {
      const port = req.socket.localPort
      const host = '127.0.0.1:' + port
      if (req.headers.host !== host || req.socket.remoteAddress !== '127.0.0.1') throw new AccountError(403, '仅限本机访问。')
      const origin = 'http://' + host
      if ((req.method === 'POST' || req.headers.origin) && req.headers.origin !== origin)
        throw new AccountError(403, '请在墨算本机页面进行操作。')
      const path = req.url.split('?')[0]
      const name = 'mathdraft_local_' + port + '='
      const token = req.headers.cookie?.split(/;\s*/).find(value => value.startsWith(name))?.slice(name.length)
      prune()
      const session = sessions.get(token)
      const cookie = (value, age) => res.setHeader('Set-Cookie',
        name + value + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' + age)
      if (req.method === 'POST') {
        const input = await readForm(req)
        if (path === '/auth/logout') {
          forget(token)
          cookie('', 0)
          return json(200, { ok: true })
        }
        if (path === '/auth/open' || path === '/auth/password') {
          if (!session) throw new AccountError(401, '请重新登录。')
          if (path === '/auth/open') return json(200, {
            username: account.username, key: session.key.toString('base64'), tag: session.tag, until: session.until,
          })
        }
        if (!['/auth/login', '/auth/setup', '/auth/password'].includes(path)) throw new AccountError(404, '没有这个地址。')
        const key = await account.verify(path.slice(6), input)
        if (path === '/auth/password') for (const id of sessions.keys()) forget(id)
        else forget(token)
        if (sessions.size >= 24) forget(sessions.keys().next().value)
        const id = randomId()
        sessions.set(id, { key, until: Date.now() + lifetime * 1000, tag: randomId() })
        cookie(id, lifetime)
        return json(200, { ok: true })
      }
      if (!['GET', 'HEAD'].includes(req.method)) throw new AccountError(405, '不支持的操作。')
      if (path === '/auth/status') return json(200, {
        configured: Boolean(account.username), authenticated: Boolean(session),
        ...(session && { username: account.username, tag: session.tag }),
      })
      if (path === '/login' || (session && path === '/account')) return send(authDir, 'auth.html')
      if (path === '/auth.css' || path === '/auth.js') return send(authDir, path.slice(1))
      if (path === '/favicon.svg') return send(webDir, 'favicon.svg')
      if (!session) {
        if (['/', '/account', '/index.html'].includes(path)) return redirect('/login')
        throw new AccountError(401, '请先登录。')
      }
      if (path === '/' || path === '/index.html') return send(webDir, 'index.html')
      if (/^\/(?:assets|fonts)\/[a-zA-Z0-9_-]+\.(?:js|css|woff2|svg)$/.test(path)) return send(webDir, path.slice(1))
      throw new AccountError(404, '没有这个地址。')
    } catch (error) {
      if (error instanceof AccountError) return json(error.status, { error: error.message })
      if (error.code === 'ENOENT') return json(404, { error: '找不到文件。' })
      json(500, { error: '本机服务未能完成操作，请检查存储空间和账号目录权限。' })
    }
  })
  const cleanup = setInterval(prune, 60000).unref()
  server.on('close', () => {
    clearInterval(cleanup)
    for (const id of sessions.keys()) forget(id)
  })
  return server
}
