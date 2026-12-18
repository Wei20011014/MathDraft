import type { MathfieldElement, Style } from 'mathlive'

// MathLive numbers TeX sizes consecutively and distinguishes Large from LARGE.
const sizes = new Map<string, Style['fontSize']>([
  ['tiny', 1], ['scriptsize', 2], ['footnotesize', 3], ['small', 4], ['normalsize', 5],
  ['large', 6], ['Large', 7], ['LARGE', 8], ['huge', 9], ['Huge', 10],
])

const colors = new Map([
  ['default', 'none'], ['black', 'black'], ['red', 'red'], ['orange', 'orange'],
  ['green', 'green'], ['cyan', 'cyan'], ['blue', 'blue'], ['magenta', 'magenta'],
  // The built-in MathLive palette lacks lowercase xcolor gray and violet.
  ['gray', 'black!50!white'], ['violet', 'blue!50!magenta'],
])

const reset: Style = {
  variant: 'normal', variantStyle: '', fontSize: 'auto', color: 'none', backgroundColor: 'none',
  fontFamily: 'none', fontSeries: 'auto', fontShape: 'auto',
}

const styles = new Map<string, Style>([
  ['bold', { variant: 'normal', variantStyle: 'bold' }],
  ['italic', { variant: 'main', variantStyle: 'italic' }],
  ['roman', { variant: 'normal', variantStyle: 'up' }],
  ['sans', { variant: 'sans-serif', variantStyle: '' }],
  ['mono', { variant: 'monospace', variantStyle: '' }],
  ['calligraphic', { variant: 'calligraphic', variantStyle: '' }],
  ['blackboard', { variant: 'double-struck', variantStyle: '' }],
  ['fraktur', { variant: 'fraktur', variantStyle: '' }],
  ['clearFormat', reset],
])

function commandStyle(command: string): Style | undefined {
  if (command.startsWith('color:')) {
    const color = colors.get(command.slice(6))
    return color ? { color } : undefined
  }
  if (command.startsWith('size:')) {
    const fontSize = sizes.get(command.slice(5))
    return fontSize ? { fontSize } : undefined
  }
  return styles.get(command)
}

/** Preserve nested formulas and the current selection by styling atoms in place. */
export function applyMathFormat(field: MathfieldElement, command: string): boolean {
  const style = commandStyle(command)
  if (!style || field.readOnly || field.disabled || field.mode === 'latex') return false
  field.focus()
  const collapsed = field.selectionIsCollapsed
  const clearAll = collapsed && command === 'clearFormat'
  const toggle = command === 'bold' || command === 'italic'
  if (clearAll && field.lastOffset > 0) {
    const caret = field.position
    field.select()
    try {
      field.executeCommand(['applyStyle', reset])
    } finally {
      field.position = caret
    }
  }
  if (collapsed) {
    // A caret changes the style for the next input. Do not insert dummy text.
    const turnOff = toggle && field.queryStyle({ variantStyle: style.variantStyle }) === 'all'
    field.applyStyle(turnOff ? { variant: 'normal', variantStyle: '' } : style)
  } else {
    // The command records a native undo step and toggles matching properties.
    // Selecting a named color, size or alphabet a second time should be idempotent.
    if (!toggle && command !== 'clearFormat' && field.queryStyle(style) === 'all') return true
    if (!field.executeCommand(['applyStyle', style])) return false
  }
  field.dispatchEvent(new Event('input', { bubbles: true }))
  return true
}
