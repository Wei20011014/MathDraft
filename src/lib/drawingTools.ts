import { isMeasuredLabel, textBounds, type DrawingPoint, type DrawingStroke, type DrawingTool } from './drawing.ts'
import { moveStroke } from './drawingGeometry.ts'

export type PadTool = DrawingTool | 'select' | 'circle' | 'square'
export type Paint = { color: string; width: number; fill?: string; fontSize: number }
export const isShape = (tool: PadTool) => ['circle', 'square', 'ellipse', 'rect', 'triangle', 'diamond'].includes(tool)
export const isLine = (tool: PadTool) => ['line', 'arrow', 'wave', 'zigzag', 'dashed'].includes(tool)
export const isFreehand = (tool: PadTool) => tool === 'pen' || tool === 'eraser'

// A circle and a square are constrained at creation and remain freely editable.
export function makeStroke(tool: Exclude<PadTool, 'select' | 'text' | 'math'>, origin: DrawingPoint, paint: Paint): DrawingStroke {
  return {
    tool: tool === 'circle' ? 'ellipse' : tool === 'square' ? 'rect' : tool,
    color: paint.color,
    width: tool === 'eraser' ? Math.min(60, paint.width * 6) : paint.width,
    ...(isShape(tool) && paint.fill ? { fill: paint.fill } : {}),
    points: isFreehand(tool) ? [origin] : [origin, origin],
  }
}

// Constrain the length before constructing the endpoint so shapes stay
// regular even next to an edge, in any of the four drag directions.
export function dragEndpoint(tool: PadTool, origin: DrawingPoint, point: DrawingPoint, shift: boolean): DrawingPoint {
  const dx = point.x - origin.x, dy = point.y - origin.y
  const maxX = dx < 0 ? origin.x : 1000 - origin.x
  const maxY = dy < 0 ? origin.y : 600 - origin.y
  if (shift && isLine(tool)) {
    if (Math.abs(dy) < Math.abs(dx) * Math.tan(Math.PI / 8)) return { x: point.x, y: origin.y }
    if (Math.abs(dx) < Math.abs(dy) * Math.tan(Math.PI / 8)) return { x: origin.x, y: point.y }
  } else if (tool !== 'circle' && tool !== 'square' && !(shift && (isShape(tool) || tool === 'axes'))) {
    return point
  }
  const side = Math.min(maxX, maxY, Math.max(Math.abs(dx), Math.abs(dy)))
  return { x: origin.x + (dx < 0 ? -side : side), y: origin.y + (dy < 0 ? -side : side) }
}

// A tap places a useful default size. Very flat drags on closed shapes
// get a minimum visible thickness instead of an unselectable zero area.
export function finishShape(stroke: DrawingStroke, tool: PadTool): DrawingStroke {
  const [a, b] = stroke.points
  if (!b || isFreehand(tool)) return stroke
  if (Math.hypot(a.x - b.x, a.y - b.y) < 3) {
    const [w, h] = tool === 'axes' ? [380, 260] : isLine(tool) ? [200, 0]
      : tool === 'circle' || tool === 'square' ? [130, 130] : [180, 110]
    const x = Math.min(1000 - w, Math.max(0, a.x - w / 2))
    const y = Math.min(600 - h, Math.max(0, a.y - h / 2))
    return { ...stroke, points: [{ x, y }, { x: x + w, y: y + h }] }
  }
  if (isLine(tool)) return stroke
  const min = tool === 'axes' ? 60 : 8
  function stretch(start: number, end: number, max: number) {
    if (Math.abs(start - end) >= min) return end
    const direction = start < min ? 1 : start > max - min ? -1 : end < start ? -1 : 1
    return start + direction * min
  }
  return { ...stroke, points: [a, { x: stretch(a.x, b.x, 1000), y: stretch(a.y, b.y, 600) }] }
}

export function fitLabel(stroke: DrawingStroke): DrawingStroke | null {
  const bounds = textBounds(stroke)
  if (isMeasuredLabel(stroke) && (!(bounds.width > 0) || !(bounds.height > 0))) return null
  let result = stroke
  if (bounds.width > 998 || bounds.height > 598) {
    const scale = Math.min(998 / bounds.width, 598 / bounds.height)
    const size = Math.max(10, Math.floor((stroke.fontSize ?? 24) * scale))
    result = { ...stroke, fontSize: size }
    const fitted = textBounds(result)
    if (fitted.width > 1000 || fitted.height > 600) return null
  }
  return moveStroke(result, 0, 0)
}
