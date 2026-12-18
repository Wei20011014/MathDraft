import { enableAccountStorage } from './lib/browserStorage'
import { t } from './lib/i18n.ts'

export type LocalAccount = { username: string; logout: () => Promise<void> }

async function post(route: string) {
  return fetch('/auth/' + route, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}', cache: 'no-store',
  })
}

// The local server adds the marker only to the authenticated editor HTML.
// The static website, offline HTML and development preview have no account API.
export async function openLocalAccount(): Promise<LocalAccount | null> {
  if (!document.querySelector('meta[name="mathdraft-account"][content="local"]')) return null
  const response = await post('open')
  if (!response.ok) {
    if (response.status === 401) location.replace('/login')
    throw new Error(t('账号无法解锁', 'Could not unlock the account.', 'Das Konto konnte nicht entsperrt werden.'))
  }
  const { username, key, tag, until } = await response.json()
  const bytes = Uint8Array.from(atob(key), char => char.charCodeAt(0))
  enableAccountStorage(bytes)
  bytes.fill(0)

  const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('mathdraft.sessions') : null
  function leave() {
    document.documentElement.style.visibility = 'hidden'
    location.replace('/login')
  }
  async function check() {
    if (document.hidden) return
    try {
      const current = await fetch('/auth/status', { cache: 'no-store' })
      if (current.ok && (await current.json()).tag !== tag) leave()
    } catch { /* Local service may be restarting. Keep the current edits until expiry. */ }
  }
  if (channel) channel.onmessage = check
  window.addEventListener('focus', check)
  document.addEventListener('visibilitychange', check)
  window.addEventListener('pagehide', () => { document.documentElement.style.visibility = 'hidden' })
  window.addEventListener('pageshow', event => { if (event.persisted) location.reload() })
  setInterval(check, 60000)
  setTimeout(leave, Math.max(0, until - Date.now()))
  return {
    username,
    async logout() {
      if (!(await post('logout')).ok) throw new Error(t('退出失败', 'Could not sign out.', 'Die Abmeldung ist fehlgeschlagen.'))
      channel?.postMessage('changed')
      leave()
    },
  }
}
