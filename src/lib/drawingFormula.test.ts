import assert from 'node:assert/strict'
import test from 'node:test'
import { drawingFormula, labelDocument } from './drawingFormula.ts'
import { isDrawingContent, type DrawingStroke } from './drawing.ts'
import { parseLatexDocument, serializeDocument } from './latex.ts'

const label: DrawingStroke = {
  tool: 'text', color: '#286653', width: 1, points: [{ x: 25, y: 80 }], fontSize: 24,
}

test('opening a legacy text label treats dollar signs as ordinary text', () => {
  const text = '标价 $10 和 $20，原文 $x$'
  const doc = labelDocument({ ...label, text })
  assert.ok(isDrawingContent(doc))
  assert.deepEqual(doc.content?.[0].content, [{ type: 'text', text }])
})

test('opening an old formula allows typing before and after the original derivation', () => {
  const text = 'x&=a+b\\\\&=c'
  const old = { ...label, tool: 'math' as const, text }
  const doc = labelDocument(old)
  assert.ok(isDrawingContent(doc))
  assert.deepEqual(doc.content?.map(b => b.type), ['paragraph', 'mathBlock', 'paragraph'])
  assert.equal(doc.content?.[1].attrs?.kind, 'align')
  assert.equal(drawingFormula(doc.content![1].attrs!.latex), drawingFormula(text))
  assert.equal(old.text, text)
})

test('mixed labels reopen from their document preserving text, formulas and marks', () => {
  const content = parseLatexDocument('如果取 $f(x)=x^3$，则\n\\begin{align}f\'(x)&=3x^2\\\\f\'(1)&=3\\end{align}')
  content.content![0].content![0].marks = [{ type: 'bold' }]
  assert.ok(isDrawingContent(content))
  const saved = { ...label, text: serializeDocument(content), content }
  assert.deepEqual(labelDocument(JSON.parse(JSON.stringify(saved))), content)
})

test('drawing annotations accept pasted inline and display math without printing delimiters', () => {
  for (const raw of ['$x^2$', '$$x^2$$', '\\(x^2\\)', '\\[x^2\\]', ' x^2 ']) {
    assert.equal(drawingFormula(raw), 'x^2')
  }
  assert.equal(drawingFormula('$$  $$'), '')
})

test('pasted derivations stay aligned without adding equation numbers inside the drawing', () => {
  const rendered = drawingFormula('\\begin{align}a&=b\\nonumber\\\\ &=c\\end{align}')
  assert.match(rendered, /^\\begin\{aligned\}a&=b\s*\\\\\s*&=c\\end\{aligned\}$/)
  assert.equal(drawingFormula(rendered), rendered)
  assert.equal(drawingFormula('x&=1\\\\y&=2'), '\\begin{aligned}x&=1\\\\y&=2\\end{aligned}')
})

test('nested matrix separators and escaped ampersands do not start a derivation', () => {
  for (const s of ['\\begin{pmatrix}a&b\\\\c&d\\end{pmatrix}', 'A\\&B', '\\langle p|\\hat H|q\\rangle']) {
    assert.equal(drawingFormula(s), s)
  }
})
