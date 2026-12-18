import { t } from '../lib/i18n'
import { symbolName } from '../lib/symbolNames'
import { useLanguage } from './LanguageSwitcher'
import { memo, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type RefObject } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Grid3X3, Library } from 'lucide-react'
import { convertLatexToMarkup } from 'mathlive'
import staticCss from 'mathlive/static.css?raw'
import { DOCK_GROUPS, type DockEntry } from '../lib/dockCatalog'
import { useSymbolMenu } from './SymbolMenu'
import { FormulaTools } from './FormulaTools'
import type { FormulaAlignment } from '../lib/alignment'
import './math-dock.css'

type DockProps = {
  insert: (latex: string) => void
  onLibrary: () => void
  onCommand: (command: string) => void
  formula: boolean
  inline: boolean
  alignment: FormulaAlignment
}
type Group = typeof DOCK_GROUPS[number]

// Only the built-in catalog is typeset here. Reuse the bundled math fonts and
// avoid creating a full, editable math-field for every small button.
const mathLayout = staticCss.replace(/@font-face\s*{[^}]*}/gi, '')
const markup = new Map<string, string>()
function preview(entry: DockEntry) {
  const tex = entry.preview ?? (entry.latex.includes('#?') ? entry.latex.replaceAll('#?', '\\square ') : entry.latex)
  let html = markup.get(tex)
  if (html === undefined) {
    html = convertLatexToMarkup(tex, { defaultMode: 'math' })
    markup.set(tex, html)
  }
  return html
}

// A single delayed magnifier keeps small structures readable without taking
// space from the draft or mounting hundreds of individual tooltips.
function DockHint({ strip }: { strip: RefObject<HTMLDivElement | null> }) {
  const [hint, setHint] = useState<{ entry: DockEntry; left: number; bottom: number }>()
  useEffect(() => {
    const row = strip.current!
    let timer: number
    const hide = () => { window.clearTimeout(timer); setHint(undefined) }
    const show = (event: PointerEvent) => {
      hide()
      if (event.pointerType !== 'mouse' || event.buttons) return
      const cell = (event.target as Element).closest<HTMLElement>('.dock-cell')
      if (!cell) return
      const entry = DOCK_GROUPS[Array.from(row.children).indexOf(cell.parentElement!)].items[Number(cell.dataset.index)]
      timer = window.setTimeout(() => {
        const box = cell.getBoundingClientRect()
        setHint({ entry, left: box.left + box.width / 2, bottom: window.innerHeight - box.top + 6 })
      }, 400)
    }
    row.addEventListener('pointerover', show)
    const dismiss = ['pointerout', 'pointerdown', 'contextmenu', 'scroll']
    dismiss.forEach(key => row.addEventListener(key, hide))
    window.addEventListener('blur', hide)
    window.addEventListener('keydown', hide)
    return () => {
      window.clearTimeout(timer)
      row.removeEventListener('pointerover', show)
      dismiss.forEach(key => row.removeEventListener(key, hide))
      window.removeEventListener('blur', hide)
      window.removeEventListener('keydown', hide)
    }
  }, [strip])
  if (!hint) return null
  const { entry, left, bottom } = hint
  return <div className="dock-hint" aria-hidden="true" style={{ left: `clamp(112px, ${left}px, 100% - 112px)`, bottom }}>
    <span dangerouslySetInnerHTML={{ __html: preview(entry) }} />
    <strong>{symbolName(entry.name)}</strong>
    <code>{entry.matrix ? t('点击选择尺寸', 'Click to choose dimensions', 'Größe per Klick auswählen') : entry.latex.replaceAll('#?', '…')}</code>
  </div>
}

const SymbolGrid = memo(function SymbolGrid({ group, insert }: { group: Group; insert: DockProps['insert'] }) {
  useLanguage()
  const { openSymbolMenu, insertSymbol } = useSymbolMenu()
  const ref = useRef<HTMLDivElement>(null)
  // Paint distant groups only when they approach the viewport. The buttons
  // themselves remain accessible and immediately clickable when scrolling.
  const [visible, setVisible] = useState(['greek', 'structure', 'physics', 'relation'].includes(group.id))
  useEffect(() => {
    if (visible || !ref.current) return
    const observer = new IntersectionObserver(entries => {
      if (entries.some(e => e.isIntersecting)) setVisible(true)
    }, { rootMargin: '320px' })
    observer.observe(ref.current.children[0])
    observer.observe(ref.current.lastElementChild!)
    return () => observer.disconnect()
  }, [visible])

  useLayoutEffect(() => {
    if (!visible || !ref.current) return
    const boxes = Array.from(ref.current.querySelectorAll<HTMLElement>('.dock-glyph'))
    // Scale each preview uniformly. Tall fractions and wide matrices have
    // different natural sizes. Read all dimensions before writing styles.
    function fit() {
      const sizes = boxes.map(box => {
        const cell = box.parentElement!
        return Math.min(1, (cell.clientWidth - 4) / (box.offsetWidth || 1), (cell.clientHeight - 3) / (box.offsetHeight || 1))
      })
      boxes.forEach((box, i) => { box.style.transform = `scale(${sizes[i]})` })
    }
    const observer = new ResizeObserver(fit)
    observer.observe(ref.current.children[0])
    fit()
    let alive = true
    void document.fonts.ready.then(() => { if (alive) fit() })
    return () => { observer.disconnect(); alive = false }
  }, [visible])

  return <div ref={ref} className="dock-group" role="group" aria-label={symbolName(group.title)} data-family={group.id}
    style={{ '--columns': Math.ceil(group.items.length / 4), '--cell-width': group.width + 'px' } as CSSProperties}>
    {group.items.map((entry, index) => <button key={entry.latex} type="button" className="dock-cell"
      data-index={index} aria-label={t('插入', 'Insert ', 'Einfügen · ') + symbolName(entry.name)} aria-description={entry.matrix ? t('选择尺寸', 'Choose dimensions', 'Größe wählen') : entry.latex.replaceAll('#?', '…')}
      tabIndex={index === 0 ? 0 : -1} aria-haspopup="menu"
      onContextMenu={event => openSymbolMenu(event, entry.template)}
      onClick={() => insertSymbol(entry.template, insert)}>
      {visible ? <span className="dock-glyph" aria-hidden="true" dangerouslySetInnerHTML={{ __html: preview(entry) }} />
        : <span aria-hidden="true">{entry.label}</span>}
    </button>)}
  </div>
})

export const MathDock = memo(function MathDock({ insert, onLibrary, onCommand, formula, inline, alignment }: DockProps) {
  useLanguage()
  const strip = useRef<HTMLDivElement>(null)
  const tabs = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState(0)
  const [expanded, setExpanded] = useState(false)
  const [hidden, setHidden] = useState(false)
  const activeIndex = useRef(0)
  const programmed = useRef(false)

  function mark(index: number) {
    if (activeIndex.current === index) return
    activeIndex.current = index
    setActive(index)
    const nav = tabs.current!
    const tab = nav.children[index] as HTMLElement
    if (tab.offsetLeft < nav.scrollLeft || tab.offsetLeft + tab.offsetWidth > nav.scrollLeft + nav.clientWidth)
      nav.scrollLeft = tab.offsetLeft - (nav.clientWidth - tab.offsetWidth) / 2
  }

  function jump(index: number) {
    mark(index)
    if (hidden) { setHidden(false); return }
    const row = strip.current!
    const cell = row.children[index].firstElementChild as HTMLElement
    programmed.current = true
    row.scrollTo({ left: expanded ? 0 : cell.offsetLeft, top: expanded ? cell.offsetTop : 0 })
  }

  useLayoutEffect(() => {
    if (!hidden) jump(activeIndex.current)
  }, [expanded, hidden])

  useEffect(() => {
    const row = strip.current!
    const nav = tabs.current!
    const horizontalWheel = (event: WheelEvent) => {
      const host = event.currentTarget as HTMLElement
      if (event.ctrlKey || event.shiftKey || Math.abs(event.deltaX) >= Math.abs(event.deltaY)
        || host.scrollWidth <= host.clientWidth || (expanded && host === row)) return
      event.preventDefault()
      programmed.current = false
      host.scrollLeft += event.deltaY * (event.deltaMode === 1 ? 18 : 1)
    }
    row.addEventListener('wheel', horizontalWheel, { passive: false })
    nav.addEventListener('wheel', horizontalWheel, { passive: false })
    return () => {
      row.removeEventListener('wheel', horizontalWheel)
      nav.removeEventListener('wheel', horizontalWheel)
    }
  }, [expanded])

  function navigate(event: KeyboardEvent<HTMLDivElement>) {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp'].includes(event.key)) return
    const cell = (event.target as HTMLElement).closest<HTMLButtonElement>('.dock-cell')
    if (!cell) return
    const row = strip.current!
    const cells = Array.from(row.querySelectorAll<HTMLButtonElement>('.dock-cell'))
    // The Greek group has rows of related variants. All other compact
    // groups are column-major, including the boundary between groups.
    if (!expanded) {
      const greek = cells.splice(0, DOCK_GROUPS[0].items.length)
      cells.unshift(...greek.map((_, i) => greek[(i % 4) * (greek.length / 4) + Math.floor(i / 4)]))
    }
    const columns = expanded ? Math.round(row.clientWidth / cell.getBoundingClientRect().width) : 1
    const dx = expanded ? 1 : 4
    const delta = event.key === 'ArrowLeft' ? -dx : event.key === 'ArrowRight' ? dx : event.key === 'ArrowDown' ? columns : -columns
    event.preventDefault()
    const index = cells.indexOf(cell)
    if (!expanded && ((delta === -1 && index % 4 === 0) || (delta === 1 && index % 4 === 3))) return
    const next = cells[index + delta]
    if (next) {
      next.focus({ preventScroll: true })
      next.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    }
  }

  return <section className={`math-dock${expanded ? ' dock-expanded' : ''}${hidden ? ' dock-hidden' : ''}`}
    aria-label={t('快捷符号面板', 'Quick symbols', 'Schnellzugriff auf Symbole')} onMouseDown={event => {
      if ((event.target as Element).closest('button')) event.preventDefault()
    }}>
    <style>{mathLayout}</style>
    {!hidden && <FormulaTools active={formula} inline={inline} alignment={alignment} onCommand={onCommand} />}
    <div className="dock-header">
      <button className="dock-step" disabled={!active} aria-label={t('上一组符号', 'Previous group', 'Vorherige Gruppe')} onClick={() => jump(active - 1)}><ChevronLeft size={16} /></button>
      <div className="dock-tabs" ref={tabs} role="group" aria-label={t('快捷符号分类', 'Symbol groups', 'Symbolgruppen')}>
        {DOCK_GROUPS.map((group, index) => <button type="button" key={group.id} aria-label={symbolName(group.title)}
          title={symbolName(group.title)} aria-pressed={!hidden && index === active} onClick={() => jump(index)}>
          <span aria-hidden="true">{group.icon}</span><small>{symbolName(group.name)}</small>
        </button>)}
      </div>
      <button className="dock-step" disabled={active === DOCK_GROUPS.length - 1} aria-label={t('下一组符号', 'Next group', 'Nächste Gruppe')} onClick={() => jump(active + 1)}><ChevronRight size={16} /></button>
      <div className="dock-actions">
        <button title={t('在同一面板排列所有快捷符号', 'Show all quick symbols in one grid', 'Alle Symbole in einem Raster anzeigen')} aria-label={t('全览', 'All', 'Alle')} aria-pressed={!hidden && expanded}
          onClick={() => { setExpanded(hidden || !expanded); setHidden(false) }}><Grid3X3 size={15} /><span>{t('全览', 'All', 'Alle')}</span></button>
        <button title={t('查找、收藏及自定义符号', 'Search, favorite and customize symbols', 'Symbole suchen, als Favoriten speichern und anpassen')} aria-label={t('符号库', 'Library', 'Bibliothek')} onClick={onLibrary}><Library size={15} /><span>{t('符号库', 'Library', 'Bibliothek')}</span></button>
        <button title={hidden ? t('展开符号面板', 'Expand symbol panel', 'Symbolleiste einblenden') : t('收起符号面板', 'Collapse symbol panel', 'Symbolleiste ausblenden')} aria-label={hidden ? t('展开符号面板', 'Expand symbol panel', 'Symbolleiste einblenden') : t('收起符号面板', 'Collapse symbol panel', 'Symbolleiste ausblenden')}
          aria-expanded={!hidden} onClick={() => setHidden(!hidden)}>{hidden ? <ChevronUp size={16} /> : <ChevronDown size={16} />}</button>
      </div>
    </div>
    <div ref={strip} className="dock-track" role="group" aria-label={t('常用数学结构', 'Common math structures', 'Häufige mathematische Strukturen')} hidden={hidden}
      onKeyDown={navigate} onPointerDown={() => { programmed.current = false }}
      onFocus={event => {
        const group = (event.target as HTMLElement).closest<HTMLElement>('.dock-group')
        if (group) mark(Array.from(strip.current!.children).indexOf(group))
      }}
      onScroll={event => {
        if (programmed.current || expanded || hidden) return
        const row = event.currentTarget
        const i = Array.from(row.children).findIndex(group => {
          const box = group as HTMLElement
          return box.offsetLeft + box.offsetWidth > row.scrollLeft + 16
        })
        if (i !== -1) mark(i)
      }}>
      {DOCK_GROUPS.map(group => <SymbolGrid key={group.id} group={group} insert={insert} />)}
    </div>
    {!hidden && <DockHint strip={strip} />}
  </section>
})
