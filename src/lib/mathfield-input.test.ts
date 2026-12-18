import test from 'node:test'
import assert from 'node:assert/strict'
import type { MathfieldElement } from 'mathlive'
import { configureMathField } from '../editor/shortcutCommands.ts'

test('mounting or restoring an editable field disables implicit symbol conversions', () => {
  const field = Object.assign(new EventTarget(), {
    style: { setProperty() {} },
    inlineShortcuts: {} as Record<string, string>,
  })
  configureMathField(field as unknown as MathfieldElement)
  // The installed MathLive version restores its defaults on mount and only
  // then allows inlineShortcuts to be set. Reattaching the field does it again.
  for (let mount = 0; mount < 2; mount++) {
    field.inlineShortcuts = { in: '\\in', sin: '\\sin', pi: '\\pi', '->': '\\to' }
    field.dispatchEvent(new Event('mount'))
    for (const sequence of ['in', 'sin', 'pi', '->']) assert.equal(field.inlineShortcuts[sequence], undefined)
    for (const literal of ['&', '%', '$']) assert.equal(field.inlineShortcuts[literal], '\\' + literal)
  }
})
