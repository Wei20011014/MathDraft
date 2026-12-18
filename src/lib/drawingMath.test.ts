import assert from 'node:assert/strict'
import test from 'node:test'
import {
  blankDrawing, defaultDrawingCaption, exportDrawing, isDrawingData, isDrawingLatex, MAX_DRAWING_LATEX, renderDrawing,
  textBounds, type DrawingStroke,
} from './drawing.ts'
import { boundsOf, handlesFor, moveStroke, pickStroke, resizeStroke } from './drawingGeometry.ts'
import { fitLabel } from './drawingTools.ts'
import { initialWorkspace, validateWorkspace } from './storage.ts'
import { getLanguage, setLanguage } from './i18n.ts'

const formula: DrawingStroke = {
  tool: 'math', text: '\\sigma_x=\\begin{pmatrix}0&1\\\\\n1&0\\end{pmatrix}',
  color: '#286653', width: 1, points: [{ x: 100, y: 30 }],
  fontSize: 24, mathSize: { width: 5.25, height: 2.5 },
}

test('drawing math accepts multi-line LaTeX while rejecting empty or malformed label data', () => {
  const drawing = { ...blankDrawing(), strokes: [formula] }
  assert.ok(isDrawingData(drawing))
  assert.ok(isDrawingLatex('x'.repeat(MAX_DRAWING_LATEX)))
  for (const text of ['', ' \t\r\n', 'a\0b', 'a\x1bb', 'a\x85b', 'x'.repeat(MAX_DRAWING_LATEX + 1), 0]) {
    assert.equal(isDrawingData({ ...drawing, strokes: [{ ...formula, text }] }), false)
  }
  for (const patch of [
    { mathSize: undefined }, { mathSize: { width: 0, height: 1 } }, { mathSize: { width: 1, height: -2 } },
    { mathSize: { width: NaN, height: 1 } }, { mathSize: { width: 1, height: Infinity } },
    { fontSize: 9 }, { points: [{ x: 970, y: 100 }] }, { points: [{ x: 10, y: 560 }] },
    { points: [null] }, { points: [...formula.points, ...formula.points] },
    { fill: '#abcdef' }, { tool: 'text', text: 'x' }, { tool: 'pen', text: undefined, fontSize: undefined },
  ]) assert.equal(isDrawingData({ ...drawing, strokes: [{ ...formula, ...patch }] }), false)
})

test('formula bounds, picking, dragging and proportional resizing use measured em units', () => {
  assert.deepEqual(boundsOf(formula), { x: 100, y: 30, width: 126, height: 60 })
  assert.deepEqual(handlesFor(formula), [{ id: 'se', cursor: 'nwse-resize', x: 226, y: 90 }])
  assert.equal(pickStroke([formula], { x: 225, y: 89 }, 0), 0)
  assert.equal(pickStroke([formula], { x: 227, y: 89 }, 0), -1)
  const resized = resizeStroke(formula, 'se', { x: 352, y: 150 }, false)
  assert.equal(resized.fontSize, 48)
  const moved = moveStroke(resized, 1000, 1000)
  assert.deepEqual(boundsOf(moved), { x: 748, y: 480, width: 252, height: 120 })
  assert.equal(resizeStroke(moved, 'se', { x: 1500, y: 900 }, true).fontSize, 48)
  assert.equal(moved.text, formula.text)
  assert.equal(formula.fontSize, 24)
})

test('wide and tall formulas fit on the paper without truncation', () => {
  for (const mathSize of [{ width: 54, height: 1 }, { width: 8, height: 32 }]) {
    const fitted = fitLabel({ ...formula, points: [{ x: 999, y: 599 }], mathSize })
    assert.ok(fitted && fitted.fontSize! < 24)
    const { x, y, width, height } = textBounds(fitted)
    assert.ok(x >= 0 && y >= 0 && x + width <= 1000 && y + height <= 600)
    assert.ok(isDrawingData({ ...blankDrawing(), strokes: [fitted] }))
  }
  assert.equal(fitLabel({ ...formula, mathSize: undefined }), null)
  assert.equal(fitLabel({ ...formula, mathSize: { width: 101, height: 1 } }), null)
  assert.equal(fitLabel({ ...formula, mathSize: { width: 1, height: 61 } }), null)
})

test('preview tolerates a pending formula, export requires every raster and retains editable source', () => {
  const images: unknown[][] = []
  const ctx = {
    setTransform() {}, fillRect() {}, clearRect() {},
    drawImage(...args: unknown[]) { images.push(args) },
    getImageData: () => ({ data: [1, 2, 3, 255] }),
  }
  const canvas = () => ({
    width: 1000, height: 600, getContext: () => ctx,
    toDataURL: () => 'data:image/png;base64,iVBORw0KGgo=',
  }) as unknown as HTMLCanvasElement
  const drawing = { ...blankDrawing(), background: 'plain' as const, strokes: [formula] }
  const inkCanvas = canvas()
  renderDrawing(canvas(), drawing, { inkCanvas, mathImage: () => undefined })
  assert.deepEqual(images, [[inkCanvas, 0, 0]])
  images.length = 0
  const raster = canvas()
  const old = Object.getOwnPropertyDescriptor(globalThis, 'document')
  Object.defineProperty(globalThis, 'document', { value: { createElement: canvas }, configurable: true })
  try {
    assert.throws(() => exportDrawing(drawing), /formulas/)
    assert.throws(() => exportDrawing(drawing, '', () => undefined), /formulas/)
    const asset = exportDrawing(drawing, 'Pauli 矩阵', stroke => {
      assert.equal(stroke, formula)
      return raster
    })
    assert.deepEqual(images[0], [raster, 100, 30, 126, 60])
    const language = getLanguage()
    try {
      for (const [locale, caption, message] of [
        ['zh', '手绘草图', /公式/], ['de', 'Skizze', /Formeln/], ['en', 'Sketch', /formulas/],
      ] as const) {
        setLanguage(locale, false)
        assert.equal(defaultDrawingCaption(), caption)
        assert.throws(() => exportDrawing(drawing), message)
        assert.equal(asset.caption, 'Pauli 矩阵')
      }
    } finally { setLanguage(language, false) }
    const notebook = initialWorkspace()
    notebook.drafts[0].content.content!.push({ type: 'drawingImage', attrs: asset })
    const restored = JSON.parse(JSON.stringify(notebook))
    assert.ok(validateWorkspace(restored))
    const saved = restored.drafts[0].content.content!.at(-1)!.attrs!.drawing.strokes[0]
    assert.deepEqual(saved, formula)
    saved.text = '\\alpha'
    assert.equal(validateWorkspace(restored), true)
    assert.notEqual(saved.text, formula.text)
  } finally {
    if (old) Object.defineProperty(globalThis, 'document', old)
    else Reflect.deleteProperty(globalThis, 'document')
  }
})
