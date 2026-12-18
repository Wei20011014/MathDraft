import { NodeSelection, type EditorState, type Transaction } from '@tiptap/pm/state';
import type { DrawingAsset } from '../lib/drawing.ts';

/** Toolbar insertion preserves the selected prose and places the drawing after it. */
export function insertDrawingTransaction(state: EditorState, asset: DrawingAsset): Transaction {
  const node = state.schema.nodes.drawingImage.create(asset);
  const from = state.selection.to;
  const $from = state.doc.resolve(from);
  let transaction = state.tr;
  let insertedPos = from;
  if ($from.parent.type.name === 'heading') {
    // Splitting a heading would create a second chapter/section and reset its counters.
    insertedPos = $from.after();
    const following = state.doc.resolve(insertedPos).nodeAfter;
    transaction = transaction.insert(insertedPos, following?.type.name === 'paragraph'
      ? node : [node, state.schema.nodes.paragraph.create()]);
  } else if ($from.parent.inlineContent) {
    const before = $from.parent.copy($from.parent.content.cut(0, $from.parentOffset));
    const after = $from.parent.copy($from.parent.content.cut($from.parentOffset));
    transaction = transaction.replaceWith($from.before(), $from.after(), [before, node, after]);
    insertedPos = $from.before() + before.nodeSize;
  } else {
    const following = $from.nodeAfter;
    transaction = transaction.insert(from, following?.type.name === 'paragraph' && !following.content.size
      ? node : [node, state.schema.nodes.paragraph.create()]);
  }
  return transaction.setSelection(NodeSelection.create(transaction.doc, insertedPos)).scrollIntoView();
}

export function updateDrawingTransaction(state: EditorState, pos: number, asset: DrawingAsset): Transaction | null {
  if (pos < 0 || pos > state.doc.content.size || state.doc.nodeAt(pos)?.type.name !== 'drawingImage') return null;
  const transaction = state.tr.setNodeMarkup(pos, undefined, asset);
  return transaction.setSelection(NodeSelection.create(transaction.doc, pos));
}
