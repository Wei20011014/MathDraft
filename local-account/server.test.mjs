import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { createAccountServer } from './server.mjs'

// Keep the password operations sequential and never use the application's directories.
test('local account setup, protected files, restart and session lifecycle', async t => {
  const root = await mkdtemp(join(tmpdir(), 'mathdraft-account-test-'))
  const dataDir = join(root, 'data')
  const webDir = join(root, 'web')
  let server, origin
  async function stop() {
    if (server?.listening) await new Promise((resolve, reject) =>
      server.close(error => error ? reject(error) : resolve()))
  }
  t.after(async () => {
    try { await stop() }
    finally { await rm(root, { recursive: true, force: true }) }
  })
  await mkdir(dataDir)
  await mkdir(join(webDir, 'assets'), { recursive: true })
  const index = '<h1>Private editor fixture</h1>'
  const script = 'export const fixture = 42;'
  await writeFile(join(webDir, 'index.html'), index)
  await writeFile(join(webDir, 'assets', 'example.js'), script)

  async function start() {
    server = createAccountServer({ dataDir, webDir })
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    origin = 'http://127.0.0.1:' + server.address().port
  }
  async function request(path, cookie, body, source = origin) {
    const headers = { Origin: source }
    if (cookie) headers.Cookie = cookie
    const options = { headers, redirect: 'manual' }
    if (body !== undefined) {
      options.method = 'POST'
      const form = body instanceof URLSearchParams
      headers['Content-Type'] = form ? 'application/x-www-form-urlencoded' : 'application/json'
      options.body = form ? body.toString() : JSON.stringify(body)
    }
    const response = await fetch(origin + path, options)
    return { status: response.status, headers: response.headers, text: await response.text() }
  }
  async function status(configured, authenticated, cookie) {
    const result = await request('/auth/status', cookie)
    assert.equal(result.status, 200)
    const state = JSON.parse(result.text)
    assert.equal(state.configured, configured)
    assert.equal(state.authenticated, authenticated)
    if (authenticated && state.username !== undefined) assert.equal(state.username, 'tester')
  }
  function denied(response) {
    assert.ok(response.status >= 400 && response.status < 500, 'Expected 4xx, got ' + response.status)
  }
  function session(response) {
    assert.equal(response.status, 200)
    assert.equal(JSON.parse(response.text).ok, true)
    const header = response.headers.get('set-cookie') ?? ''
    assert.match(header, /;\s*HttpOnly(?:;|$)/i)
    assert.match(header, /;\s*SameSite=Strict(?:;|$)/i)
    const cookie = header.split(';')[0]
    assert.match(cookie, /^[^=;\s]+=[^\s;]+$/)
    return cookie
  }

  await start()
  await status(false, false)
  assert.equal((await request('/login')).status, 200)
  const home = await request('/')
  assert.ok([301, 302, 303, 307, 308].includes(home.status))
  assert.equal(new URL(home.headers.get('location'), origin).href, origin + '/login')
  const asset = await request('/assets/example.js')
  assert.ok(asset.status >= 300 && asset.status < 500)
  assert.ok(!asset.text.includes(script))

  const user = { username: 'tester', password: 'Test-case42!' }
  const foreign = 'https://another-site.invalid'
  denied(await request('/auth/setup', null, new URLSearchParams(user), foreign))
  denied(await request('/auth/setup', null, user, foreign))
  for (const invalid of [{ username: '  ' }, { username: 'x'.repeat(41) },
    { password: 'x'.repeat(11) }, { password: 'x'.repeat(129) }]) {
    denied(await request('/auth/setup', null, { ...user, ...invalid }))
  }
  await status(false, false)
  const first = session(await request('/auth/setup', null, { ...user, username: '  tester  ' }))
  await status(true, true, first)
  denied(await request('/auth/open', null, {}))
  denied(await request('/auth/open', first, {}, foreign))
  const opened = await request('/auth/open', first, {})
  assert.equal(opened.headers.get('cache-control'), 'no-store')
  const oldKey = JSON.parse(opened.text).key
  assert.equal(Buffer.from(oldKey, 'base64').length, 32)
  const file = await readFile(join(dataDir, 'account.json'), 'utf8')
  assert.ok(!file.includes(user.password) && !file.includes(oldKey))
  assert.ok(!(await request('/auth/status', first)).text.includes(oldKey))
  denied(await request('/account.json', first))
  assert.equal((await request('/', first)).text, index)
  assert.equal((await request('/assets/example.js', first)).text, script)

  await stop()
  await start()
  await status(true, false)
  denied(await request('/auth/setup', null, { ...user, username: 'replacement' }))
  denied(await request('/auth/login', null, { ...user, password: 'Wrong-password!' }))
  const a = session(await request('/auth/login', null, user))
  const b = session(await request('/auth/login', null, user))
  assert.notEqual(a, b)
  denied(await request('/auth/logout', a, {}, foreign))
  await status(true, true, a)
  await status(true, true, b)

  const password = 'Changed-password-123!'
  denied(await request('/auth/password', a, { currentPassword: 'Wrong-password!', password }))
  const renewed = session(await request('/auth/password', a, { currentPassword: user.password, password }))
  await status(true, false, a)
  await status(true, false, b)
  await status(true, true, renewed)
  assert.equal(JSON.parse((await request('/auth/open', renewed, {})).text).key, oldKey)
  assert.equal((await request('/auth/logout', renewed, {})).status, 200)
  await status(true, false, renewed)
  denied(await request('/auth/open', renewed, {}))
  denied(await request('/auth/login', null, user))
  const latest = session(await request('/auth/login', null, { ...user, password }))
  await status(true, true, latest)
  assert.equal(JSON.parse((await request('/auth/open', latest, {})).text).key, oldKey)
})
