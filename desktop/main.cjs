'use strict'

const { mkdtempSync, rmSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const { pathToFileURL } = require('node:url')

const host = '127.0.0.1'
const port = 5184
const origin = 'http://' + host + ':' + port
const accountPages = new Set(['/', '/index.html', '/login', '/account'].map(path => origin + path))
const asset = /^(?:favicon\.svg|(?:assets|fonts)\/[a-zA-Z0-9_-]+\.(?:js|css|svg|woff2))$/

// Trust the account origin only while our own listener owns the port. Never
// fall back to a pre-existing server, even if it also looks like MathDraft.
function allowedPage(url, editorUrl, accountActive) {
  return accountActive ? accountPages.has(url) : url === editorUrl
}

function allowedRequest({ url, resourceType }, editorUrl, accountActive) {
  if (resourceType === 'subFrame') return false
  if (allowedPage(url, editorUrl, accountActive)) return true
  if (resourceType === 'mainFrame') return false
  if (url.startsWith('blob:') || /^data:(image|font|application\/(?:font|octet-stream))/.test(url)) return true
  const root = accountActive ? origin + '/' : new URL('.', editorUrl).href
  if (!url.startsWith(root)) return false
  const relative = url.slice(root.length)
  return asset.test(relative) || (accountActive && /^(?:auth\.(?:css|js)|auth\/(?:status|open|login|setup|logout|password))$/.test(relative))
}

function stopServer(server) {
  if (!server) return
  server.close()
  server.closeAllConnections()
}

async function startServer(dataDir, webDir) {
  const { createAccountServer } = await import('../local-account/server.mjs')
  return bindAccountServer(createAccountServer({ dataDir, webDir }))
}

function bindAccountServer(server) {
  return new Promise((resolve, reject) => {
    const failed = error => {
      stopServer(server)
      reject(error)
    }
    server.once('error', failed)
    server.listen({ host, port, exclusive: true }, () => {
      server.off('error', failed)
      server.on('error', () => stopServer(server))
      resolve(server)
    })
  })
}

/** @param {typeof import('electron')} electron */
function bootstrap({ app, BrowserWindow, Menu, dialog, session }) {
  const smoke = process.argv.includes('--smoke-test')
  const mac = process.platform === 'darwin'
  app.enableSandbox()
  if (smoke) {
    // All profile paths are redirected before Chromium starts. Never run the
    // account service or request the production single-instance lock in CI.
    const temp = mkdtempSync(join(tmpdir(), 'mathdraft-smoke-'))
    for (const name of ['userData', 'sessionData', 'crashDumps']) app.setPath(name, temp)
    app.setAppLogsPath(temp)
    app.disableHardwareAcceleration()
    app.once('quit', () => {
      try { rmSync(temp, { recursive: true, force: true }) } catch { /* Chromium can still hold a cache lock on Windows. */ }
    })
  } else if (!app.requestSingleInstanceLock()) {
    app.quit()
    return
  }

  const webDir = join(app.getAppPath(), 'dist')
  const editorUrl = pathToFileURL(join(webDir, 'index.html')).href
  let window = null
  let server = null
  let switching = false
  let language = 'en'
  const t = (en, zh, de) => language === 'zh' ? zh : language === 'de' ? de : en
  const accountActive = () => Boolean(server?.listening)
  const trusted = contents => Boolean(contents && !contents.isDestroyed() && contents === window?.webContents &&
    allowedPage(contents.getURL(), editorUrl, accountActive()))

  function lockSession(profile) {
    profile.webRequest.onBeforeRequest((request, done) => {
      done({ cancel: !allowedRequest(request, editorUrl, accountActive()) })
    })
    const allowClipboard = (contents, permission) => trusted(contents) && contents.isFocused() &&
      (permission === 'clipboard-read' || permission === 'clipboard-sanitized-write')
    profile.setPermissionCheckHandler(allowClipboard)
    profile.setPermissionRequestHandler((contents, permission, respond, details) => {
      respond(details.isMainFrame !== false && allowClipboard(contents, permission))
    })
    // Keep the OS save dialog and the user-selected destination.
    profile.on('will-download', (event, item, contents) => {
      if (!trusted(contents) || !/^(?:blob:|data:image\/png;)/.test(item.getURL())) event.preventDefault()
    })
  }

  function restrictNavigation(contents) {
    contents.setWindowOpenHandler(() => ({ action: 'deny' }))
    contents.on('will-attach-webview', event => event.preventDefault())
    function check(event, url) {
      if (event.isMainFrame === false || !allowedPage(event.url ?? url, editorUrl, accountActive())) event.preventDefault()
    }
    contents.on('will-navigate', check)
    contents.on('will-frame-navigate', check)
    contents.on('will-redirect', check)
    contents.on('context-menu', (_, { isEditable, selectionText }) => {
      if (!trusted(contents) || (!isEditable && !selectionText)) return
      Menu.buildFromTemplate(isEditable
        ? [{ role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }]
        : [{ role: 'copy' }]).popup({ window })
    })
  }

  function installMenu() {
    const account = accountActive()
    /** @type {Electron.MenuItemConstructorOptions[]} */
    const template = [
      {
        label: t('Workspace', '工作区', 'Arbeitsbereich'),
        submenu: [
          { label: account ? t('Back to offline drafts', '返回离线草稿', 'Zurück zu Offline-Entwürfen')
            : t('Local account…', '本机账号…', 'Lokales Konto…'), click: () => switchWorkspace().catch(reportFailure) },
          { type: 'separator' }, { role: mac ? 'close' : 'quit' },
        ],
      },
      { role: 'editMenu', label: t('Edit', '编辑', 'Bearbeiten') },
      { label: t('View', '视图', 'Ansicht'), submenu: [
        { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' },
      ] },
      { role: 'windowMenu', label: t('Window', '窗口', 'Fenster') },
    ]
    if (mac) template.unshift({ role: 'appMenu' })
    Menu.setApplicationMenu(Menu.buildFromTemplate(template))
  }

  async function syncMenuLanguage(contents) {
    if (!trusted(contents)) return
    const locale = await contents.executeJavaScript('document.documentElement.lang').catch(() => null)
    if (!locale || !trusted(contents)) return
    const next = locale.split('-')[0]
    if (language !== next) {
      language = next
      installMenu()
    }
  }

  async function switchWorkspace() {
    if (switching) return
    if (!window) await openWindow()
    const current = window
    switching = true
    try {
      if (server) {
        stopServer(server)
        server = null
      } else {
        const started = await startServer(join(app.getPath('userData'), 'local-account'), webDir)
        if (current.isDestroyed()) return stopServer(started)
        server = started
      }
      // A regular navigation runs the editor's pagehide save hooks. The two
      // origins deliberately keep separate drafts, settings and drawing caches.
      await current.loadURL(server ? origin + '/login' : editorUrl)
      current.webContents.navigationHistory.clear()
      current.webContents.session.flushStorageData()
    } catch (error) {
      if (current.isDestroyed()) return
      if (server) {
        stopServer(server)
        server = null
      }
      if (current.webContents.getURL() !== editorUrl) await current.loadURL(editorUrl).catch(reportFailure)
      dialog.showErrorBox('MathDraft', error.code === 'EADDRINUSE'
        ? t('Port 5184 is already in use. Close the other service and try again.', '端口 5184 已被占用，请关闭占用该端口的程序后重试。', 'Port 5184 ist belegt. Beende den anderen Dienst und versuche es erneut.')
        : t('Could not open the local workspace.', '无法打开本机工作区。', 'Der lokale Arbeitsbereich konnte nicht geöffnet werden.'))
    } finally {
      switching = false
      installMenu()
    }
  }

  function reportFailure(error) {
    console.error('MathDraft startup failed:', error.message)
    if (smoke) return app.exit(1)
    dialog.showErrorBox('MathDraft', t('Could not open the editor. Reinstall the application.', '无法打开编辑器，请重新安装应用。', 'Der Editor konnte nicht geöffnet werden. Installiere die Anwendung erneut.'))
    app.quit()
  }

  async function openWindow() {
    if (window) {
      if (window.isMinimized()) window.restore()
      window.show()
      window.focus()
      return
    }
    const current = window = new BrowserWindow({
      width: 1340, height: 900, minWidth: 720, minHeight: 540,
      show: false, backgroundColor: '#f6f7f9', title: 'MathDraft',
      webPreferences: {
        sandbox: true, contextIsolation: true, nodeIntegration: false,
        webSecurity: true, webviewTag: false, navigateOnDragDrop: false, devTools: false,
        spellcheck: false, backgroundThrottling: !smoke,
      },
    })
    const contents = current.webContents
    restrictNavigation(contents)
    current.on('closed', () => {
      window = null
      session.defaultSession.flushStorageData()
      stopServer(server)
      server = null
      if (mac && !smoke) installMenu()
    })
    if (!smoke) {
      current.once('ready-to-show', () => current.show())
      contents.on('page-title-updated', () => void syncMenuLanguage(contents))
      contents.on('did-finish-load', () => void syncMenuLanguage(contents))
      installMenu()
      await current.loadURL(editorUrl)
      return
    }
    const errors = []
    contents.on('console-message', event => {
      if (event.level === 'error') errors.push(event.message)
    })
    contents.on('render-process-gone', (_, details) => {
      if (details.reason !== 'clean-exit') reportFailure(new Error(details.reason))
    })
    await current.loadURL(editorUrl)
    const ready = await contents.executeJavaScript('(' + editorReady.toString() + ')()')
    if (!ready || errors.length) throw new Error(errors.join('\n') || 'No editor found')
    console.log('MathDraft smoke test passed')
    app.exit(0)
  }

  if (smoke) setTimeout(() => reportFailure(new Error('Startup timeout')), 30000).unref()
  else {
    app.on('second-instance', () => { if (app.isReady()) openWindow().catch(reportFailure) })
    app.on('activate', () => { if (app.isReady()) openWindow().catch(reportFailure) })
  }
  app.on('window-all-closed', () => { if (!mac || smoke) app.quit() })
  app.whenReady().then(() => {
    lockSession(session.defaultSession)
    return openWindow()
  }).catch(reportFailure)
}

// Executed only by the hidden smoke-test window, without a preload or IPC.
async function editorReady() {
  for (let attempt = 0; attempt < 150; attempt++) {
    if (document.querySelector('.ProseMirror.document-editor') && customElements.get('math-field')) {
      await document.fonts.ready
      const titles = Array.from(document.querySelectorAll('.draft-item strong'), item => item.textContent)
      return !document.querySelector('.account-unavailable, .save-status.error') &&
        document.documentElement.lang.startsWith('en') &&
        titles.includes('Finding a derivative from its definition') &&
        titles.includes('Matrices and linear transformations')
    }
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  return false
}

if (process.type === 'browser' && process.versions.electron) bootstrap(require('electron'))
module.exports = { allowedPage, allowedRequest, bindAccountServer }
