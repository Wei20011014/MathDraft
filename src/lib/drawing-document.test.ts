import assert from 'node:assert/strict';
import test from 'node:test';
import { Schema } from '@tiptap/pm/model';
import { EditorState, NodeSelection, TextSelection } from '@tiptap/pm/state';
import { history, redo, undo } from '@tiptap/pm/history';
import { insertDrawingTransaction, updateDrawingTransaction } from '../editor/drawingTransactions.ts';
import type { DrawingAsset } from './drawing.ts';
import { documentNumbering } from './numbering.ts';
import { setLanguage } from './i18n.ts';

setLanguage('zh', false);

const schema = new Schema({ nodes: {
  doc: { content: 'block+' },
  paragraph: { group: 'block', content: 'inline*' },
  heading: { group: 'block', content: 'inline*', attrs: { level: {} } },
  text: { group: 'inline' },
  mathBlock: { group: 'block', atom: true, attrs: { latex: { default: '' } } },
  drawingImage: { group: 'block', atom: true, attrs: {
    id: { default: '' }, dataUrl: { default: '' }, width: { default: 1000 }, height: { default: 600 },
    caption: { default: '' }, drawing: { default: null },
  } },
} });
const paragraph = (text: string) => schema.nodes.paragraph.create(null, text ? schema.text(text) : undefined);
const heading = (level: number, title: string) => schema.nodes.heading.create({ level }, schema.text(title));
const asset: DrawingAsset = { id: 'test-drawing', dataUrl: 'data:image/png;base64,test', width: 1000, height: 600,
  caption: '图示', drawing: { version: 1, width: 1000, height: 600, background: 'plain', strokes: [] } };

test('inserting a drawing at a text caret preserves both sides of the paragraph', () => {
  const doc = schema.nodes.doc.create(null, [paragraph('前文后文')]);
  const state = EditorState.create({ doc, selection: TextSelection.create(doc, 3) });
  const transaction = insertDrawingTransaction(state, asset);
  assert.equal(transaction.doc.childCount, 3);
  assert.equal(transaction.doc.child(0).textContent, '前文');
  assert.equal(transaction.doc.child(1).type.name, 'drawingImage');
  assert.equal(transaction.doc.child(2).textContent, '后文');
  assert.equal((transaction.selection as NodeSelection).node.attrs.id, asset.id);
});

test('inserting after a selected formula keeps that formula and a following text paragraph', () => {
  const doc = schema.nodes.doc.create(null, [paragraph('前'), schema.nodes.mathBlock.create({ latex: 'x^2' }), paragraph('后')]);
  const state = EditorState.create({ doc, selection: NodeSelection.create(doc, 3) });
  const transaction = insertDrawingTransaction(state, asset);
  assert.equal(transaction.doc.child(1).attrs.latex, 'x^2');
  assert.equal(transaction.doc.child(2).type.name, 'drawingImage');
  assert.equal(transaction.doc.child(3).type.name, 'paragraph');
  assert.equal(transaction.doc.lastChild?.textContent, '后');
});

test('a caret anywhere in a heading inserts one figure below the intact title and reuses the next paragraph', () => {
  for (const level of [2, 3]) {
    const title = heading(level, '场的量子化');
    const body = paragraph('从对易关系开始');
    const doc = schema.nodes.doc.create(null, [title, body]);
    for (const pos of [1, 3, 1 + title.content.size]) {
      const state = EditorState.create({ doc, selection: TextSelection.create(doc, pos) });
      const tr = insertDrawingTransaction(state, asset);
      assert.equal(tr.doc.childCount, 3);
      assert.ok(tr.doc.child(0).eq(title));
      assert.equal(tr.doc.child(1).type.name, 'drawingImage');
      assert.ok(tr.doc.child(2).eq(body));
      assert.equal(tr.selection.from, title.nodeSize);
      const result = documentNumbering(tr.doc.toJSON());
      assert.equal(result.headings.length, 1);
      assert.deepEqual(result.figures, [{ pos: title.nodeSize, label: '图 1.1' }]);
    }
  }
});

test('before another chapter, insertion adds a body paragraph and undo/redo restore the original figure numbering', () => {
  const first = heading(2, '自由场');
  const second = heading(2, '散射');
  const existing = schema.nodes.drawingImage.create({ ...asset, id: 'existing' });
  const doc = schema.nodes.doc.create(null, [first, second, existing]);
  let state = EditorState.create({ doc, selection: TextSelection.create(doc, 2), plugins: [history()] });
  const labels = () => documentNumbering(state.doc.toJSON()).figures.map(f => f.label);
  assert.deepEqual(labels(), ['图 2.1']);
  state = state.apply(insertDrawingTransaction(state, asset));
  assert.deepEqual(state.doc.content.content.map(n => n.type.name), ['heading', 'drawingImage', 'paragraph', 'heading', 'drawingImage']);
  assert.deepEqual(labels(), ['图 1.1', '图 2.1']);
  assert.ok(undo(state, tr => { state = state.apply(tr); }));
  assert.ok(state.doc.eq(doc));
  assert.deepEqual(labels(), ['图 2.1']);
  assert.ok(redo(state, tr => { state = state.apply(tr); }));
  assert.deepEqual(labels(), ['图 1.1', '图 2.1']);
});

test('editing a drawing updates the selected node without using a stale document selection', () => {
  const doc = schema.nodes.doc.create(null, [paragraph('前'), schema.nodes.drawingImage.create(asset), paragraph('后')]);
  const state = EditorState.create({ doc, selection: NodeSelection.create(doc, 3) });
  const replacement = { ...asset, id: 'edited-drawing', caption: '修改后' };
  const transaction = updateDrawingTransaction(state, 3, replacement)!;
  assert.equal(transaction.doc.child(1).attrs.id, replacement.id);
  assert.equal((transaction.selection as NodeSelection).node.attrs.caption, '修改后');
  assert.equal(transaction.doc.firstChild?.textContent, '前');
  assert.equal(transaction.doc.lastChild?.textContent, '后');
  assert.equal(updateDrawingTransaction(state, 0, replacement), null);
});
