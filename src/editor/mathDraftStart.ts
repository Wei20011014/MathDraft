import type { JSONContent } from '@tiptap/core'
import { NodeSelection, Plugin, PluginKey, TextSelection, type EditorState } from '@tiptap/pm/state'

// Only a freshly created draft opts in. The prompt lives in editor state,
// never in a stored node attribute, so reopening a draft cannot steal focus.
const freshDraft = new PluginKey<boolean>('freshMathDraft')

export function startMathDraftTransaction(state: EditorState) {
  const { doc, schema } = state
  if (doc.childCount !== 1 || doc.firstChild?.type.name !== 'paragraph' || doc.firstChild.content.size) return null
  const tr = state.tr.insert(0, schema.nodes.mathBlock.create({ kind: 'align', latex: '' }))
  return tr.setSelection(NodeSelection.create(tr.doc, 0)).setMeta(freshDraft, true)
    .setMeta('addToHistory', false).setMeta('preventUpdate', true)
}

export function isEmptyMathPrompt(state: EditorState): boolean {
  const { selection, doc } = state
  if (!freshDraft.getState(state) || !(selection instanceof NodeSelection) || selection.from !== 0 ||
      selection.node.type.name !== 'mathBlock' || selection.node.attrs.kind !== 'align' ||
      doc.childCount !== 2 || doc.lastChild?.type.name !== 'paragraph' || doc.lastChild.content.size) return false
  // MathLive serializes an empty two-cell align as "&". Empty rows added
  // by Enter additionally carry row separators and outer \nonumber flags.
  return /^(?:[\s&]|\\\\|\\nonumber|\\notag)*$/.test(selection.node.attrs.latex)
}

export function draftContent(state: EditorState): JSONContent {
  return (isEmptyMathPrompt(state) ? state.doc.cut(1) : state.doc).toJSON()
}

export function dismissMathPrompt(state: EditorState) {
  if (!isEmptyMathPrompt(state)) return null
  const tr = state.tr.delete(0, 1)
  return tr.setSelection(TextSelection.create(tr.doc, 1)).setMeta('addToHistory', false)
}

export const mathDraftStartPlugin = new Plugin<boolean>({
  key: freshDraft,
  state: {
    init: () => false,
    apply(tr, fresh) {
      // Remember the opt-in across undo/redo until a different page is loaded.
      if (tr.getMeta(freshDraft)) return true
      return fresh && !tr.getMeta('preventUpdate')
    },
  },
  appendTransaction(_, before, after) {
    // Esc, moving the caret into the paragraph and toolbar insertions
    // must all clear the provisional field without adding an undo step.
    if (!freshDraft.getState(after) || before.doc.firstChild !== after.doc.firstChild ||
        !isEmptyMathPrompt(before) || isEmptyMathPrompt(after)) return null
    return after.tr.delete(0, 1).setMeta('addToHistory', false)
  },
})
