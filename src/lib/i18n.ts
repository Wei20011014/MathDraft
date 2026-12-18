export type Language = 'en' | 'zh' | 'de'
export const LANGUAGE_KEY = 'mathdraft.ui.language.v1'
export const localeByLanguage = { en: 'en-US', zh: 'zh-CN', de: 'de-DE' } as const
const listeners = new Set<() => void>()

export function parseLanguage(value: unknown): Language {
  return value === 'zh' || value === 'de' ? value : 'en'
}

function initialLanguage(): Language {
  try { return parseLanguage(globalThis.localStorage?.getItem(LANGUAGE_KEY)) }
  catch { return 'en' }
}

let language = initialLanguage()
export function getLanguage() { return language }

export function subscribeLanguage(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

// Interface preferences also apply on the local sign-in page, before any
// workspace is unlocked. Never write these to an encrypted draft snapshot.
export function setLanguage(next: Language, persist = true) {
  const valid = parseLanguage(next)
  if (persist) {
    try { globalThis.localStorage?.setItem(LANGUAGE_KEY, valid) }
    catch { /* The current tab can still switch with storage disabled. */ }
  }
  if (valid === language) return
  language = valid
  for (const listener of listeners) listener()
}

export function t(zh: string, en: string, de: string): string {
  return language === 'zh' ? zh : language === 'de' ? de : en
}
