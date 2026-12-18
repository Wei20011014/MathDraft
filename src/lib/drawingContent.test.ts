import assert from 'node:assert/strict'
import test from 'node:test'
import type { JSONContent } from '@tiptap/core'
import {
  blankDrawing, exportDrawing, isDrawingContent, isDrawingData, isMeasuredLabel,
  MAX_DRAWING_CONTENT, MAX_DRAWING_LATEX, textBounds, type DrawingStroke,
} from './drawing.ts'
import { handlesFor, moveStroke, pickStroke, resizeStroke } from './drawingGeometry.ts'
import { fitLabel } from './drawingTools.ts'
import { serializeDocument } from './latex.ts'
import { initialWorkspace, validateWorkspace } from './storage.ts'

const paragraph = (...content: JSONContent[]): JSONContent => ({ type: 'paragraph', content })
const doc = (...content: JSONContent[]): JSONContent => ({ type: 'doc', content })
const labelContent = doc(
  paragraph(
    { type: 'text', text: '取 ', marks: [{ type: 'bold' }] },
    { type: 'mathInline', attrs: { latex: 'x\\in\\mathbb{R}' } },
    { type: 'text', text: '，则', marks: [{ type: 'italic' }, { type: 'strike' }] },
    { type: 'hardBreak' },
    { type: 'text', text: '由定义得到' },
  ),
  { type: 'mathBlock', attrs: { kind: 'align', latex: 'f(x)&=x^2\\nonumber\\\\ &=x\\cdot x' } },
  { type: 'paragraph' },
)
const label: DrawingStroke = {
  tool: 'text', width: 1, color: '#286653', points: [{ x: 16, y: 30 }],
  fontSize: 24, mathSize: { width: 12, height: 5 }, content: labelContent, text: serializeDocument(labelContent),
}

test('drawing labels accept mixed content, block-only math and legacy text and formulas', () => {
  assert.ok(isDrawingContent(labelContent))
  assert.ok(isDrawingContent(doc({ type: 'mathBlock', attrs: { kind: 'display', latex: 'x^2' } })))
  assert.ok(isDrawingContent(doc(paragraph({ type: 'text', text: '字'.repeat(MAX_DRAWING_CONTENT) }))))
  const plain = { ...label, text: '旧标注', content: undefined, mathSize: undefined }
  const formula: DrawingStroke = { ...label, tool: 'math', content: undefined, text: 'x^2' }
  assert.equal(isMeasuredLabel(plain), false)
  assert.ok(isMeasuredLabel(label))
  assert.ok(isMeasuredLabel(formula))
  assert.ok(isDrawingData({ ...blankDrawing(), strokes: [plain, formula, label] }))
})

test('invalid and nested label payloads cannot reach the editor from a drawing backup', () => {
  const text = { type: 'text', text: '正文' }
  const inline = { type: 'mathInline', attrs: { latex: 'x' } }
  for (const invalid of [
    null, [], {}, doc(), doc(paragraph()), doc(paragraph({ type: 'hardBreak' })),
    doc(paragraph({ type: 'text', text: '  ' })), doc(text), doc(inline),
    doc({ type: 'heading', content: [text] }), doc({ type: 'drawingImage' }),
    doc(paragraph({ type: 'drawingImage' })), doc(paragraph({ type: 'mathBlock', attrs: { kind: 'align', latex: 'x' } })),
    doc(paragraph({ ...text, content: [inline] })), doc(paragraph({ ...text, text: 'x\0' })),
    doc(paragraph({ ...text, marks: [{ type: 'link' }] })), doc(paragraph({ ...text, marks: [{ type: 'bold' }, { type: 'bold' }] })),
    doc(paragraph({ ...inline, attrs: { latex: [] } })), doc(paragraph({ ...inline, attrs: { latex: '' } })),
    doc(paragraph({ ...inline, attrs: { latex: 'x'.repeat(MAX_DRAWING_LATEX + 1) } })),
    doc({ type: 'mathBlock', attrs: { kind: 'inline', latex: 'x' } }),
    doc(paragraph({ type: 'text', text: 'x'.repeat(MAX_DRAWING_CONTENT) }, inline)),
    doc(paragraph(text, ...Array(1100).fill({ type: 'hardBreak' }))),
  ]) {
    assert.equal(isDrawingContent(invalid), false)
    assert.equal(isDrawingData({ ...blankDrawing(), strokes: [{ ...label, content: invalid }] }), false)
  }
  for (const patch of [
    { mathSize: undefined }, { mathSize: { width: 1, height: -1 } }, { points: [{ x: 999, y: 590 }] },
    { tool: 'math' }, { tool: 'pen' }, { text: undefined }, { text: '\t' }, { text: 'x'.repeat(MAX_DRAWING_CONTENT + 1) },
  ]) assert.equal(isDrawingData({ ...blankDrawing(), strokes: [{ ...label, ...patch }] }), false)
})

test('the entire mixed text box moves, fits and scales with a single handle', () => {
  assert.deepEqual(textBounds(label), { x: 16, y: 30, width: 288, height: 120 })
  assert.equal(pickStroke([label], { x: 303, y: 148 }, 0), 0)
  assert.equal(pickStroke([label], { x: 306, y: 148 }, 0), -1)
  assert.deepEqual(handlesFor(label), [{ id: 'se', cursor: 'nwse-resize', x: 304, y: 150 }])
  const large = resizeStroke(label, 'se', { x: 592, y: 270 }, false)
  assert.equal(large.fontSize, 48)
  const moved = moveStroke(large, 1000, 1000)
  assert.deepEqual(textBounds(moved), { x: 424, y: 360, width: 576, height: 240 })
  assert.deepEqual(moved.content, labelContent)
  assert.ok(isDrawingData({ ...blankDrawing(), strokes: [moved] }))
  assert.equal(fitLabel({ ...label, mathSize: undefined }), null)
  assert.equal(fitLabel({ ...label, mathSize: { width: 2, height: 61 } }), null)
  assert.ok(fitLabel({ ...label, fontSize: 96 })!.fontSize! < 96)
})

test('PNG rendering uses a single measured label raster and JSON keeps the editable document', () => {
  const rendered: unknown[][] = []
  const context = {
    setTransform() {}, fillRect() {}, clearRect() {},
    drawImage(...args: unknown[]) { rendered.push(args) },
    getImageData: () => ({ data: [0, 0, 0, 255] }),
  }
  const canvas = () => ({
    width: 1000, height: 600, getContext: () => context,
    toDataURL: () => 'data:image/png;base64,iVBORw0KGgo=',
  }) as unknown as HTMLCanvasElement
  const old = Object.getOwnPropertyDescriptor(globalThis, 'document')
  Object.defineProperty(globalThis, 'document', { value: { createElement: canvas }, configurable: true })
  try {
    const drawing = { ...blankDrawing(), background: 'plain' as const, strokes: [label] }
    assert.throws(() => exportDrawing(drawing), /still rendering/)
    const raster = canvas()
    const asset = exportDrawing(drawing, '图中文字与公式', stroke => {
      assert.equal(stroke.content, labelContent)
      return raster
    })
    assert.deepEqual(rendered[0], [raster, 16, 30, 288, 120])
    const workspace = initialWorkspace()
    workspace.drafts[0].content.content!.push({ type: 'drawingImage', attrs: asset })
    const restored = JSON.parse(JSON.stringify(workspace))
    assert.ok(validateWorkspace(restored))
    const saved = restored.drafts[0].content.content!.at(-1)!.attrs!.drawing.strokes[0]
    assert.deepEqual(saved, label)
    assert.ok(saved.content?.content)
    const inline = saved.content.content[0].content?.[1]
    assert.ok(inline?.attrs)
    inline.attrs.latex = 'y'
    saved.text = serializeDocument(saved.content)
    assert.ok(validateWorkspace(restored))
    assert.notEqual(saved.text, label.text)
    saved.content.content.push({ type: 'drawingImage' })
    assert.equal(validateWorkspace(restored), false)
  } finally {
    if (old) Object.defineProperty(globalThis, 'document', old)
    else Reflect.deleteProperty(globalThis, 'document')
  }
})
