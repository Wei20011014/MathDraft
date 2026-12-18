import test from 'node:test'
import assert from 'node:assert/strict'
import type { MathfieldElement } from 'mathlive'
import { attachCommandCandidates, candidatePosition } from '../editor/commandCandidates.ts'

test('command chooser stays below the caret when possible and fits the visible viewport', () => {
  const view = { left: 0, top: 0, width: 1024, height: 768 }
  assert.deepEqual(candidatePosition({ right: 164, top: 542, bottom: 560 }, 828, 76, view),
    { left: 136, top: 568 })
  assert.deepEqual(candidatePosition({ right: 975, top: 734, bottom: 755 }, 828, 76, view),
    { left: 188, top: 650 })
  const zoomed = { left: 120, top: 55, width: 342, height: 220 }
  assert.deepEqual(candidatePosition({ right: 128, top: 60, bottom: 89 }, 326, 76, zoomed),
    { left: 128, top: 97 })
})

test('only plain Escape in explicit command entry cancels a completion', () => {
  const commands: unknown[] = []
  const field = Object.assign(new EventTarget(), {
    mode: 'math',
    readOnly: false,
    executeCommand(command: unknown) { commands.push(command) },
  })
  attachCommandCandidates(field as unknown as MathfieldElement)
  const press = (key: string, init: Partial<KeyboardEvent> = {}) =>
    field.dispatchEvent(Object.assign(new Event('keydown', { cancelable: true }), { key, ...init }))
  for (const key of ['i', 'n', '1', 'Escape', 'Enter', 'ArrowRight']) assert.ok(press(key))
  field.mode = 'latex'
  assert.ok(press('Escape', { isComposing: true }))
  assert.ok(press('Escape', { keyCode: 229 }))
  field.dispatchEvent(new Event('compositionstart'))
  assert.ok(press('Escape'))
  field.dispatchEvent(new Event('compositionend'))
  assert.ok(press('Escape', { ctrlKey: true }))
  field.readOnly = true
  assert.ok(press('Escape'))
  field.readOnly = false
  assert.deepEqual(commands, [])
  assert.equal(press('Escape'), false)
  assert.deepEqual(commands, [['complete', 'reject']])
})
