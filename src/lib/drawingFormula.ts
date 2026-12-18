import type { JSONContent } from '@tiptap/core'
import type { DrawingStroke } from './drawing.ts'
import { normalizeMathInput } from './latex.ts'
import { previewAlignBody, splitAlignmentRows, splitAlignmentColumns } from './alignment.ts'

// Keep the author's source in the drawing. Only the two visual renderers need
// the unnumbered, delimiter-free representation of a figure annotation.
export function drawingFormula(source: string): string {
  const { latex, kind } = normalizeMathInput(source)
  if (!latex) return ''
  if (kind === 'align' || splitAlignmentRows(latex).length > 1 || splitAlignmentColumns(latex).length > 1) {
    return '\\begin{aligned}' + previewAlignBody(latex) + '\\end{aligned}'
  }
  return latex
}

/** Re-open v0.8 labels without parsing literal dollar signs in old text.
 * The old stroke remains untouched until the user actually changes it. */
export function labelDocument(stroke: DrawingStroke): JSONContent {
  if (stroke.content) return stroke.content
  const text = stroke.text ?? ''
  if (stroke.tool === 'math') {
    const { latex, kind } = normalizeMathInput(drawingFormula(text))
    return { type: 'doc', content: [
      { type: 'paragraph' },
      { type: 'mathBlock', attrs: { latex, kind: kind === 'align' ? 'align' : 'display' } },
      { type: 'paragraph' },
    ] }
  }
  return { type: 'doc', content: [text
    ? { type: 'paragraph', content: [{ type: 'text', text }] }
    : { type: 'paragraph' }] }
}
