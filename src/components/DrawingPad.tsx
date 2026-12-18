import { t } from '../lib/i18n'
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Download, ImagePlus } from 'lucide-react'
import type { JSONContent } from '@tiptap/core'
import {
  exportDrawing, isDrawingLabel, isDrawingContent, isMeasuredLabel, MAX_DRAWING_CONTENT, MAX_DRAWING_POINTS, MAX_DRAWING_STROKES,
  type DrawingAsset, type DrawingBackground, type DrawingData, type DrawingStroke,
} from '../lib/drawing'
import { fitLabel, isFreehand, type PadTool, type Paint } from '../lib/drawingTools'
import { moveStroke } from '../lib/drawingGeometry'
import { DrawingMath } from '../lib/drawingMath'
import { DrawingText } from '../lib/drawingText'
import { drawingFormula } from '../lib/drawingFormula'
import { serializeDocument } from '../lib/latex'
import type { ShortcutPreferences } from '../lib/shortcuts'
import { useDrawingHistory } from './useDrawingHistory'
import DrawingSurface, { type LabelEdit } from './DrawingSurface'
import { DrawingInspector, DrawingToolbar } from './DrawingTools'
import './drawing-pad.css'

type DrawingPadProps = {
  initialDrawing?: DrawingData
  initialCaption?: string
  shortcutPreferences: ShortcutPreferences
  onInsert: (asset: DrawingAsset) => void
  onNotify?: (message: string) => void
}

function withStroke(drawing: DrawingData, index: number, stroke: DrawingStroke) {
  const strokes = drawing.strokes.slice()
  strokes[index] = stroke
  return { ...drawing, strokes }
}

export default function DrawingPad({ initialDrawing, initialCaption, shortcutPreferences, onInsert, onNotify }: DrawingPadProps) {
  const { history, historyRef, pushDrawing, undo, redo, caption, setCaption,
    cacheStatus, cacheError, markInserted, stageText } = useDrawingHistory(initialDrawing, initialCaption)
  const drawing = history.present
  const [tool, setTool] = useState<PadTool>(() => drawing.strokes.length ? 'select' : 'pen')
  const [style, setStyle] = useState<Paint>({ color: '#253d32', width: 3, fontSize: 28 })
  const [selected, setSelected] = useState(-1)
  const [editing, setEditing] = useState<LabelEdit | null>(null)
  const editRef = useRef<LabelEdit | null>(null)
  const selectedStroke = drawing.strokes[selected]
  const target = editing?.stroke ?? selectedStroke
  const [status, setStatus] = useState('')
  const [renderers, setRenderers] = useState<{ math: DrawingMath; text: DrawingText } | null>(null)
  const [fontError, setFontError] = useState('')
  useEffect(() => {
    let active = true
    const math = new DrawingMath()
    const text = new DrawingText(math)
    math.prepare().then(() => { if (active) setRenderers({ math, text }) })
      .catch(() => { if (active) setFontError(t('数学字体加载失败，请重新打开画板', 'Math fonts failed to load. Reopen the drawing pad.', 'Die Mathematikschriften konnten nicht geladen werden. Öffne das Zeichenbrett erneut.')) })
    return () => { active = false; text.dispose(); math.dispose() }
  }, [])
  const mathImage = useCallback((stroke: DrawingStroke) => {
    if (!renderers) return
    if (stroke.content) return renderers.text.render(stroke.content, stroke.color).canvas
    return renderers.math.render(drawingFormula(stroke.text ?? ''), stroke.color).canvas
  }, [renderers])
  const paint: Paint = target ? {
    color: target.color, width: target.width, fill: target.fill, fontSize: target.fontSize ?? style.fontSize,
  } : style

  function capacity(count: number) {
    const { strokes } = historyRef.current.present
    const available = MAX_DRAWING_POINTS - strokes.reduce((sum, item) => sum + item.points.length, 0)
    if (strokes.length >= MAX_DRAWING_STROKES || available < count) {
      setStatus(t('画纸内容已达上限，请先下载或插入草稿', 'Canvas full. Download the image or insert it into the draft first.', 'Die Zeichenfläche ist voll. Lade das Bild herunter oder füge es in den Entwurf ein.'))
      return 0
    }
    return available
  }
  function select(index: number) {
    setSelected(index)
    setStatus('')
  }
  function choose(value: PadTool) {
    if (!endEdit()) return
    setTool(value)
    select(-1)
  }
  function commit(index: number, stroke: DrawingStroke) {
    const current = historyRef.current.present
    pushDrawing(withStroke(current, index, stroke))
    setStatus('')
    if (index < current.strokes.length || !isFreehand(stroke.tool)) {
      setTool('select')
      setSelected(index)
    }
  }
  function beginEdit(edit: LabelEdit) {
    choose('select')
    const opened = { ...edit, preview: edit.stroke.text ? edit.stroke : undefined }
    editRef.current = opened
    setEditing(opened)
  }
  function updateLabel({ stroke, index }: LabelEdit) {
    const next: LabelEdit = { stroke, index }
    const source = stroke.text ?? ''
    if (source.trim()) {
      try {
        if (source.length > MAX_DRAWING_CONTENT) throw new Error(t(`标注最多可输入 ${MAX_DRAWING_CONTENT} 个字符`, `Labels are limited to ${MAX_DRAWING_CONTENT} characters.`, `Eine Beschriftung darf höchstens ${MAX_DRAWING_CONTENT} Zeichen enthalten.`))
        if (!renderers) throw new Error(fontError || t('正在加载数学字体…', 'Loading math fonts…', 'Mathematikschriften werden geladen…'))
        if (!isDrawingContent(stroke.content)) throw new Error(t('请填写公式或删除空的公式框', 'Fill in or remove the empty formula.', 'Fülle das leere Formelfeld aus oder entferne es.'))
        const { width, height } = renderers.text.render(stroke.content, stroke.color)
        const fitted = fitLabel({ ...stroke, mathSize: { width, height } })
        if (!fitted) throw new Error(t('标注超出画纸，请拆成两条', 'This label extends beyond the canvas. Split it in two.', 'Die Beschriftung ragt über die Zeichenfläche hinaus. Teile sie in zwei Teile auf.'))
        next.preview = fitted
      } catch (error) {
        next.issue = error instanceof Error ? error.message : t('请检查标注内容', 'Check the label contents.', 'Prüfe die Beschriftung.')
      }
    }
    editRef.current = next
    setEditing(next)
    stageText(next.preview ? withStroke(historyRef.current.present, index, next.preview) : null)
  }
  useEffect(() => {
    const edit = editRef.current
    if (edit?.stroke.content) updateLabel(edit)
  }, [renderers, fontError])
  function changeContent(content: JSONContent) {
    const edit = editRef.current
    if (!edit) return
    updateLabel({ index: edit.index, stroke: { ...edit.stroke, tool: 'text', content, text: serializeDocument(content) } })
  }
  function endEdit(cancel = false) {
    const edit = editRef.current
    if (!edit) return true
    if (!cancel && edit.issue) return false
    editRef.current = null
    setEditing(null)
    stageText(null)
    const previous = historyRef.current.present.strokes[edit.index]
    if (!cancel && edit.preview && edit.stroke !== previous) {
      commit(edit.index, edit.preview)
      return true
    }
    select(previous ? edit.index : -1)
    return true
  }
  function changeStyle(patch: Partial<Paint>) {
    setStyle(old => ({ ...old, ...patch }))
    if (editRef.current) {
      const { index, stroke } = editRef.current
      const next = { ...stroke, ...patch }
      if (next.content) return updateLabel({ index, stroke: next })
      const fitted = next.text?.trim() ? fitLabel(next) : undefined
      editRef.current = { index, stroke: next, preview: fitted ?? undefined }
      setEditing(editRef.current)
      if (fitted) stageText(withStroke(historyRef.current.present, index, fitted))
      return
    }
    if (selectedStroke) {
      const next = { ...selectedStroke, ...patch }
      const result = isDrawingLabel(next.tool) ? fitLabel(next) : next
      if (result) commit(selected, result)
    }
  }
  function remove() {
    if (!selectedStroke) return
    pushDrawing({ ...drawing, strokes: drawing.strokes.filter((_, i) => i !== selected) })
    select(-1)
  }
  function duplicate() {
    if (!selectedStroke || !capacity(selectedStroke.points.length)) return
    commit(drawing.strokes.length, moveStroke(selectedStroke, 24, 24))
    setSelected(drawing.strokes.length)
  }
  function order(front: boolean) {
    if (!selectedStroke) return
    const strokes = drawing.strokes.slice()
    strokes.splice(selected, 1)
    if (front) strokes.push(selectedStroke)
    else strokes.unshift(selectedStroke)
    pushDrawing({ ...drawing, strokes })
    select(front ? strokes.length - 1 : 0)
  }
  function replay(forward: boolean) {
    if (editRef.current) return
    select(-1)
    if (forward) redo()
    else undo()
  }
  function keyDown(event: KeyboardEvent<HTMLElement>) {
    if (editing) {
      if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
        event.preventDefault()
        event.stopPropagation()
        endEdit(true)
      }
      return
    }
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) return
    const cmd = event.metaKey || event.ctrlKey
    const key = event.key.toLowerCase()
    const delta = event.shiftKey ? 10 : 1
    const arrows: Record<string, [number, number]> = {
      arrowleft: [-delta, 0], arrowright: [delta, 0], arrowup: [0, -delta], arrowdown: [0, delta],
    }
    if (cmd && (key === 'z' || key === 'y')) replay(key === 'y' || event.shiftKey)
    else if (key === 'escape' && (selectedStroke || tool !== 'select')) choose('select')
    else if (!selectedStroke) return
    else if (key === 'delete' || key === 'backspace') remove()
    else if (cmd && key === 'd') duplicate()
    else if (arrows[key]) commit(selected, moveStroke(selectedStroke, ...arrows[key]))
    else if (key === 'enter' && isDrawingLabel(selectedStroke.tool) && event.target instanceof HTMLCanvasElement)
      beginEdit({ index: selected, stroke: selectedStroke })
    else return
    event.preventDefault()
    event.stopPropagation()
  }
  function exportImage(insert: boolean) {
    if (!endEdit()) return
    try {
      const asset = exportDrawing(historyRef.current.present, caption, mathImage)
      if (insert) {
        onInsert(asset)
        markInserted()
      } else {
        const link = document.createElement('a')
        link.href = asset.dataUrl
        link.download = asset.caption.replace(/[<>:"/\\|?*]/g, '_') + '.png'
        link.click()
        onNotify?.(t('PNG 图片已下载', 'PNG downloaded', 'PNG heruntergeladen'))
      }
    } catch (error) { setStatus(error instanceof Error ? error.message : t('无法生成图片，请稍后重试', 'Cannot generate the image. Please try again.', 'Das Bild konnte nicht erstellt werden. Versuche es erneut.')) }
  }

  const hasStrokes = !editing?.issue && (drawing.strokes.some(stroke => stroke.tool !== 'eraser') || !!editing?.stroke.text?.trim())
  const mathLoading = !renderers && drawing.strokes.some(isMeasuredLabel)
  return <section className="drawing-pad" aria-label={t('手绘画板', 'Drawing pad', 'Zeichenbrett')} onKeyDown={keyDown}>
    <DrawingToolbar tool={tool} choose={choose} hasPast={!editing && !!history.past.length} hasFuture={!editing && !!history.future.length}
      undo={() => replay(false)} redo={() => replay(true)} empty={!drawing.strokes.length}
      clear={() => { endEdit(true); pushDrawing({ ...drawing, strokes: [] }); select(-1) }} />
    <div className="pad-workarea">
      <DrawingSurface drawing={drawing} tool={tool} paint={paint} selected={selected} editing={editing}
        mathImage={mathImage} shortcutPreferences={shortcutPreferences}
        onSelect={select} onCommit={commit} onEdit={beginEdit} onContent={changeContent} onEndEdit={endEdit} capacity={capacity} />
      <DrawingInspector tool={tool} selected={target} paint={paint} change={changeStyle}
        strokes={drawing.strokes} select={select} editing={!!editing}
        editText={() => beginEdit({ stroke: selectedStroke, index: selected })} duplicate={duplicate} remove={remove}
        atFront={selected === drawing.strokes.length - 1} atBack={selected === 0} order={order} />
    </div>
    <div className="drawing-paper-controls">
      <label>{t('画纸', 'Paper', 'Papier')}<select aria-label={t('画纸背景', 'Canvas background', 'Hintergrund der Zeichenfläche')} value={drawing.background}
        onChange={event => pushDrawing({ ...drawing, background: event.target.value as DrawingBackground })}>
        <option value="grid">{t('方格纸', 'Grid', 'Kariert')}</option><option value="dots">{t('点阵纸', 'Dots', 'Gepunktet')}</option><option value="plain">{t('白纸', 'Plain', 'Blanko')}</option>
      </select></label>
      <span>1000 × 600</span>
      <label className="drawing-caption-label">{t('图注', 'Caption', 'Bildunterschrift')}<input aria-label={t('手绘图片图注', 'Figure caption', 'Bildunterschrift')} maxLength={120} value={caption}
        onChange={event => setCaption(event.target.value)} placeholder={t('例如：一维势阱中的波函数', 'e.g. Wave function in a 1D potential well', 'z. B. Wellenfunktion im 1D-Potentialtopf')} /></label>
      <span>{t('图号随章自动更新', 'Figure numbers follow chapters', 'Nummerierung nach Kapitel')}</span>
    </div>
    <div className="drawing-bottom-row">
      <span role="status" className={'drawing-cache-status' + (status || cacheError ? ' error' : '')}>
        {status || (mathLoading ? fontError || t('正在排版图中公式…', 'Rendering formulas…', 'Formeln werden gesetzt…') : initialDrawing ? t('更新图片后，图形、公式和标注会随草稿保存', 'Updating the figure saves shapes, formulas and labels with the draft.', 'Beim Aktualisieren werden Formen, Formeln und Beschriftungen im Entwurf gespeichert.') : cacheStatus)}
      </span>
      <div>
        <button className="secondary-button" disabled={!hasStrokes} onClick={() => exportImage(false)}><Download size={15} />{t('下载 PNG', 'Download PNG', 'PNG herunterladen')}</button>
        <button className="primary-button" disabled={!hasStrokes} onClick={() => exportImage(true)}>
          <ImagePlus size={16} />{initialDrawing ? t('更新草稿图片', 'Update figure', 'Bild aktualisieren') : t('插入到草稿', 'Insert into draft', 'In Entwurf einfügen')}
        </button>
      </div>
    </div>
  </section>
}
