import { arrowHead, axisMetrics, isDrawingLabel, linePath, textBounds, type DrawingPoint, type DrawingStroke } from './drawing.ts'

type Box = { x: number; y: number; width: number; height: number }
type Handle = DrawingPoint & { id: string; cursor: string }
const lines = new Set(['line', 'arrow', 'wave', 'zigzag', 'dashed'])
const paper = { width: 1000, height: 600 }
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(n, max))

/** Include the visible crests and arrowhead when keeping an object on the sheet. */
export function boundsOf(stroke: DrawingStroke): Box {
  if (isDrawingLabel(stroke.tool)) return textBounds(stroke)
  let points = stroke.points
  if (stroke.tool === 'wave' || stroke.tool === 'zigzag') points = linePath(stroke)
  if (stroke.tool === 'arrow') points = [...points, ...arrowHead(points[0], points[1], stroke.width)]
  let x = Infinity, y = Infinity, right = -Infinity, bottom = -Infinity
  for (const point of points) {
    x = Math.min(x, point.x)
    y = Math.min(y, point.y)
    right = Math.max(right, point.x)
    bottom = Math.max(bottom, point.y)
  }
  return { x, y, width: right - x, height: bottom - y }
}

// Fractional handle positions also identify the opposite, stationary pivot.
const boxHandles = [
  ['nw', 0, 0, 'nwse-resize'], ['ne', 1, 0, 'nesw-resize'],
  ['se', 1, 1, 'nwse-resize'], ['sw', 0, 1, 'nesw-resize'],
  ['n', .5, 0, 'ns-resize'], ['s', .5, 1, 'ns-resize'],
  ['e', 1, .5, 'ew-resize'], ['w', 0, .5, 'ew-resize'],
] as const

export function handlesFor(stroke: DrawingStroke): Handle[] {
  if (stroke.tool === 'eraser') return []
  if (lines.has(stroke.tool)) return stroke.points.map((p, i) =>
    ({ ...p, id: i === 0 ? 'start' : 'end', cursor: 'crosshair' }))
  const { x, y, width, height } = boundsOf(stroke)
  if (isDrawingLabel(stroke.tool)) return [{ id: 'se', cursor: 'nwse-resize', x: x + width, y: y + height }]
  return boxHandles.map(([id, fx, fy, cursor]) => ({ id, cursor, x: x + fx * width, y: y + fy * height }))
}

function nearSegment(p: DrawingPoint, a: DrawingPoint, b: DrawingPoint, radius: number) {
  const dx = b.x - a.x, dy = b.y - a.y
  const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1)
  return (p.x - a.x - t * dx) ** 2 + (p.y - a.y - t * dy) ** 2 <= radius ** 2
}

function nearPen(p: DrawingPoint, points: DrawingPoint[], radius: number) {
  // Match the rounded path drawn by the pen, including sparsely sampled turns.
  let a = points[0]
  for (let i = 1; i < points.length - 1; i++) {
    const b = points[i], next = points[i + 1]
    const c = { x: (b.x + next.x) / 2, y: (b.y + next.y) / 2 }
    const bend = Math.hypot(a.x - 2 * b.x + c.x, a.y - 2 * b.y + c.y)
    const steps = Math.max(1, Math.ceil(Math.sqrt(bend / (2 * radius))))
    let prev = a
    for (let j = 1; j <= steps; j++) {
      const t = j / steps, u = 1 - t
      const cur = { x: u * u * a.x + 2 * u * t * b.x + t * t * c.x,
        y: u * u * a.y + 2 * u * t * b.y + t * t * c.y }
      if (nearSegment(p, prev, cur, radius)) return true
      prev = cur
    }
    a = c
  }
  return nearSegment(p, a, points[points.length - 1], radius)
}

function nearArrow(p: DrawingPoint, start: DrawingPoint, end: DrawingPoint, width: number, radius: number) {
  if (nearSegment(p, start, end, radius)) return true
  const [left, right] = arrowHead(start, end, width)
  return nearSegment(p, end, left, radius) || nearSegment(p, end, right, radius) || nearSegment(p, left, right, radius)
}

function ellipseDistance(dx: number, dy: number, rx: number, ry: number) {
  // In the first quadrant the derivative of squared distance divided by
  // sin(t) cos(t) increases monotonically. Bisection works for very flat ovals.
  let lo = 0, hi = Math.PI / 2
  for (let i = 0; i < 16; i++) {
    const mid = (lo + hi) / 2
    if (ry * ry - rx * rx + rx * dx / Math.cos(mid) - ry * dy / Math.sin(mid) < 0) lo = mid
    else hi = mid
  }
  return Math.hypot(rx * Math.cos(lo) - dx, ry * Math.sin(lo) - dy)
}

/** Only a transparent interior should let the pointer reach a line behind it. */
export function pickStroke(strokes: DrawingStroke[], point: DrawingPoint, tolerance: number): number {
  let interior = -1
  for (let i = strokes.length - 1; i >= 0; i--) {
    const stroke = strokes[i], { tool, width, points } = stroke
    if (tool === 'eraser') continue
    const r = Math.max(0, tolerance) + width / 2
    if (tool === 'pen') {
      if (nearPen(point, points, r)) return i
      continue
    }
    if (tool === 'arrow') {
      if (nearArrow(point, points[0], points[1], width, r)) return i
      continue
    }
    if (lines.has(tool)) {
      const path = linePath(stroke)
      if (path.some((p, j) => j > 0 && nearSegment(point, path[j - 1], p, r))) return i
      continue
    }
    const box = boundsOf(stroke)
    const rx = box.width / 2, ry = box.height / 2, cx = box.x + rx, cy = box.y + ry
    const dx = Math.abs(point.x - cx), dy = Math.abs(point.y - cy)
    if (dx > rx + r || dy > ry + r) continue
    if (isDrawingLabel(tool)) return i
    if (tool === 'axes') {
      if (nearArrow(point, { x: box.x, y: cy }, { x: cx + rx, y: cy }, width, r)
        || nearArrow(point, { x: cx, y: cy + ry }, { x: cx, y: box.y }, width, r)) return i
      const { spacing, margin, tick, size, showLabels } = axisMetrics(box.width, box.height, width)
      const nearTick = (along: number, across: number, extent: number) => {
        const distance = Math.round(along / spacing) * spacing
        return distance > 0 && distance <= extent - margin && Math.abs(along - distance) <= r && across <= tick + r
      }
      if (nearTick(dx, dy, rx) || nearTick(dy, dx, ry)) return i
      if (showLabels && (
        (point.x >= cx + rx - size - r && point.y >= cy + margin / 2 - r && point.y <= cy + margin / 2 + size + r)
        || (point.y <= box.y + size + r && point.x >= cx + margin / 2 - r && point.x <= cx + margin / 2 + size + r)
      )) return i
      continue
    }
    if (rx === 0 || ry === 0) {
      if (nearSegment(point, points[0], points[1], r)) return i
      continue
    }
    let inside: boolean
    if (tool === 'ellipse') {
      if (ellipseDistance(dx, dy, rx, ry) <= r) return i
      inside = (dx / rx) ** 2 + (dy / ry) ** 2 <= 1
    } else if (tool === 'triangle') {
      // Fold left/right about the apex so a single test covers both sides.
      const y = point.y - box.y
      if (nearSegment({ x: dx, y }, { x: 0, y: 0 }, { x: rx, y: box.height }, r)
        || (dx <= rx && Math.abs(y - box.height) <= r)) return i
      inside = dx / rx <= y / box.height && y <= box.height
    } else if (tool === 'diamond') {
      if (nearSegment({ x: dx, y: dy }, { x: rx, y: 0 }, { x: 0, y: ry }, r)) return i
      inside = dx / rx + dy / ry <= 1
    } else {
      if (dx >= rx - r || dy >= ry - r) return i
      inside = true
    }
    if (inside && stroke.fill) return i
    if (inside && interior === -1) interior = i
  }
  return interior
}

export function moveStroke(stroke: DrawingStroke, dx: number, dy: number): DrawingStroke {
  const box = boundsOf(stroke)
  const shiftX = clamp(dx, -box.x, paper.width - box.x - box.width)
  const shiftY = clamp(dy, -box.y, paper.height - box.y - box.height)
  return { ...stroke, points: stroke.points.map(p => ({
    x: clamp(p.x + shiftX, 0, paper.width), y: clamp(p.y + shiftY, 0, paper.height),
  })) }
}

/** Deltas always refer to the unmodified stroke at the beginning of the drag. */
export function resizeStroke(stroke: DrawingStroke, handleId: string, point: DrawingPoint, lockAspect: boolean): DrawingStroke {
  if (stroke.tool === 'eraser') return stroke
  if (lines.has(stroke.tool)) {
    if (handleId !== 'start' && handleId !== 'end') return stroke
    const points = stroke.points.slice()
    points[handleId === 'start' ? 0 : 1] = {
      x: clamp(point.x, 0, paper.width), y: clamp(point.y, 0, paper.height),
    }
    return { ...stroke, points }
  }
  const handle = boxHandles.find(([id]) => id === handleId)
  if (!handle || (isDrawingLabel(stroke.tool) && handleId !== 'se')) return stroke
  const [, fx, fy] = handle
  const { x, y, width, height } = boundsOf(stroke)
  const px = x + (1 - fx) * width, py = y + (1 - fy) * height
  const vx = (2 * fx - 1) * width, vy = (2 * fy - 1) * height
  const dx = point.x - px, dy = point.y - py
  const ratio = (dx * vx + dy * vy) / (vx * vx + vy * vy || 1)
  if (isDrawingLabel(stroke.tool)) {
    // Fit a label next to the paper edge without measuring every smaller font.
    let low = 10, high = clamp(Math.round((stroke.fontSize ?? 24) * ratio), 10, 96)
    while (low < high) {
      const candidate = Math.ceil((low + high) / 2)
      const b = textBounds({ ...stroke, fontSize: candidate })
      if (b.x + b.width <= paper.width && b.y + b.height <= paper.height) low = candidate
      else high = candidate - 1
    }
    return { ...stroke, fontSize: low }
  }
  const limit = (pivot: number, low: number, high: number, max: number) =>
    Math.min(pivot > low ? pivot / (pivot - low) : Infinity, high > pivot ? (max - pivot) / (high - pivot) : Infinity)
  const maxX = limit(px, x, x + width, paper.width), maxY = limit(py, y, y + height, paper.height)
  const minX = width ? Math.min(1, 1 / width) : 0, minY = height ? Math.min(1, 1 / height) : 0
  const uniform = clamp(ratio, Math.max(minX, minY), Math.min(maxX, maxY))
  const sx = lockAspect ? uniform : vx ? clamp(dx / vx, minX, maxX) : 1
  const sy = lockAspect ? uniform : vy ? clamp(dy / vy, minY, maxY) : 1
  return { ...stroke, points: stroke.points.map(p => ({
    x: clamp(px + (p.x - px) * sx, 0, paper.width), y: clamp(py + (p.y - py) * sy, 0, paper.height),
  })) }
}
