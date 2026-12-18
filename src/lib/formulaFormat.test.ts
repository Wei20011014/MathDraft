import assert from 'node:assert/strict'
import test from 'node:test'
import { convertLatexToMarkup } from 'mathlive'
import type { MathfieldElement, Style } from 'mathlive'
import { applyMathFormat } from '../editor/formulaFormat.ts'

// Keep tests independent of the browser. The two public style APIs differ:
// executeCommand records an undoable selection edit, applyStyle sets typing style.
function fixture(collapsed: boolean) {
  const edits: Style[] = []
  const typing: Style[] = []
  let inputs = 0
  const field = {
    selectionIsCollapsed: collapsed, position: 2, lastOffset: 8, mode: 'math',
    focus() {},
    select() { field.position = field.lastOffset },
    applyStyle(style: Style) { typing.push(style) },
    queryStyle(_style: Style) { return 'none' },
    executeCommand([command, style]: [string, Style]) {
      assert.equal(command, 'applyStyle')
      edits.push(style)
      return true
    },
    dispatchEvent(event: Event) {
      assert.equal(event.type, 'input')
      assert.ok(event.bubbles)
      inputs++
    },
  }
  return { field: field as unknown as MathfieldElement, edits, typing, count: () => inputs }
}

test('math toolbar styles a selection in place and preserves case-sensitive sizes', () => {
  const { field, edits, typing, count } = fixture(false)
  const commands = ['bold', 'italic', 'roman', 'sans', 'mono', 'calligraphic', 'blackboard', 'fraktur']
  for (const command of commands) assert.ok(applyMathFormat(field, command))
  assert.deepEqual(edits.map(style => style.variant), [
    'normal', 'main', 'normal', 'sans-serif', 'monospace', 'calligraphic', 'double-struck', 'fraktur',
  ])
  for (const size of ['large', 'Large', 'LARGE']) assert.ok(applyMathFormat(field, 'size:' + size))
  assert.deepEqual(edits.slice(-3).map(style => style.fontSize), [6, 7, 8])
  assert.equal(typing.length, 0)
  assert.equal(count(), 11)
})

test('color choices serialize to names or mixes understood by MathLive', () => {
  const { field, edits } = fixture(false)
  for (const color of ['black', 'gray', 'red', 'orange', 'green', 'cyan', 'blue', 'violet', 'magenta']) {
    assert.ok(applyMathFormat(field, 'color:' + color))
    const markup = convertLatexToMarkup('\\textcolor{' + edits.at(-1)?.color + '}{x}')
    assert.match(markup, /color:/, color)
    assert.doesNotMatch(markup, /ML__error/, color)
  }
  assert.ok(applyMathFormat(field, 'color:default'))
  assert.equal(edits.at(-1)?.color, 'none')
})

test('a caret sets typing style and clear restores the caret after formatting the equation', () => {
  const { field, edits, typing } = fixture(true)
  assert.ok(applyMathFormat(field, 'bold'))
  assert.equal(edits.length, 0)
  assert.equal(typing[0].variantStyle, 'bold')
  assert.ok(applyMathFormat(field, 'clearFormat'))
  assert.equal(field.position, 2)
  assert.equal(edits[0].color, 'none')
  assert.equal(edits[0].variantStyle, '')
  assert.deepEqual(typing[1], edits[0])
})

test('unrecognized format commands and read-only previews never change content', () => {
  const { field, edits, count } = fixture(false)
  for (const command of ['clear', 'size:0', 'color:unknown', 'align-left']) {
    assert.equal(applyMathFormat(field, command), false)
  }
  field.readOnly = true
  assert.equal(applyMathFormat(field, 'clearFormat'), false)
  assert.equal(edits.length, 0)
  assert.equal(count(), 0)
})
