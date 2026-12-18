import assert from 'node:assert/strict'
import test from 'node:test'
import { blankDrawing, isDrawingData, textBounds, type DrawingStroke } from './drawing.ts'
import { dragEndpoint, finishShape, fitLabel, makeStroke } from './drawingTools.ts'
import { moveStroke, resizeStroke } from './drawingGeometry.ts'
import { initialWorkspace, validateWorkspace } from './storage.ts'

const paint = { color: '#286653', fill: '#bde3ce', width: 3, fontSize: 28 }
const at = (x: number, y: number) => ({ x, y })

test('circles and squares stay regular in every drag direction, including paper edges', () => {
  for (const tool of ['circle', 'square'] as const) {
    for (const start of [at(985, 70), at(8, 592), at(600, 440)]) {
      for (const end of [at(0, 0), at(1000, 0), at(0, 600), at(1000, 600)]) {
        const stroke = makeStroke(tool, start, paint)
        stroke.points[1] = dragEndpoint(tool, start, end, false)
        const made = finishShape(stroke, tool)
        const [a, b] = made.points
        assert.equal(Math.abs(b.x - a.x), Math.abs(b.y - a.y))
        assert.ok(isDrawingData({ ...blankDrawing(), strokes: [made] }))
        assert.equal(made.fill, paint.fill)
      }
    }
  }
})

test('drag snapping is optional and a tap creates a visible shape even at a corner', () => {
  const a = at(100, 100), b = at(310, 120)
  assert.deepEqual(dragEndpoint('rect', a, b, false), b)
  assert.deepEqual(dragEndpoint('ellipse', a, b, true), at(310, 310))
  assert.deepEqual(dragEndpoint('wave', a, b, true), at(310, 100))
  assert.deepEqual(dragEndpoint('dashed', a, at(130, 200), true), at(100, 200))
  assert.deepEqual(dragEndpoint('arrow', a, at(200, 190), true), at(200, 200))
  for (const tool of ['line', 'dashed', 'wave', 'arrow', 'zigzag', 'axes', 'rect', 'ellipse', 'triangle', 'diamond'] as const) {
    const made = finishShape(makeStroke(tool, at(1000, 600), paint), tool)
    assert.notDeepEqual(...(made.points as [typeof a, typeof b]))
    assert.ok(isDrawingData({ ...blankDrawing(), strokes: [made] }))
  }
})

test('labels stay on paper, fit when possible and do not silently truncate long text', () => {
  const label: DrawingStroke = { tool: 'text', fontSize: 32, text: '坐标原点 O', width: 1, color: paint.color, points: [at(990, 590)] }
  const b = textBounds(fitLabel(label)!)
  assert.ok(b.x + b.width <= 1000 && b.y + b.height <= 600)
  const long = { ...label, text: '示意图'.repeat(18) }
  assert.ok(fitLabel(long)!.fontSize! < 32)
  assert.equal(fitLabel({ ...label, text: '图'.repeat(120) }), null)
})

test('a saved notebook can reopen and deform individual objects without changing the saved copy', () => {
  const notebook = initialWorkspace()
  const original = finishShape(makeStroke('circle', at(300, 240), paint), 'circle')
  const drawing = { ...blankDrawing(), strokes: [
    original, finishShape(makeStroke('wave', at(500, 300), paint), 'wave'),
    { tool: 'text', color: paint.color, width: 1, points: [at(120, 50)], text: '相点 P', fontSize: 24 },
  ] }
  notebook.drafts[0].content.content!.push({ type: 'drawingImage', attrs: {
    id: 'phase', width: 1000, height: 600, caption: '相空间', dataUrl: 'data:image/png;base64,iVBORw0KGgo=', drawing,
  } })
  const restored = JSON.parse(JSON.stringify(notebook))
  assert.ok(validateWorkspace(restored))
  const strokes = restored.drafts[0].content.content!.at(-1)!.attrs!.drawing.strokes
  strokes[0] = resizeStroke(strokes[0], 'e', at(595, 240), false)
  strokes[1] = moveStroke(strokes[1], 120, 35)
  strokes[2].text = '相点 Q'
  assert.equal(strokes[0].fill, paint.fill)
  assert.notDeepEqual(strokes[0].points, original.points)
  assert.equal(drawing.strokes[2].text, '相点 P')
  assert.ok(validateWorkspace(restored))
})
