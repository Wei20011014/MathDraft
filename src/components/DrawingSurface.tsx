import { t, getLanguage } from '../lib/i18n'
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as Pointer } from 'react'
import { Pencil } from 'lucide-react'
import type { JSONContent } from '@tiptap/core'
import {
  drawingPoint, isDrawingLabel, renderDrawing, textBounds, type DrawingData, type DrawingPoint, type DrawingStroke,
  type DrawingMathImage,
} from '../lib/drawing'
import type { ShortcutPreferences } from '../lib/shortcuts'
import MathLabelEditor from './MathLabelEditor'
import { boundsOf, handlesFor, moveStroke, pickStroke, resizeStroke } from '../lib/drawingGeometry'
import { dragEndpoint, finishShape, isFreehand, isLine, makeStroke, type PadTool, type Paint } from '../lib/drawingTools'

export type LabelEdit = { stroke: DrawingStroke; index: number; preview?: DrawingStroke; issue?: string }
type Props = {
  drawing: DrawingData; tool: PadTool; paint: Paint; selected: number; editing: LabelEdit | null
  mathImage: DrawingMathImage; shortcutPreferences: ShortcutPreferences
  onSelect: (index: number) => void; onCommit: (index: number, stroke: DrawingStroke) => void
  onEdit: (edit: LabelEdit) => void; onContent: (value: JSONContent) => void; onEndEdit: (cancel?: boolean) => boolean
  capacity: (count: number) => number
}
type Gesture = {
  pointer: number; start: DrawingPoint; index: number; original: DrawingStroke; current: DrawingStroke
  action: 'create' | 'move' | 'resize'; handle?: ReturnType<typeof handlesFor>[number]; budget: number
}

function drawSelection(target: HTMLCanvasElement, stroke: DrawingStroke) {
  const context = target.getContext('2d')!
  const px = 1000 / target.clientWidth
  context.save()
  context.setTransform(target.width / 1000, 0, 0, target.height / 600, 0, 0)
  context.strokeStyle = '#14725b'
  context.fillStyle = '#ffffff'
  context.lineWidth = 1.25 * px
  if (!isLine(stroke.tool)) {
    const { x, y, width, height } = boundsOf(stroke)
    context.setLineDash([4 * px, 3 * px])
    context.strokeRect(x, y, width, height)
    context.setLineDash([])
  }
  for (const handle of handlesFor(stroke)) {
    context.beginPath()
    context.arc(handle.x, handle.y, 4.25 * px, 0, 2 * Math.PI)
    context.fill()
    context.stroke()
  }
  context.restore()
}

// Redraw at most once per frame. Only pointerup records the completed drag
// in the undo stack. Selection marks never touch the stored image or PNG.
export default function DrawingSurface(props: Props) {
  const { drawing, tool, paint, selected, editing, onSelect, onCommit, onEdit, onContent, onEndEdit, capacity } = props
  const canvas = useRef<HTMLCanvasElement>(null)
  const ink = useRef<HTMLCanvasElement | null>(null)
  const gesture = useRef<Gesture | null>(null)
  const frame = useRef(0)
  const [active, setActive] = useState(false)
  const language = getLanguage()
  const current = useRef(props)
  current.current = props

  function paintPaper() {
    const paper = canvas.current
    if (!paper || !paper.clientWidth) return
    const { drawing, selected, editing, mathImage } = current.current
    const zoom = Math.min(2, window.devicePixelRatio || 1)
    const w = Math.round(paper.clientWidth * zoom), h = Math.round(paper.clientHeight * zoom)
    if (paper.width !== w) paper.width = w
    if (paper.height !== h) paper.height = h
    const drag = gesture.current
    let strokes = drawing.strokes
    if (drag) {
      strokes = strokes.slice()
      strokes[drag.index] = drag.current
    } else if (editing?.preview) {
      strokes = strokes.slice()
      strokes[editing.index] = editing.preview
    } else if (editing) strokes = strokes.filter((_, i) => i !== editing.index)
    const failed: DrawingStroke[] = []
    ink.current = renderDrawing(paper, { ...drawing, strokes }, {
      inkCanvas: ink.current ?? undefined,
      mathImage(stroke) {
        try { return mathImage(stroke) }
        catch { failed.push(stroke); return undefined }
      },
    })
    // Keep an invalid label in a restored file locatable for repair. Never
    // include this diagnostic or the selection handles in exported images.
    if (failed.length) {
      const context = paper.getContext('2d')!
      context.save()
      context.setTransform(w / 1000, 0, 0, h / 600, 0, 0)
      context.fillStyle = '#b55451'
      context.font = '17px sans-serif'
      context.textBaseline = 'top'
      for (const stroke of failed) {
        const { x, y } = textBounds(stroke)
        context.fillText(t('⚠ 双击修正标注', '⚠ Double-click to fix label', '⚠ Zum Korrigieren doppelklicken'), x, y)
      }
      context.restore()
    }
    if (!editing && strokes[selected] && drag?.action !== 'create') drawSelection(paper, strokes[selected])
  }
  function schedulePaint() {
    if (!frame.current) frame.current = requestAnimationFrame(() => { frame.current = 0; paintPaper() })
  }

  useEffect(() => {
    const observer = new ResizeObserver(schedulePaint)
    observer.observe(canvas.current!)
    return () => { observer.disconnect(); cancelAnimationFrame(frame.current); frame.current = 0 }
  }, [])
  useLayoutEffect(() => {
    paintPaper()
    if (canvas.current) canvas.current.style.cursor = ''
  }, [drawing, selected, tool, active, editing?.index, editing?.preview, props.mathImage, language])
  useEffect(() => {
    if (!active) return
    function cancel(event: KeyboardEvent) {
      if (!gesture.current || event.key !== 'Escape') return
      event.stopPropagation()
      event.preventDefault()
      endCapture()
    }
    document.addEventListener('keydown', cancel, true)
    return () => document.removeEventListener('keydown', cancel, true)
  }, [active])

  function locate(event: Pointer<HTMLCanvasElement>) {
    const rect = event.currentTarget.getBoundingClientRect()
    const point = drawingPoint(event.clientX, event.clientY, rect)
    const px = 1000 / rect.width
    const radius = (event.pointerType === 'touch' ? 14 : 8) * px
    const chosen = drawing.strokes[selected]
    const distance = (h: DrawingPoint) => Math.hypot(point.x - h.x, point.y - h.y)
    const handle = chosen && handlesFor(chosen).filter(h => distance(h) <= radius).sort((a,b) => distance(a) - distance(b))[0]
    const hit = handle ? selected : tool === 'select' || isDrawingLabel(tool) ? pickStroke(drawing.strokes, point, radius * .75) : -1
    return { point, handle, hit }
  }

  function pointerDown(event: Pointer<HTMLCanvasElement>) {
    if (gesture.current || event.button !== 0) return
    event.preventDefault()
    if (editing) { finishLabel(); return }
    const paper = event.currentTarget
    paper.focus({ preventScroll: true })
    const { point, hit, handle } = locate(event)
    const found = drawing.strokes[hit]
    if (isDrawingLabel(tool)) {
      if (found && isDrawingLabel(found.tool)) onEdit({ stroke: found, index: hit })
      else if (capacity(1)) onEdit({ index: drawing.strokes.length,
        stroke: { tool, points: [point], fontSize: paint.fontSize, width: 1, color: paint.color, text: '' } })
      return
    }
    if (tool === 'select') {
      onSelect(hit)
      if (!found) return
      gesture.current = { pointer: event.pointerId, start: point, index: hit, original: found, current: found,
        action: handle ? 'resize' : 'move', handle, budget: 0 }
    } else {
      const budget = capacity(isFreehand(tool) ? 1 : 2)
      if (!budget) return
      const stroke = makeStroke(tool, point, paint)
      gesture.current = { pointer: event.pointerId, start: point, index: drawing.strokes.length, original: stroke,
        current: stroke, action: 'create', budget }
    }
    paper.setPointerCapture(event.pointerId)
    setActive(true)
    schedulePaint()
  }
  function pointerMove(event: Pointer<HTMLCanvasElement>) {
    const drag = gesture.current
    if (!drag) {
      if (tool === 'select' && !editing) {
        const { handle, hit } = locate(event)
        event.currentTarget.style.cursor = handle?.cursor ?? (hit >= 0 ? 'move' : 'default')
      }
      return
    }
    if (event.pointerId !== drag.pointer) return
    const bounds = event.currentTarget.getBoundingClientRect()
    const point = drawingPoint(event.clientX, event.clientY, bounds)
    const dx = point.x - drag.start.x, dy = point.y - drag.start.y
    if (drag.action !== 'create') {
      if (!dx && !dy) drag.current = drag.original
      else if (drag.handle) {
        // Keep the grab offset so a handle does not jump to the pointer.
        let end = { x: drag.handle.x + dx, y: drag.handle.y + dy }
        if (event.shiftKey && isLine(drag.original.tool)) {
          const fixed = drag.original.points[drag.handle.id === 'start' ? 1 : 0]
          end = dragEndpoint(drag.original.tool, fixed, end, true)
        }
        drag.current = resizeStroke(drag.original, drag.handle.id, end, event.shiftKey)
      } else drag.current = moveStroke(drag.original, dx, dy)
    } else if (isFreehand(tool)) {
      const points = drag.current.points
      const samples = event.nativeEvent.getCoalescedEvents?.() ?? []
      for (const sample of samples.length ? samples : [event.nativeEvent]) {
        if (points.length >= drag.budget) break
        const p = drawingPoint(sample.clientX, sample.clientY, bounds)
        const last = points[points.length - 1]
        if (Math.hypot(p.x - last.x, p.y - last.y) >= 1.2) points.push(p)
      }
    } else drag.current.points[1] = dragEndpoint(tool, drag.start, point, event.shiftKey)
    schedulePaint()
  }
  function endCapture() {
    const pointer = gesture.current?.pointer
    gesture.current = null
    if (pointer !== undefined && canvas.current?.hasPointerCapture(pointer)) canvas.current.releasePointerCapture(pointer)
    setActive(false)
    schedulePaint()
  }
  function finish(event: Pointer<HTMLCanvasElement>) {
    const drag = gesture.current
    if (!drag || drag.pointer !== event.pointerId) return
    if (event.type === 'pointerup') {
      pointerMove(event)
      if (drag.action === 'create') onCommit(drag.index, finishShape(drag.current, tool))
      else if (drag.current !== drag.original) onCommit(drag.index, drag.current)
    }
    endCapture()
  }

  function finishLabel(cancel = false) {
    if (onEndEdit(cancel)) canvas.current?.focus({ preventScroll: true })
  }
  return <div className={'drawing-paper tool-' + tool}>
    <canvas ref={canvas} width={1000} height={600} tabIndex={0} role="img" aria-label={t('手绘区域：按住并拖动绘画', 'Drawing area. Drag to draw.', 'Zeichenfläche. Ziehen zum Zeichnen.')}
      onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={finish}
      onPointerCancel={finish} onLostPointerCapture={finish}
      onDoubleClick={e => {
        if (tool !== 'select' || editing) return
        const rect = e.currentTarget.getBoundingClientRect()
        const point = drawingPoint(e.clientX, e.clientY, rect)
        const index = pickStroke(drawing.strokes, point, 6 * 1000 / rect.width)
        const stroke = drawing.strokes[index]
        if (stroke && isDrawingLabel(stroke.tool)) onEdit({ index, stroke })
      }} />
    {!drawing.strokes.length && !active && !editing && <div className="drawing-empty-hint" aria-hidden="true">
      <Pencil size={22} /><span>{t('在这里画下第一个想法', 'Sketch your first idea', 'Skizziere deine erste Idee')}</span><small>{t('选择工具后，在画纸上单击或拖动', 'Choose a tool, then click or drag on the canvas.', 'Wähle ein Werkzeug und klicke oder ziehe auf der Zeichenfläche.')}</small>
    </div>}
    {editing && <MathLabelEditor key={editing.index} edit={editing}
      shortcutPreferences={props.shortcutPreferences} onContent={onContent} finish={finishLabel} />}
  </div>
}
