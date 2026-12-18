'use strict'

const byId = id => document.getElementById(id)
const form = document.querySelector('form')
const username = byId('username')
const password = byId('password')
const current = byId('currentPassword')
const confirmPassword = byId('confirmPassword')
const error = byId('error')
const submitButton = byId('submit')
const languageMenu = byId('language')
// This page is served before the editor bundle is accessible. Share the
// editor's preference key without loading any protected assets.
const languageKey = 'mathdraft.ui.language.v1'
let language = 'en'
try {
  const saved = localStorage.getItem(languageKey)
  if (saved === 'zh' || saved === 'de') language = saved
} catch { /* The selector still works when storage is disabled. */ }

// Keep the original API messages as lookup keys so errors already on screen
// follow language changes without repeating an authentication request.
const translations = {
  '语言': ['Language', 'Sprache'],
  '本机账号': ['Local account', 'Lokales Konto'],
  '让思路，自然成形。': ['Let your ideas take shape.', 'Geben Sie Ihren Ideen Form.'],
  '返回编辑器': ['Back to editor', 'Zurück zum Editor'],
  '正在读取账号状态…': ['Checking account status…', 'Kontostatus wird geprüft…'],
  '无法读取本机账号状态。请确认墨算服务已启动。': ['Could not check the account status. Make sure the local MathDraft service is running.', 'Der Kontostatus konnte nicht abgerufen werden. Prüfen Sie, ob der lokale MathDraft-Dienst läuft.'],
  '重新加载': ['Reload', 'Neu laden'],
  '设置本机账号': ['Set up a local account', 'Lokales Konto einrichten'],
  '本机只支持一个账号。请设置用户名和密码。': ['This device supports one local account. Choose a username and password.', 'Dieses Gerät unterstützt ein lokales Konto. Wählen Sie einen Benutzernamen und ein Passwort.'],
  '创建账号并进入': ['Create account and sign in', 'Konto erstellen und anmelden'],
  '登录墨算': ['Sign in to MathDraft', 'Bei MathDraft anmelden'],
  '使用本机账号进入数学草稿本。': ['Sign in with your local account to open your drafts.', 'Melden Sie sich mit Ihrem lokalen Konto an, um Ihre Entwürfe zu öffnen.'],
  '登录': ['Sign in', 'Anmelden'],
  '修改密码': ['Change password', 'Passwort ändern'],
  '输入当前密码，再设置新密码。': ['Enter your current password, then choose a new one.', 'Geben Sie Ihr aktuelles Passwort ein und legen Sie ein neues fest.'],
  '保存新密码': ['Save new password', 'Neues Passwort speichern'],
  '用户名': ['Username', 'Benutzername'],
  '当前密码': ['Current password', 'Aktuelles Passwort'],
  '密码': ['Password', 'Passwort'],
  '新密码': ['New password', 'Neues Passwort'],
  '确认密码': ['Confirm password', 'Passwort bestätigen'],
  '确认新密码': ['Confirm new password', 'Neues Passwort bestätigen'],
  '12–128 个字符': ['12–128 characters', '12–128 Zeichen'],
  '正在登录…': ['Signing in…', 'Anmeldung läuft…'],
  '正在保存…': ['Saving…', 'Wird gespeichert…'],
  '忘记密码将无法解锁草稿，请定期导出备份。': ['You need your password to unlock your drafts. Export backups regularly.', 'Zum Entsperren Ihrer Entwürfe benötigen Sie Ihr Passwort. Exportieren Sie regelmäßig Sicherungskopien.'],
  '草稿仅在当前浏览器中加密保存': ['Drafts are encrypted and saved only in this browser.', 'Entwürfe werden verschlüsselt und nur in diesem Browser gespeichert.'],
  '用户名需要 1–40 个字符。': ['Your username must be 1–40 characters long.', 'Der Benutzername muss 1–40 Zeichen lang sein.'],
  '请输入有效的当前密码。': ['Enter your current password.', 'Geben Sie Ihr aktuelles Passwort ein.'],
  '密码需要 12–128 个字符，不能全是空格。': ['Your password must be 12–128 characters long and cannot contain only spaces.', 'Das Passwort muss 12–128 Zeichen lang sein und darf nicht nur aus Leerzeichen bestehen.'],
  '两次输入的密码不一致。': ['The passwords do not match.', 'Die Passwörter stimmen nicht überein.'],
  '未能连接本机服务，请检查后重试。': ['Could not reach the local service. Check that it is running and try again.', 'Der lokale Dienst ist nicht erreichbar. Prüfen Sie, ob er läuft, und versuchen Sie es erneut.'],
  '操作未完成，请重试。': ['The request failed. Please try again.', 'Der Vorgang ist fehlgeschlagen. Bitte versuchen Sie es erneut.'],
  '正在验证，请稍后重试。': ['Verification in progress. Try again shortly.', 'Die Prüfung läuft. Versuchen Sie es gleich noch einmal.'],
  '尝试次数较多，请稍后再试。': ['Too many attempts. Try again later.', 'Zu viele Versuche. Versuchen Sie es später erneut.'],
  '本机已设置账号，请刷新后登录。': ['A local account already exists. Reload the page and sign in.', 'Ein lokales Konto ist bereits eingerichtet. Laden Sie die Seite neu und melden Sie sich an.'],
  '请先设置本机账号。': ['Set up a local account first.', 'Richten Sie zuerst ein lokales Konto ein.'],
  '请输入 1 至 40 个字符的用户名。': ['Enter a username of 1–40 characters.', 'Geben Sie einen Benutzernamen mit 1–40 Zeichen ein.'],
  '密码需要 12 至 128 个字符，不能全为空格。': ['Your password must be 12–128 characters long and cannot contain only spaces.', 'Das Passwort muss 12–128 Zeichen lang sein und darf nicht nur aus Leerzeichen bestehen.'],
  '当前密码不正确。': ['Incorrect current password.', 'Das aktuelle Passwort ist falsch.'],
  '用户名或密码不正确。': ['Incorrect username or password.', 'Benutzername oder Passwort ist falsch.'],
  '请求格式无效。': ['Invalid request format.', 'Ungültiges Anfrageformat.'],
  '输入过长。': ['The input is too long.', 'Die Eingabe ist zu lang.'],
  '请检查输入后重试。': ['Check your input and try again.', 'Überprüfen Sie Ihre Eingabe und versuchen Sie es erneut.'],
  '仅限本机访问。': ['Access is limited to this device.', 'Zugriff nur auf diesem Gerät möglich.'],
  '请在墨算本机页面进行操作。': ['Use the local MathDraft page for this action.', 'Führen Sie diese Aktion auf der lokalen MathDraft-Seite aus.'],
  '请重新登录。': ['Please sign in again.', 'Bitte melden Sie sich erneut an.'],
  '请先登录。': ['Please sign in first.', 'Bitte melden Sie sich zuerst an.'],
  '没有这个地址。': ['Page not found.', 'Seite nicht gefunden.'],
  '不支持的操作。': ['Unsupported action.', 'Diese Aktion wird nicht unterstützt.'],
  '找不到文件。': ['File not found.', 'Datei nicht gefunden.'],
  '本机服务未能完成操作，请检查存储空间和账号目录权限。': ['The local service could not complete the request. Check free disk space and permissions for the account folder.', 'Der lokale Dienst konnte die Anfrage nicht abschließen. Prüfen Sie den freien Speicherplatz und die Zugriffsrechte für den Kontoordner.'],
}

function t(key) {
  if (!Object.hasOwn(translations, key)) key = '操作未完成，请重试。'
  return language === 'zh' ? key : translations[key][language === 'de' ? 1 : 0]
}

const modes = {
  setup: ['设置本机账号', '本机只支持一个账号。请设置用户名和密码。', '创建账号并进入'],
  login: ['登录墨算', '使用本机账号进入数学草稿本。', '登录'],
  password: ['修改密码', '输入当前密码，再设置新密码。', '保存新密码'],
}
let mode
let errorMessage
let statusMessage = '正在读取账号状态…'

function updateAction() {
  const busy = mode === 'login' ? '正在登录…' : '正在保存…'
  byId('action').textContent = t(submitButton.disabled ? busy : modes[mode][2])
}

function updateLabels() {
  document.documentElement.lang = language === 'zh' ? 'zh-CN' : language
  languageMenu.value = language
  languageMenu.setAttribute('aria-label', t('语言'))
  byId('brandZh').hidden = language !== 'zh'
  for (const element of document.querySelectorAll('[data-label]')) {
    element.textContent = t(element.dataset.label)
  }
  const [title, description] = modes[mode] ?? ['本机账号', statusMessage]
  document.title = t(title) + (language === 'zh' ? ' · 墨算 MathDraft' : ' · MathDraft')
  byId('title').textContent = t(title)
  byId('description').textContent = t(description)
  byId('passwordLabel').textContent = t(mode === 'password' ? '新密码' : '密码')
  byId('confirmLabel').textContent = t(mode === 'password' ? '确认新密码' : '确认密码')
  if (mode === 'password') username.placeholder = t('本机账号')
  if (mode) updateAction()
  if (errorMessage) error.textContent = t(errorMessage)
}

languageMenu.addEventListener('change', () => {
  language = languageMenu.value
  try { localStorage.setItem(languageKey, language) } catch { /* In-memory only. */ }
  updateLabels()
})

async function loadStatus() {
  byId('retry').hidden = true
  statusMessage = '正在读取账号状态…'
  updateLabels()
  try {
    const response = await fetch('/auth/status', { cache: 'no-store' })
    const state = await response.json()
    if (!response.ok || typeof state.configured !== 'boolean' || typeof state.authenticated !== 'boolean') {
      throw new Error()
    }
    if (state.authenticated && location.pathname !== '/account') {
      location.replace('/')
      return
    }
    mode = !state.configured ? 'setup' : state.authenticated ? 'password' : 'login'
    updateLabels()
    const changing = mode === 'password'
    byId('back').hidden = !changing
    byId('currentRow').hidden = current.disabled = !changing
    byId('confirmRow').hidden = confirmPassword.disabled = mode === 'login'
    byId('hint').hidden = mode === 'login'
    username.readOnly = changing
    if (changing) username.value = state.username || ''
    password.autocomplete = mode === 'login' ? 'current-password' : 'new-password'
    form.action = '/auth/' + mode
    form.hidden = false
    if (changing) current.focus()
    else username.focus()
  } catch {
    statusMessage = '无法读取本机账号状态。请确认墨算服务已启动。'
    updateLabels()
    byId('retry').hidden = false
  }
}

function showError(message, field) {
  errorMessage = message
  error.textContent = t(message)
  error.hidden = false
  if (field) {
    field.setAttribute('aria-invalid', 'true')
    field.focus()
  }
}

function clearError() {
  errorMessage = undefined
  error.hidden = true
  form.querySelector('[aria-invalid]')?.removeAttribute('aria-invalid')
}

function validPassword(value) {
  const length = Array.from(value).length
  return value.trim() !== '' && length >= 12 && length <= 128
}

form.addEventListener('submit', async event => {
  event.preventDefault()
  if (!mode || submitButton.disabled) return
  clearError()
  const name = username.value.trim()
  if (mode !== 'password' && (!name || Array.from(name).length > 40)) {
    return showError('用户名需要 1–40 个字符。', username)
  }
  if (mode === 'password' && !validPassword(current.value)) {
    return showError('请输入有效的当前密码。', current)
  }
  if (!validPassword(password.value)) {
    return showError('密码需要 12–128 个字符，不能全是空格。', password)
  }
  if (mode !== 'login' && password.value !== confirmPassword.value) {
    return showError('两次输入的密码不一致。', confirmPassword)
  }
  const body = mode === 'password'
    ? { currentPassword: current.value, password: password.value }
    : { username: name, password: password.value }
  submitButton.disabled = true
  updateAction()
  try {
    const response = await fetch('/auth/' + mode, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const result = await response.json()
    if (response.ok && result.ok === true) {
      if (typeof BroadcastChannel === 'function') {
        const channel = new BroadcastChannel('mathdraft.sessions')
        channel.postMessage('changed')
        channel.close()
      }
      location.replace('/')
      return
    }
    showError(result.error || '操作未完成，请重试。')
  } catch {
    showError('未能连接本机服务，请检查后重试。')
  }
  submitButton.disabled = false
  updateAction()
})

form.addEventListener('input', clearError)
byId('retry').addEventListener('click', loadStatus)
loadStatus()
