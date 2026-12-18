'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const { EventEmitter } = require('node:events')
const { allowedPage, allowedRequest, bindAccountServer } = require('./main.cjs')

const offline = 'file:///C:/Program%20Files/MathDraft/resources/app.asar/dist/index.html'
const account = 'http://127.0.0.1:5184'
const resource = (url, resourceType = 'other', active = false) =>
  allowedRequest({ url, resourceType }, offline, active)

test('offline and account pages cannot navigate to each other or arbitrary documents', () => {
  assert.equal(allowedPage(offline, offline, false), true)
  assert.equal(allowedPage(offline, offline, true), false)
  for (const route of ['/', '/index.html', '/login', '/account']) {
    assert.equal(allowedPage(account + route, offline, true), true)
    assert.equal(allowedPage(account + route, offline, false), false)
  }
  for (const url of ['file:///outside.html', 'javascript:1', 'data:text/html,test', 'https://example.com/',
    account + '/auth/open', account + '@elsewhere.invalid/login', account + '0/login', 'http://localhost:5184/login']) {
    assert.equal(allowedPage(url, offline, false), false)
    assert.equal(allowedPage(url, offline, true), false)
    assert.equal(resource(url, 'mainFrame', true), false)
  }
})

test('resources stay within the bundle or active account service', () => {
  for (const name of ['assets/index-N3f.js', 'assets/index-Qb9.css', 'fonts/KaTeX_AMS-Regular.woff2', 'favicon.svg']) {
    const file = new URL(name, offline).href
    assert.equal(resource(file), true)
    assert.equal(resource(file, 'script', true), false)
    assert.equal(resource(account + '/' + name, 'script', true), true)
  }
  assert.equal(resource('data:image/png;base64,abc'), true)
  assert.equal(resource('blob:null/example'), true)
  assert.equal(resource('data:text/html,hi', 'mainFrame'), false)
  assert.equal(resource(offline, 'subFrame'), false)
  assert.equal(resource('https://example.org/font.woff2'), false)
  assert.equal(resource(new URL('../outside.js', offline).href), false)
  assert.equal(resource(account + '/auth/login', 'xhr', false), false)
  assert.equal(resource(account + '/auth/login', 'xhr', true), true)
  assert.equal(resource(account + '/auth/unknown', 'xhr', true), false)
})

class MockListener extends EventEmitter {
  listen(options, connected) { this.options = options; this.connected = connected }
  close() { this.closed = true }
  closeAllConnections() { this.connectionsClosed = true }
}

test('the account workspace stays unavailable when the port is occupied', async () => {
  const mock = new MockListener()
  const pending = bindAccountServer(mock)
  assert.deepEqual(mock.options, { host: '127.0.0.1', port: 5184, exclusive: true })
  mock.emit('error', Object.assign(new Error('busy'), { code: 'EADDRINUSE' }))
  await assert.rejects(pending, { code: 'EADDRINUSE' })
  assert.ok(mock.closed && mock.connectionsClosed)
})

test('the account service is returned only after binding, and stops on a later listener error', async () => {
  const mock = new MockListener()
  const pending = bindAccountServer(mock)
  mock.connected()
  assert.equal(await pending, mock)
  mock.emit('error', new Error('listener failure'))
  assert.ok(mock.closed && mock.connectionsClosed)
})
