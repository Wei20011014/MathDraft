import assert from 'node:assert/strict'
import test from 'node:test'
import { blankDrawing, isDrawingData, linePath, textBounds, type DrawingStroke, type DrawingTool } from './drawing.ts'
import { boundsOf, handlesFor, moveStroke, pickStroke, resizeStroke } from './drawingGeometry.ts'

const p = (x: number, y: number) => ({ x, y })
const stroke = (tool: DrawingTool, points = [p(100, 100), p(300, 200)]): DrawingStroke =>
  ({ tool, color: '#286653', width: 3, points })

test('all closed shapes use geometric edges and interiors, independent of drag direction', () => {
  for (const tool of ['ellipse', 'rect', 'triangle', 'diamond'] as const) {
    const shape = stroke(tool, [p(300, 200), p(100, 100)])
    assert.deepEqual(boundsOf(shape), { x: 100, y: 100, width: 200, height: 100 })
    assert.equal(pickStroke([shape], p(200, 150), 2), 0)
    assert.equal(pickStroke([shape], p(200, 98), 2), 0)
    assert.equal(pickStroke([shape], p(104, 104), 1), tool === 'rect' ? 0 : -1)
    assert.equal(pickStroke([shape], p(300, 200), 2), tool === 'rect' || tool === 'triangle' ? 0 : -1)
  }
  const flat = stroke('ellipse', [p(20, 100), p(980, 120)])
  assert.equal(pickStroke([flat], p(500, 99), 0), 0)
  assert.equal(pickStroke([flat], p(500, 97), 0), -1)
})

test('objects can be selected inside other objects, erasers are not selectable', () => {
  const line = stroke('line')
  const ellipse = stroke('ellipse')
  const box = stroke('rect', [p(50, 50), p(350, 250)])
  const eraser = stroke('eraser')
  assert.equal(pickStroke([box, ellipse], p(200, 150), 0), 1)
  assert.equal(pickStroke([line, ellipse, box, eraser], p(200, 150), 0), 0)
  assert.equal(pickStroke([line, { ...ellipse, fill: '#bde3ce' }, box], p(200, 150), 0), 1)
  assert.equal(pickStroke([line, ellipse, { ...box, fill: '#ffffff' }], p(200, 150), 0), 2)
  assert.equal(pickStroke([line, ellipse, box, eraser], p(200, 101), 0), 1)
  assert.equal(pickStroke([line, line, eraser], p(200, 150), 0), 1)
  assert.equal(pickStroke([eraser], p(200, 150), 10), -1)
  assert.deepEqual(handlesFor(eraser), [])
})

test('coordinate axes only respond to visible elements and move as a single object', () => {
  const axes = stroke('axes')
  assert.equal(pickStroke([axes], p(200, 180), 2), 0)
  assert.equal(pickStroke([axes], p(130, 150), 2), 0)
  assert.equal(pickStroke([axes], p(130, 125), 2), -1)
  assert.equal(pickStroke([axes], p(176, 154), 0), 0)
  assert.equal(pickStroke([axes], p(290, 165), 0), 0)
  assert.equal(pickStroke([axes], p(216, 108), 0), 0)
  assert.deepEqual(moveStroke(axes, -900, 900).points, [p(0, 500), p(200, 600)])
  assert.equal(handlesFor(axes).length, 8)
})

test('path endpoint handles preserve direction, and wave crests can be picked and moved to edges', () => {
  for (const tool of ['line', 'arrow', 'wave', 'zigzag', 'dashed'] as const) {
    const line = stroke(tool, [p(320, 100), p(100, 100)])
    assert.deepEqual(handlesFor(line).map(h => [h.id, h.x, h.y]), [['start', 320, 100], ['end', 100, 100]])
    assert.deepEqual(resizeStroke(line, 'start', p(-9, 50), false).points, [p(0, 50), p(100, 100)])
    assert.deepEqual(resizeStroke(line, 'end', p(1050, 750), true).points, [p(320, 100), p(1000, 600)])
    if (tool === 'wave' || tool === 'zigzag') {
      const crest = linePath(line).reduce((a, b) => a.y > b.y ? a : b)
      assert.equal(pickStroke([line], crest, 0), 0)
      assert.equal(pickStroke([line], p(crest.x, 100), 0), -1)
      assert.ok(Math.abs(boundsOf(moveStroke(line, 0, -900)).y) < 1e-8)
    }
    assert.deepEqual(line.points, [p(320, 100), p(100, 100)])
  }
})

test('resizing is absolute, supports side handles and aspect lock, and never mutates the source', () => {
  const rect = { ...stroke('rect', [p(300, 200), p(100, 100)]), fill: '#f1f5f0' }
  const copy = structuredClone(rect)
  assert.equal(handlesFor(rect).length, 8)
  assert.deepEqual(resizeStroke(rect, 'nw', p(10, 70), false).points, [p(300, 200), p(10, 70)])
  assert.deepEqual(resizeStroke(rect, 's', p(99, 290), false).points, [p(300, 290), p(100, 100)])
  const locked = resizeStroke(rect, 'e', p(700, 160), true)
  assert.deepEqual(locked.points, [p(700, 300), p(100, 0)])
  assert.equal(locked.fill, rect.fill)
  assert.deepEqual(resizeStroke(rect, 'se', p(1900, 1300), true).points, [p(1000, 550), p(100, 100)])
  for (const handle of handlesFor(rect)) {
    for (const lock of [true, false]) {
      assert.deepEqual(resizeStroke(rect, handle.id, handle, lock), rect)
      const resized = resizeStroke(rect, handle.id, p(-2000, 990), lock)
      assert.ok(isDrawingData({ ...blankDrawing(), strokes: [resized] }))
      const { width, height } = boundsOf(resized)
      assert.ok(width > 0 && height > 0)
      if (lock) assert.ok(Math.abs(width / height - 2) < 1e-8)
    }
  }
  assert.deepEqual(rect, copy)
})

test('single dots, perfectly vertical ink and smoothed freehand curves remain selectable and finite', () => {
  const curve = stroke('pen', [p(0, 0), p(200, 0), p(200, 200)])
  assert.equal(pickStroke([curve], p(150, 25), 0), 0)
  assert.equal(pickStroke([curve], p(200, 0), 0), -1)
  assert.deepEqual(resizeStroke(curve, 'se', p(400, 300), false).points, [p(0, 0), p(400, 0), p(400, 300)])
  for (const points of [[p(100, 50)], [p(100, 50), p(100, 200)]]) {
    const pen = stroke('pen', points)
    assert.equal(pickStroke([pen], p(101, 50), 0), 0)
    for (const handle of handlesFor(pen)) {
      assert.ok(isDrawingData({ ...blankDrawing(), strokes: [resizeStroke(pen, handle.id, p(540, 200), true)] }))
    }
  }
})

test('labels use measured bounds for selection, motion and font scaling', () => {
  const label = { ...stroke('text', [p(100, 50)]), text: '坐标 θ', fontSize: 20 }
  const { x, y, width, height } = textBounds(label)
  assert.deepEqual(handlesFor(label), [{ id: 'se', cursor: 'nwse-resize', x: x + width, y: y + height }])
  assert.equal(pickStroke([label], p(x + width - 1, y + height - 1), 0), 0)
  assert.equal(pickStroke([label], p(x + width + 5, y + height), 0), -1)
  assert.equal(resizeStroke(label, 'se', p(x + 2 * width, y + 2 * height), false).fontSize, 40)
  assert.equal(resizeStroke(label, 'se', p(-100, 0), false).fontSize, 10)
  assert.equal(resizeStroke(label, 'se', p(2500, 1500), false).fontSize, 96)
  const moved = moveStroke(label, 1000, 600)
  assert.deepEqual(moved.points, [p(1000 - width, 600 - height)])
  assert.equal(resizeStroke(moved, 'se', p(1100, 700), false).fontSize, 20)
  assert.equal(moved.text, label.text)
})
