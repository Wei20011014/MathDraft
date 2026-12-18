import { t } from '../lib/i18n'
import { useLayoutEffect, useRef, useState } from 'react'
import { Check, Library, Redo2, Undo2, X } from 'lucide-react'
import type { JSONContent } from '@tiptap/core'
import { MathEditor, type MathEditorHandle, type MathSelection } from '../editor/MathEditor'
import { textBounds } from '../lib/drawing'
import { labelDocument } from '../lib/drawingFormula'
import { normalizeMathInput } from '../lib/latex'
import { previewAlignBody } from '../lib/alignment'
import type { ShortcutPreferences } from '../lib/shortcuts'
import type { LabelEdit } from './DrawingSurface'
import SymbolLibrary from './SymbolLibrary'
import './math-label.css'

type Props = {
  edit: LabelEdit
  shortcutPreferences: ShortcutPreferences
  onContent: (value: JSONContent) => void
  finish: (cancel?: boolean) => void
}

function LabelSymbols({ source, close }: { source?: string; close: (latex?: string) => void }) {
  const panel = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const dialog = panel.current!
    dialog.showModal()
    dialog.querySelector('input')?.focus()
    return () => dialog.close()
  }, [])
  return <dialog className="pad-symbol-picker" ref={panel} aria-label={t('图中公式符号库', 'Drawing symbol library', 'Symbolbibliothek der Zeichnung')}
    onKeyDown={e => e.stopPropagation()} onCancel={() => close()}>
    <div className="modal-header"><h2>{t('数学与理论物理符号库', 'Math and physics symbols', 'Mathematische und physikalische Symbole')}</h2>
      <button className="icon-button" aria-label={t('返回图中公式', 'Back to the formula in the drawing', 'Zurück zur Formel in der Zeichnung')} onClick={() => close()}><X size={18} /></button>
    </div>
    <SymbolLibrary onInsert={close} currentFormula={source} />
  </dialog>
}

export default function MathLabelEditor({ edit, shortcutPreferences, onContent, finish }: Props) {
  // A single Tiptap instance owns paragraphs, math selections and undo while
  // editing. Only the finished label is committed to the drawing undo stack.
  const [initial] = useState(() => labelDocument(edit.stroke))
  const [picker, setPicker] = useState(false)
  const [selected, setSelected] = useState<MathSelection | null>(null)
  const [source, setSource] = useState('')
  const writingSource = useRef(false)
  const editor = useRef<MathEditorHandle>(null)
  const card = useRef<HTMLDivElement>(null)
  // Keep the panel anchored while a new math field is still empty or
  // a partially typed command cannot yet be rendered on the canvas.
  const anchor = useRef(edit.stroke)
  const placement = edit.preview ?? (edit.issue ? anchor.current : edit.stroke)
  useLayoutEffect(() => { anchor.current = placement }, [placement])
  const { x, y, width, height } = textBounds(placement)

  function onSelect(next: MathSelection | null) {
    setSelected(next)
    if (!writingSource.current) setSource(next?.latex ?? '')
  }
  function changeSource(value: string) {
    setSource(value)
    if (!selected) return
    const input = normalizeMathInput(value, selected.kind)
    editor.current?.updateMath(selected.pos, input.latex, input.kind)
  }
  function resume() {
    writingSource.current = false
    editor.current?.resumeText()
  }

  useLayoutEffect(() => {
    const panel = card.current!
    const paper = panel.parentElement!.querySelector('canvas')!
    function place() {
      const { clientWidth: w, clientHeight: h } = paper
      const start = y * h / 600, bottom = (y + height) * h / 600
      let left = Math.min(w - panel.offsetWidth - 8, x * w / 1000 - 20)
      let top = bottom + 12
      if (top + panel.offsetHeight > h - 8) {
        const rightOfLabel = (x + width) * w / 1000 + 12
        const leftOfLabel = x * w / 1000 - panel.offsetWidth - 12
        if (start >= panel.offsetHeight + 20) top = start - panel.offsetHeight - 12
        else if (rightOfLabel + panel.offsetWidth <= w - 8 || leftOfLabel >= 8) {
          left = leftOfLabel >= 8 ? leftOfLabel : rightOfLabel
          top = Math.min(h - panel.offsetHeight - 8, start)
        }
      }
      // When no edge fits, allow just the bottom of the card to extend
      // past the canvas. The text area keeps its height and scroll position.
      panel.classList.toggle('docked', top + panel.offsetHeight > h - 8)
      panel.style.left = Math.max(8, left) + 'px'
      panel.style.setProperty('--label-top', Math.max(8, top) + 'px')
      if (panel.contains(document.activeElement)) panel.scrollIntoView({ block: 'nearest' })
    }
    place()
    const observer = new ResizeObserver(place)
    observer.observe(paper)
    observer.observe(panel)
    return () => observer.disconnect()
  }, [x, y, width, height])

  return <>
    {!edit.preview && <i className="pad-math-anchor" aria-hidden="true"
      style={{ left: Math.min(99, x / 10) + '%', top: Math.min(59, y / 10) + 'cqw' }} />}
    <div className="pad-math-editor" role="group" aria-label={t('编辑图中文字与公式', 'Edit text and formulas in the drawing', 'Text und Formeln in der Zeichnung bearbeiten')} ref={card}
      onKeyDownCapture={e => {
        if (!e.nativeEvent.isComposing && e.keyCode !== 229 && e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
          e.preventDefault()
          e.stopPropagation()
          finish()
        }
      }}
      onKeyDown={e => {
        e.stopPropagation()
        if (e.key !== 'Escape' || e.nativeEvent.isComposing || e.keyCode === 229) return
        e.preventDefault()
        if (selected) resume()
        else finish(true)
      }}>
      <div className="pad-math-buttons" role="toolbar" aria-label={t('图中文字工具', 'Label tools', 'Beschriftungswerkzeuge')} onMouseDown={e => e.preventDefault()}>
        <button aria-label={t('图中继续文字', 'Continue label text', 'Beschriftung als Text fortsetzen')} title={t('离开公式，继续输入文字', 'Exit the formula and continue typing text', 'Formel verlassen und Text weiterschreiben')} onClick={resume}>{t('文字', 'Text', 'Text')}</button>
        <button aria-label={t('图中插入行内公式', 'Insert inline formula in label', 'Inline-Formel in Beschriftung einfügen')} title={t('插入行内公式 $…$', 'Insert inline math $…$', 'Inline-Formel $…$ einfügen')} onClick={() => editor.current?.insertMath('inline')}>
          <i>ƒ</i> {t('行内', 'Inline', 'Inline')}
        </button>
        <button aria-label={t('图中插入多行推导', 'Insert multiline formula in label', 'Mehrzeilige Formel in Beschriftung einfügen')} title={t('插入多行推导 align', 'Insert multiline math (align)', 'Mehrzeilige Formel einfügen (align)')} onClick={() => editor.current?.insertMath('align')}>
          <span aria-hidden="true">≡</span> {t('多行推导', 'Multiline', 'Mehrzeilig')}
        </button>
        <button className="pad-math-library" onClick={() => setPicker(true)}><Library size={14} />{t('符号库', 'Symbols', 'Symbole')}</button>
        <button className="label-history" aria-label={t('标注撤销', 'Undo label edit', 'Änderung der Beschriftung rückgängig machen')} title={t('撤销', 'Undo', 'Rückgängig')} onClick={() => editor.current?.undo()}><Undo2 size={15} /></button>
        <button className="label-history" aria-label={t('标注重做', 'Redo label edit', 'Änderung der Beschriftung wiederholen')} title={t('重做', 'Redo', 'Wiederholen')} onClick={() => editor.current?.redo()}><Redo2 size={15} /></button>
      </div>
      <div className="pad-label-document" style={{ color: edit.stroke.color }}>
        <MathEditor ref={editor} drawingLabel documentId="drawing-label" content={initial}
          onChange={onContent} onMathSelect={onSelect} shortcutPreferences={shortcutPreferences} />
      </div>
      {selected && <label className="pad-math-source"><span>LaTeX</span>
        <textarea value={source} spellCheck={false} aria-label={t('图中公式 LaTeX 源码', 'LaTeX source of the formula in the drawing', 'LaTeX-Code der Formel in der Zeichnung')} rows={selected.kind === 'inline' ? 1 : 2}
          placeholder={t('可输入或粘贴 LaTeX', 'Type or paste LaTeX', 'LaTeX eingeben oder einfügen')} onChange={event => changeSource(event.target.value)}
          onFocus={() => { writingSource.current = true }} onBlur={() => { writingSource.current = false }} />
      </label>}
      <div className="pad-math-footer">
        <small aria-live="polite" className={edit.issue ? 'problem' : ''}>
          {edit.issue ?? (selected ? t('Esc 返回文字', 'Esc to return to text', 'Esc für Text') : t('Enter 换行 · Ctrl / ⌘ Enter 完成', 'Enter for a new line · Ctrl / ⌘ Enter to finish', 'Enter für neue Zeile · Strg / ⌘ Enter zum Abschließen'))}
        </small>
        <button onClick={() => finish(true)}>{t('取消', 'Cancel', 'Abbrechen')}</button>
        <button className="apply" disabled={!edit.preview} onClick={() => finish()}><Check size={14} />{t('完成', 'Done', 'Fertig')}</button>
      </div>
    </div>
    {picker && <LabelSymbols source={selected?.kind === 'align'
      ? '\\begin{aligned}' + previewAlignBody(selected.latex) + '\\end{aligned}' : selected?.latex}
      close={latex => {
        setPicker(false)
        requestAnimationFrame(() => {
          if (latex) editor.current?.insertTemplate(latex)
          else editor.current?.focus()
        })
      }} />}
  </>
}
