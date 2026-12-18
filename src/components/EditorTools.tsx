import { t } from '../lib/i18n'
import { symbolName } from '../lib/symbolNames'
import { useLanguage } from './LanguageSwitcher'
import { useEffect, useRef, useState } from 'react'
import { ChevronDown, Code2, Library, List, PenLine, Plus, Star, X } from 'lucide-react'
import { SYMBOL_CATEGORIES, SYMBOL_TEMPLATES, loadSymbolPreferences, searchSymbols } from '../lib/symbols'
import { useSymbolMenu } from './SymbolMenu'
import { createPreviewObserver, SymbolPreview } from './SymbolLibrary'

/** Opening a chooser with the mouse must preserve the formula selection. */
function useChooser() {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const outside = (event: Event) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      event.preventDefault()
      if (root.current?.contains(document.activeElement)) root.current.querySelector('button')?.focus()
      setOpen(false)
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    document.addEventListener('keydown', escape, true)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
      document.removeEventListener('keydown', escape, true)
    }
  }, [open])
  return { root, open, setOpen }
}

export function InsertMenu({ onMath, onDraw, onImport }: {
  onMath: (kind: 'inline' | 'align') => void
  onDraw: () => void
  onImport: () => void
}) {
  useLanguage()
  const { root, open, setOpen } = useChooser()
  return <div ref={root} className="menu-anchor insert-menu" onMouseDown={event => event.preventDefault()}>
    <button className="toolbar-button" aria-expanded={open} aria-label={t('插入', 'Insert', 'Einfügen')} title={t('插入公式、手绘或 LaTeX', 'Insert math, drawings or LaTeX', 'Formeln, Zeichnungen oder LaTeX einfügen')} onClick={() => setOpen(!open)}>
      <Plus size={16} /><span>{t('插入', 'Insert', 'Einfügen')}</span><ChevronDown size={12} />
    </button>
    {open && <div className="dropdown-menu" role="group" aria-label={t('插入选项', 'Insert options', 'Einfügeoptionen')} onClick={() => setOpen(false)}>
      <button onClick={() => onMath('inline')}><span className="math-icon">ƒ</span>{t('行内公式', 'Inline math', 'Inline-Formel')}<code>$…$</code></button>
      <button onClick={() => onMath('align')}><List size={16} />{t('多行推导', 'Derivation', 'Herleitung')}<code>align</code></button>
      <div className="menu-divider" />
      <button onClick={onDraw}><PenLine size={16} />{t('手绘画板', 'Drawing board', 'Zeichenfläche')}</button>
      <button onClick={onImport}><Code2 size={16} />{t('粘贴 LaTeX', 'Paste LaTeX', 'LaTeX einfügen')}</button>
    </div>}
  </div>
}

const categories = [...SYMBOL_CATEGORIES, { id: 'custom', name: '自定义' }]
export function FavoritePanel({ onInsert, onLibrary, onClose }: {
  onInsert: (latex: string) => void
  onLibrary: () => void
  onClose: () => void
}) {
  useLanguage()
  const { openSymbolMenu, insertSymbol } = useSymbolMenu()
  const [{ data, warning }] = useState(loadSymbolPreferences)
  const [observe] = useState(createPreviewObserver)
  const [query, setQuery] = useState('')
  const saved = new Set(data.favorites)
  const items = [...data.custom, ...SYMBOL_TEMPLATES].filter(t => saved.has(t.id))
  const visible = searchSymbols(query, items)
  return <section className="favorite-panel" aria-label={t('收藏模板', 'Favorites', 'Favoriten')}>
    <div className="source-panel-heading"><div><Star size={16} /><strong>{t('收藏模板', 'Favorites', 'Favoriten')}</strong><small>{items.length}</small></div>
      <button className="icon-button" aria-label={t('返回 LaTeX 源码', 'Back to LaTeX source', 'Zurück zum LaTeX-Quellcode')} title={t('返回 LaTeX 源码', 'Back to LaTeX source', 'Zurück zum LaTeX-Quellcode')} onMouseDown={event => event.preventDefault()} onClick={onClose}><X size={16} /></button>
    </div>
    {!!items.length && <input className="favorite-search" type="search" placeholder={t('查找收藏的公式', 'Find a favorite formula', 'Formel in Favoriten suchen')} aria-label={t('搜索收藏', 'Search favorites', 'Favoriten durchsuchen')} value={query} onChange={event => setQuery(event.target.value)} />}
    {warning && <p className="symbol-library-warning">{warning}</p>}
    <div className="symbol-grid">
      {!visible.length && <div className="symbol-empty"><Star size={22} />
        <strong>{items.length ? t('没有匹配的收藏', 'No matching favorites', 'Keine passenden Favoriten') : t('常用公式，随时插入', 'Keep formulas handy', 'Häufige Formeln griffbereit')}</strong>
        <p>{items.length ? t('换个名称或命令试试。', 'Try another name or command.', 'Versuchen Sie einen anderen Namen oder Befehl.') : t('在符号库中点亮星标，或把自己的公式存为模板。', 'Star an item in the symbol library or save your own formula as a template.', 'Markieren Sie Einträge in der Symbolbibliothek mit einem Stern oder speichern Sie eigene Formeln als Vorlage.')}</p>
      </div>}
      {categories.map(group => {
        const entries = visible.filter(t => t.category === group.id)
        return entries.length > 0 && <div className="favorite-group" key={group.id}>
          <h3>{group.id === 'custom' ? t('自定义', 'Custom', 'Eigene') : symbolName(group.name)}</h3>
          {entries.map(template => {
            const label = template.category === 'custom' ? template.name : symbolName(template.name)
            return <button key={template.id} onContextMenu={event => openSymbolMenu(event, template)} title={template.latex.replaceAll('#?', '…')}
              aria-label={t('插入收藏 ', 'Insert favorite ', 'Favorit einfügen · ') + label} onMouseDown={event => event.preventDefault()} onClick={() => insertSymbol(template, onInsert)}>
              <SymbolPreview name={label} latex={template.preview} observe={observe} /><span>{label}</span>
            </button>
          })}
        </div>
      })}
    </div>
    <button className="secondary-button" onClick={onLibrary}><Library size={16} />{t('打开符号库', 'Open symbol library', 'Symbolbibliothek öffnen')}</button>
  </section>
}
