import type { MathfieldElement } from 'mathlive'
import type { ShortcutAction } from '../lib/shortcuts'
import { attachCommandCandidates } from './commandCandidates.ts'

/** Keep mathematical typing identical in a document and on the drawing pad. */
export function configureMathField(field: MathfieldElement) {
  field.mathVirtualKeyboardPolicy = 'manual'
  field.smartFence = true
  field.smartMode = false
  field.smartSuperscript = false
  field.defaultMode = 'math'
  field.mathModeSpace = '\\:'
  attachCommandCandidates(field)
  // MathLive exposes this setter only after mount. Keep literal TeX escapes,
  // but leave symbol names such as "in" to explicit backslash commands.
  field.addEventListener('mount', () => {
    field.inlineShortcuts = { '&': '\\&', '%': '\\%', '$': '\\$' }
  })
  field.style.setProperty('--contains-highlight-background-color', 'transparent')
}

/** Use MathLive's public editing API so selections and formula undo are retained. */
export function applyFormulaShortcut(field: MathfieldElement, action: ShortcutAction): void {
  switch (action.type) {
    case 'fraction':
      field.insert('\\frac{#@}{#?}', { insertionMode: 'replaceSelection', selectionMode: 'placeholder' })
      break
    case 'superscript':
      field.executeCommand('moveToSuperscript')
      break
    case 'subscript':
      field.executeCommand('moveToSubscript')
      break
    case 'insertLatex':
      field.insert(action.latex, { insertionMode: 'replaceSelection', selectionMode: 'placeholder' })
      break
  }
  // Some commands only move the caret; the node view ignores unchanged content.
  field.dispatchEvent(new Event('input', { bubbles: true }))
}
