import { Extension } from '@tiptap/core'
import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { documentNumbering, headingPrefix, type EquationNumbering } from '../lib/numbering'
import { isEmptyMathPrompt } from './mathDraftStart'

// Keep preview numbers separate from editable text, clipboard HTML and undo.
function calculate(doc: ProseMirrorNode, mode: EquationNumbering) {
  const { headings, equations, figures } = documentNumbering(doc.toJSON(), mode)
  const decorations: Decoration[] = []
  for (const { pos, level, number, title } of headings) {
    const node = doc.nodeAt(pos)
    if (!node) continue
    const prefix = headingPrefix({ pos, level, number, title })
    decorations.push(Decoration.node(pos, pos + node.nodeSize, {
      'data-heading-number': number,
      'aria-label': (prefix ? prefix + ' ' : '') + title,
    }))
    // A widget on the left of the text cursor keeps the caret after the
    // number, including when a heading is still completely empty.
    if (prefix) decorations.push(Decoration.widget(pos + 1, () => {
      const marker = document.createElement('span')
      marker.className = 'heading-prefix'
      marker.setAttribute('aria-hidden', 'true')
      marker.textContent = prefix
      return marker
    }, { side: -1, key: 'prefix-' + prefix, ignoreSelection: true }))
  }
  for (const { pos, label } of equations) {
    decorations.push(Decoration.node(pos, pos + 1, { 'data-equation-number': label }, { equationLabel: label }))
  }
  for (const { pos, label } of figures) {
    decorations.push(Decoration.node(pos, pos + 1, { 'data-figure-number': label }, { figureLabel: label }))
  }
  return { mode, headings, decorations: DecorationSet.create(doc, decorations) }
}

export const outlineKey = new PluginKey<ReturnType<typeof calculate>>('documentOutline')

export function createOutlineExtension(getMode: () => EquationNumbering) {
  return Extension.create({
    name: 'documentOutline',
    addProseMirrorPlugins() {
      return [new Plugin({
        key: outlineKey,
        state: {
          init: (_, state) => calculate(state.doc, getMode()),
          apply(tr, previous) {
            const mode: EquationNumbering = tr.getMeta(outlineKey) ?? previous.mode
            return tr.docChanged || tr.getMeta('languageChanged') || mode !== previous.mode ? calculate(tr.doc, mode) : previous
          },
        },
        props: { decorations: state => isEmptyMathPrompt(state) ? null : outlineKey.getState(state)?.decorations },
      })]
    },
  })
}
