import { t } from '../lib/i18n'
import { useLanguage } from './LanguageSwitcher'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import {
  AlignCenter, AlignLeft, AlignRight, Bold, ChevronUp, ClipboardPaste, Copy, Equal,
  Eraser, Italic, Palette, Redo2, Scissors, Trash2, Undo2,
} from 'lucide-react'
import './formula-tools.css'

type Props = {
  active: boolean
  inline: boolean
  alignment: 'left' | 'center' | 'right' | 'equals'
  onCommand: (command: string) => void
}

type Menu = 'font' | 'size' | 'color'

export function FormulaTools({ active, inline, alignment, onCommand }: Props) {
  useLanguage()
  const menuNames = { font: t('字体', 'Font', 'Schrift'), size: t('字号', 'Size', 'Größe'), color: t('颜色', 'Color', 'Farbe') }
  const fonts = [
    ['roman', t('正体', 'Upright', 'Aufrecht'), 'Main'], ['sans', t('无衬线体', 'Sans serif', 'Serifenlos'), 'SansSerif'], ['mono', t('等宽体', 'Monospace', 'Nichtproportional'), 'Typewriter'],
    ['calligraphic', t('花体', 'Calligraphic', 'Kalligrafisch'), 'Caligraphic'], ['blackboard', t('黑板粗体', 'Blackboard bold', 'Doppelstrich'), 'AMS'], ['fraktur', t('哥特体', 'Fraktur', 'Fraktur'), 'Fraktur'],
  ]
  const sizes = [
    ['tiny', t('极小', 'Tiny', 'Winzig')], ['scriptsize', t('标注', 'Script', 'Indexgröße')], ['footnotesize', t('脚注', 'Footnote', 'Fußnotengröße')], ['small', t('小', 'Small', 'Klein')], ['normalsize', t('标准', 'Normal', 'Normal')],
    ['large', t('大', 'Large', 'Groß')], ['Large', t('较大', 'Larger', 'Größer')], ['LARGE', t('更大', 'Extra large', 'Sehr groß')], ['huge', t('特大', 'Huge', 'Riesig')], ['Huge', t('极大', 'Largest', 'Maximal')],
  ]
  const colors = [
    ['black', t('黑色', 'Black', 'Schwarz')], ['gray', t('灰色', 'Gray', 'Grau')], ['red', t('红色', 'Red', 'Rot')], ['orange', t('橙色', 'Orange', 'Orange')], ['green', t('绿色', 'Green', 'Grün')],
    ['cyan', t('青色', 'Cyan', 'Cyan')], ['blue', t('蓝色', 'Blue', 'Blau')], ['violet', t('紫色', 'Violet', 'Violett')], ['magenta', t('品红', 'Magenta', 'Magenta')],
  ]
  const root = useRef<HTMLDivElement>(null)
  const strip = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const [menu, setMenu] = useState<Menu | null>(null)

  useEffect(() => {
    const bar = strip.current!
    const scroll = (e: WheelEvent) => {
      if (e.ctrlKey || e.shiftKey || Math.abs(e.deltaX) >= Math.abs(e.deltaY) || bar.scrollWidth <= bar.clientWidth) return
      e.preventDefault()
      bar.scrollLeft += e.deltaY * (e.deltaMode === 1 ? 18 : 1)
    }
    bar.addEventListener('wheel', scroll, { passive: false })
    return () => bar.removeEventListener('wheel', scroll)
  }, [])

  useLayoutEffect(() => {
    if (!menu) return
    if (!active) { setMenu(null); return }
    const host = root.current!
    const list = panel.current!
    const trigger = host.querySelector<HTMLButtonElement>('[data-menu="' + menu + '"]')!
    // Keep popups outside the scroll strip. Full symbol view may leave more
    // room below the toolbar than above it.
    const bounds = host.getBoundingClientRect()
    const above = bounds.top > window.innerHeight - bounds.bottom
    list.style[above ? 'bottom' : 'top'] = '100%'
    list.style[above ? 'top' : 'bottom'] = 'auto'
    list.style.maxHeight = Math.max(0, (above ? bounds.top : window.innerHeight - bounds.bottom) - 6) + 'px'
    const offset = trigger.getBoundingClientRect().left - bounds.left
    list.style.left = Math.max(0, Math.min(offset, bounds.width - list.offsetWidth)) + 'px'

    const items = Array.from(list.querySelectorAll('button'))
    if (trigger === document.activeElement) items[0].focus({ preventScroll: true })
    const close = () => setMenu(null)
    const outside = (e: Event) => { if (!host.contains(e.target as Node)) close() }
    const keydown = (e: KeyboardEvent) => {
      if (e.isComposing || e.ctrlKey || e.altKey || e.metaKey) return
      const current = items.indexOf(document.activeElement as HTMLButtonElement)
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        if (current >= 0) trigger.focus({ preventScroll: true })
        close()
      } else if (current >= 0 && ['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
        e.preventDefault()
        const index = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1
          : (current + (e.key === 'ArrowUp' ? -1 : 1) + items.length) % items.length
        items[index].focus()
      } else if (current < 0 && e.key.length === 1) close()
    }
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('focusin', outside, true)
    document.addEventListener('keydown', keydown, true)
    window.addEventListener('resize', close)
    window.addEventListener('blur', close)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('focusin', outside, true)
      document.removeEventListener('keydown', keydown, true)
      window.removeEventListener('resize', close)
      window.removeEventListener('blur', close)
    }
  }, [menu, active])

  function run(command: string) {
    setMenu(null)
    onCommand(command)
  }
  function tool(command: string, label: string, icon: ReactNode, caption?: string) {
    const align = command.startsWith('align-')
    return <button type="button" data-command={command} aria-label={label} title={label}
      disabled={!active || (align && inline)} aria-pressed={align ? !inline && active && command === 'align-' + alignment : undefined}
      onClick={() => run(command)}>{icon}{caption && <span>{caption}</span>}</button>
  }
  function chooser(kind: Menu, icon?: ReactNode) {
    return <button type="button" data-menu={kind} aria-label={menuNames[kind]} title={menuNames[kind]}
      aria-haspopup="menu" aria-expanded={menu === kind} disabled={!active}
      onClick={() => setMenu(menu === kind ? null : kind)}
      onKeyDown={e => {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setMenu(kind) }
      }}>
      {icon}{kind !== 'color' && menuNames[kind]}<ChevronUp size={12} />
    </button>
  }
  function option(command: string, name: string, sample?: ReactNode, tex?: string) {
    return <button key={command} type="button" role="menuitem" tabIndex={-1} data-command={command}
      aria-label={name} title={name} onClick={() => run(command)}>
      {sample}{name}{tex && <code>{tex}</code>}
    </button>
  }

  return <div ref={root} className="formula-tools" role="group" aria-label={t('公式排版', 'Equation formatting', 'Formelformatierung')}
    onMouseDown={event => event.preventDefault()}>
    <div className="formula-tool-strip" ref={strip} onScroll={() => setMenu(null)}>
      {tool('cut', t('剪切公式选区', 'Cut selection', 'Auswahl ausschneiden'), <Scissors />)}
      {tool('copy', t('复制公式选区', 'Copy selection', 'Auswahl kopieren'), <Copy />)}
      {tool('paste', t('粘贴到公式', 'Paste into equation', 'In Formel einfügen'), <ClipboardPaste />)}
      <i />
      {tool('undo', t('撤销公式编辑', 'Undo equation edit', 'Formeländerung rückgängig machen'), <Undo2 />)}
      {tool('redo', t('重做公式编辑', 'Redo equation edit', 'Formeländerung wiederholen'), <Redo2 />)}
      <i />
      {chooser('font', <b aria-hidden="true">Aa</b>)}
      {chooser('size')}
      {tool('bold', t('粗体', 'Bold', 'Fett'), <Bold />)}
      {tool('italic', t('斜体', 'Italic', 'Kursiv'), <Italic />)}
      {chooser('color', <Palette />)}
      {tool('clearFormat', t('清除格式', 'Clear formatting', 'Formatierung löschen'), <Eraser />, t('清除格式', 'Clear formatting', 'Formatierung löschen'))}
      <i />
      {tool('align-left', t('左对齐', 'Align left', 'Linksbündig'), <AlignLeft />)}
      {tool('align-center', t('居中对齐', 'Center', 'Zentrieren'), <AlignCenter />)}
      {tool('align-right', t('右对齐', 'Align right', 'Rechtsbündig'), <AlignRight />)}
      {tool('align-equals', t('按等号对齐', 'Align at equals signs', 'An Gleichheitszeichen ausrichten'), <Equal />, t('等号对齐', 'Align at =', 'An = ausrichten'))}
      <i />
      {tool('clear', t('清空当前公式', 'Clear current equation', 'Aktuelle Formel leeren'), <Trash2 />, t('清空公式', 'Clear equation', 'Formel leeren'))}
    </div>
    {menu && <div ref={panel} className={'formula-tool-menu formula-menu-' + menu} role="menu" aria-label={menuNames[menu]}>
      {menu === 'font' && fonts.map(([cmd, name, face]) => option(cmd, name,
        <b aria-hidden="true" style={{ fontFamily: 'KaTeX_' + face + ', serif' }}>A</b>))}
      {menu === 'size' && sizes.map(([size, name], i) => option('size:' + size, name,
        <b aria-hidden="true" style={{ fontSize: 10 + i * 1.4 }}>A</b>, '\\' + size))}
      {menu === 'color' && <>
        {option('color:default', t('默认颜色', 'Default color', 'Standardfarbe'), <Eraser size={14} />)}
        {colors.map(([color, name]) => option('color:' + color, name, <i style={{ backgroundColor: color }} />))}
      </>}
    </div>}
  </div>
}
