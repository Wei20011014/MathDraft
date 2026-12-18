import assert from 'node:assert/strict'
import test from 'node:test'
import type { JSONContent } from '@tiptap/core'
import type { DrawingMath } from './drawingMath.ts'
import { DrawingText } from './drawingText.ts'

const text = (value: string): JSONContent => ({ type: 'text', text: value })
const paragraph = (...content: JSONContent[]): JSONContent => ({ type: 'paragraph', content })

function render(...content: JSONContent[]) {
  const baselines: number[] = []
  const images: { x: number; y: number; width: number; height: number }[] = []
  const calls: { latex: string; display: boolean }[] = []
  const ctx = {
    scale() {},
    measureText(s: string) {
      return { width: s.length * 40, actualBoundingBoxAscent: 55, actualBoundingBoxDescent: 13,
        actualBoundingBoxLeft: 0, actualBoundingBoxRight: s.length * 40 }
    },
    fillText(_s: string, _x: number, y: number) { baselines.push(y) },
    drawImage(_image: unknown, x: number, y: number, width: number, height: number) {
      images.push({ x, y, width, height })
    },
  }
  const createElement = () => ({ getContext: () => ctx, width: 96, height: 96 })
  const math = {
    render(latex: string, _color: string, display = true) {
      calls.push({ latex, display })
      return { canvas: createElement(), width: 2, height: 2, baseline: 1.5 }
    },
  } as unknown as DrawingMath
  const old = Object.getOwnPropertyDescriptor(globalThis, 'document')
  Object.defineProperty(globalThis, 'document', { value: { createElement }, configurable: true })
  try {
    const result = new DrawingText(math).render({ type: 'doc', content }, '#286653')
    return { result, baselines, images, calls }
  } finally {
    if (old) Object.defineProperty(globalThis, 'document', old)
    else Reflect.deleteProperty(globalThis, 'document')
  }
}

test('a tall inline fraction shares the alphabetic baseline of Chinese and Latin text', () => {
  const latex = '\\frac{x^2}{2}'
  const { calls, images, baselines } = render(paragraph(text('设'),
    { type: 'mathInline', attrs: { latex } }, text('then'), { type: 'hardBreak' }, text('解')))
  assert.deepEqual(calls, [{ latex, display: false }])
  const fraction = images[0]
  assert.equal(baselines[0], baselines[1])
  assert.ok(Math.abs(fraction.y + fraction.height * .75 - baselines[0]) < .001)
  assert.ok(baselines[2] > fraction.y + fraction.height)
})

test('a derivation is centered as one unnumbered array preserving all alignment points', () => {
  const block = { type: 'mathBlock', attrs: { kind: 'align', latex: 'x&=y\\nonumber\\\\ &=z' } }
  const { calls, images, result } = render(paragraph(text('Hamiltonian')), block)
  assert.deepEqual(calls, [{ latex: '\\begin{aligned}x&=y\\\\ &=z\\end{aligned}', display: true }])
  assert.equal(images.length, 1)
  assert.equal(images[0].x + images[0].width / 2, result.canvas.width / 2)
  const sole = render(paragraph(), block, paragraph()).result
  assert.deepEqual([sole.width, sole.height], [2, 2])
})
