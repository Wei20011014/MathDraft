import assert from 'node:assert/strict'
import test from 'node:test'
import { history, redo, undo, undoDepth } from '@tiptap/pm/history'
import { Schema } from '@tiptap/pm/model'
import { EditorState, NodeSelection, TextSelection } from '@tiptap/pm/state'
import { dismissMathPrompt, draftContent, isEmptyMathPrompt, mathDraftStartPlugin, startMathDraftTransaction } from '../editor/mathDraftStart.ts'
import { insertDrawingTransaction } from '../editor/drawingTransactions.ts'
import { formatAlignBody } from './alignment.ts'
import { serializeDocument } from './latex.ts'
import { documentNumbering } from './numbering.ts'

const schema = new Schema({ nodes: {
  doc: { content: 'block+' },
  paragraph: { group: 'block', content: 'inline*' },
  text: { group: 'inline' },
  mathBlock: { group: 'block', atom: true, attrs: { kind: {}, latex: {} } },
  drawingImage: { group: 'block', atom: true },
} })
const empty = schema.nodes.doc.create(null, schema.nodes.paragraph.create())
const open = (doc = empty) => EditorState.create({ doc, plugins: [mathDraftStartPlugin, history()] })

function start() {
  const state = open()
  const tr = startMathDraftTransaction(state)
  assert.ok(tr)
  assert.equal(tr.getMeta('preventUpdate'), true)
  return state.apply(tr)
}

function edit(state: EditorState, latex: string) {
  const tr = state.tr.setNodeMarkup(0, undefined, { kind: 'align', latex: formatAlignBody(latex) })
  return state.apply(tr.setSelection(NodeSelection.create(tr.doc, 0)))
}

test('only an explicitly requested new blank page gets one selected align field', () => {
  const state = start()
  assert.ok(state.selection instanceof NodeSelection)
  assert.equal(state.selection.node.attrs.kind, 'align')
  assert.equal(state.selection.from, 0)
  assert.equal(undoDepth(state), 0)
  assert.equal(startMathDraftTransaction(state), null)
  assert.equal(startMathDraftTransaction(open(schema.nodes.doc.create(null, schema.nodes.paragraph.create(null, schema.text('旧稿'))))), null)
  const reopened = open(state.doc)
  assert.equal(isEmptyMathPrompt(reopened), false)
  assert.equal(dismissMathPrompt(reopened), null)
  assert.deepEqual(draftContent(reopened), state.doc.toJSON())
})

test('empty math, empty rows and deleting every character leave no numbering or LaTeX', () => {
  const state = start()
  for (const before of [state, edit(state, '&'), edit(state, '& \\\\ &'), edit(edit(state, 'x'), '')]) {
    assert.ok(isEmptyMathPrompt(before))
    assert.deepEqual(draftContent(before), empty.toJSON())
    assert.equal(serializeDocument(draftContent(before)), '')
    assert.deepEqual(documentNumbering(draftContent(before)).equations, [])
    const after = before.apply(before.tr.setSelection(TextSelection.create(before.doc, 2)))
    assert.ok(after.doc.eq(empty))
    assert.equal(after.selection.from, 1)
  }
})

test('preview or text insertion dismisses an unused prompt without an undo entry', () => {
  const state = start()
  const tr = dismissMathPrompt(state)
  assert.ok(tr)
  const after = state.apply(tr)
  assert.ok(after.doc.eq(empty))
  assert.equal(undoDepth(after), 0)
  assert.equal(after.apply(after.tr.insertText('文字说明')).doc.textContent, '文字说明')
})

test('undo after leaving the first formula restores a blank draft, redo restores its contents', () => {
  let state = edit(start(), 'E')
  state = state.apply(state.tr.setSelection(TextSelection.create(state.doc, 2)))
  assert.ok(undo(state, tr => { state = state.apply(tr) }))
  assert.deepEqual(draftContent(state), empty.toJSON())
  assert.ok(redo(state, tr => { state = state.apply(tr) }))
  assert.equal(state.doc.firstChild?.attrs.latex, 'E')
})

test('real multiline math survives leaving the field and retains a single equation number', () => {
  const state = edit(start(), 'E &= mc^2 \\\\ p &= mv')
  assert.equal(dismissMathPrompt(state), null)
  const after = state.apply(state.tr.setSelection(TextSelection.create(state.doc, 2)))
  assert.ok(after.doc.eq(state.doc))
  assert.equal(documentNumbering(draftContent(after)).equations.length, 1)
  assert.match(serializeDocument(draftContent(after)), /E &= mc\^2 \\nonumber \\\\\np &= mv/)
  assert.equal(after.apply(after.tr.insertText('说明')).doc.childCount, 2)
})

test('drawing insertion replaces the prompt, reuses the paragraph and can be undone', () => {
  let state = start()
  state = state.apply(insertDrawingTransaction(state, {
    id: 'test', dataUrl: 'data:image/png;base64,test', width: 1000, height: 600, caption: '',
    drawing: { version: 1, width: 1000, height: 600, background: 'plain', strokes: [] },
  }))
  const result = state.doc
  assert.deepEqual(result.content.content.map(node => node.type.name), ['drawingImage', 'paragraph'])
  assert.equal(state.selection.from, 0)
  assert.ok(undo(state, tr => { state = state.apply(tr) }))
  assert.ok(state.doc.eq(empty))
  assert.ok(redo(state, tr => { state = state.apply(tr) }))
  assert.ok(state.doc.eq(result))
})
