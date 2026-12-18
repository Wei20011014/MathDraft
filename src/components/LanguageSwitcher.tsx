import { useLayoutEffect, useSyncExternalStore } from 'react'
import { Globe2, ChevronDown } from 'lucide-react'
import { MathfieldElement } from 'mathlive'
import { getLanguage, localeByLanguage, parseLanguage, setLanguage, subscribeLanguage, t } from '../lib/i18n'
import './language.css'

export function useLanguage() {
  return useSyncExternalStore(subscribeLanguage, getLanguage, getLanguage)
}

export function LanguageSwitcher() {
  const language = useLanguage()
  const label = t('界面语言', 'Language', 'Sprache')
  useLayoutEffect(() => {
    document.documentElement.lang = localeByLanguage[language]
    document.title = t('墨算 MathDraft · 数学草稿本', 'MathDraft · Math notebook', 'MathDraft · Mathematisches Notizbuch')
    MathfieldElement.locale = language === 'zh' ? 'zh-cn' : language
  }, [language])
  return <label className="language-switcher" title={label}>
    <Globe2 size={15} aria-hidden="true" />
    <span aria-hidden="true">{{ en: 'EN', de: 'DE', zh: '中文' }[language]}</span>
    <ChevronDown size={12} aria-hidden="true" />
    <select aria-label={label} value={language} onChange={event => setLanguage(parseLanguage(event.target.value))}>
      <option value="en" lang="en">English</option>
      <option value="zh" lang="zh-CN">简体中文</option>
      <option value="de" lang="de">Deutsch</option>
    </select>
  </label>
}
