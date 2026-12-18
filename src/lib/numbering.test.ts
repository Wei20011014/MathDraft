import assert from 'node:assert/strict'
import test from 'node:test'
import type { JSONContent } from '@tiptap/core'
import { Schema } from '@tiptap/pm/model'
import { documentNumbering, headingPrefix, type EquationNumbering } from './numbering.ts'
import { serializeDocument } from './latex.ts'
import { setLanguage } from './i18n.ts'

setLanguage('zh', false)

const doc = (...content: JSONContent[]): JSONContent => ({ type: 'doc', content })
const text = (value: string): JSONContent => ({ type: 'text', text: value })
const heading = (level: 2 | 3, title: string): JSONContent => ({
  type: 'heading', attrs: { level }, content: title ? [text(title)] : [],
})
const eq = (latex = 'x&=y'): JSONContent => ({ type: 'mathBlock', attrs: { kind: 'align', latex } })
const figure = (id: string, caption = ''): JSONContent => ({
  type: 'drawingImage', attrs: { id, caption, dataUrl: 'data:image/png;base64,abc' },
})
const labels = (source: JSONContent, mode?: EquationNumbering) => documentNumbering(source, mode).equations.map(e => e.label)

test('switching languages relabels the preview without translating the document', () => {
  const notebook = doc(heading(2, '场论'), heading(3, ''), figure('draft', '例图'), eq())
  const saved = structuredClone(notebook)
  try {
    for (const [locale, prefix, section, label] of [
      ['en', 'Chapter 1', 'Untitled section', 'Figure 1.1'],
      ['de', 'Kapitel 1', 'Unbenannter Abschnitt', 'Abbildung 1.1'],
      ['zh', '第 1 章', '未命名节', '图 1.1'],
    ] as const) {
      setLanguage(locale, false)
      const { headings, figures } = documentNumbering(notebook)
      assert.equal(headingPrefix(headings[0]), prefix)
      assert.equal(headingPrefix({ ...headings[0], title: prefix + ' 场论' }), '')
      assert.equal(headings[0].title, '场论')
      assert.equal(headings[1].title, section)
      assert.equal(figures[0].label, label)
      assert.deepEqual(labels(notebook), ['(1.1)'])
      assert.deepEqual(notebook, saved)
    }
  } finally { setLanguage('zh', false) }
})

test('switching preview modes restarts at exactly the intended boundaries without modifying the source', () => {
  const notebook = doc(eq(), heading(2, '场'), eq(), heading(3, '变分'), eq(), eq(),
    heading(3, '量子化'), eq(), heading(2, '散射'), heading(3, '顶角'), eq())
  const saved = structuredClone(notebook)
  assert.deepEqual(documentNumbering(notebook).headings.map(h => h.number), ['1', '1.1', '1.2', '2', '2.1'])
  assert.deepEqual(labels(notebook), ['(1)', '(1.1)', '(1.2)', '(1.3)', '(1.4)', '(2.1)'])
  assert.deepEqual(labels(notebook, 'section'), ['(1)', '(1.1)', '(1.1.1)', '(1.1.2)', '(1.2.1)', '(2.1.1)'])
  assert.deepEqual(labels(notebook, 'continuous'), ['(1)', '(2)', '(3)', '(4)', '(5)', '(6)'])
  assert.deepEqual(notebook, saved)
})

test('moving and removing a heading renumbers the existing math blocks without editing them', () => {
  const first = heading(2, '自由场')
  const next = heading(2, '散射')
  const [a, b, c] = [eq('a'), eq('b'), eq('c')]
  assert.deepEqual(labels(doc(first, a, b, next, c)), ['(1.1)', '(1.2)', '(2.1)'])
  assert.deepEqual(labels(doc(first, a, next, b, c)), ['(1.1)', '(2.1)', '(2.2)'])
  assert.deepEqual(labels(doc(first, a, b, c)), ['(1.1)', '(1.2)', '(1.3)'])
  assert.deepEqual([a, b, c].map(block => block.attrs?.latex), ['a', 'b', 'c'])
})

test('figures use their own chapter counter across sections and all equation settings', () => {
  const drawing = figure('shared', '传播子')
  const notebook = doc(figure('intro'), heading(2, '场'), eq(), drawing,
    heading(3, '变分'), drawing, eq(), heading(3, '量子化'), eq(), figure('empty-caption'),
    heading(2, '散射'), heading(3, '顶角'), drawing, eq())
  const saved = structuredClone(notebook)
  const source = serializeDocument(notebook)
  for (const mode of ['chapter', 'section', 'continuous'] as const) {
    const result = documentNumbering(notebook, mode)
    assert.deepEqual(result.figures.map(f => f.label), ['图 1', '图 1.1', '图 1.2', '图 1.3', '图 2.1'])
    assert.deepEqual(result.equations.map(eq => eq.label), labels(doc(...notebook.content!.filter(n => n.type !== 'drawingImage')), mode))
  }
  assert.deepEqual(notebook, saved)
  assert.equal(serializeDocument(notebook), source)
  assert.match(source, /\\caption\{传播子\}/)
  assert.doesNotMatch(source, /图 \d/)
})

test('moving a figure or a chapter boundary recomputes labels from current order', () => {
  const first = heading(2, '自由场')
  const next = heading(2, '散射')
  const [a, b, c] = [figure('a'), figure('b'), figure('c')]
  const figures = (...nodes: JSONContent[]) => documentNumbering(doc(...nodes)).figures.map(f => f.label)
  assert.deepEqual(figures(first, a, b, next, c), ['图 1.1', '图 1.2', '图 2.1'])
  assert.deepEqual(figures(first, a, next, b, c), ['图 1.1', '图 2.1', '图 2.2'])
  assert.deepEqual(figures(first, c, a, b, next), ['图 1.1', '图 1.2', '图 1.3'])
  assert.deepEqual(figures(a, c), ['图 1', '图 2'])
})

test('removing a parent does not cause a zero chapter or duplicate first-chapter labels', () => {
  const notebook = doc(heading(3, '甲'), eq(), heading(3, '乙'), eq(), heading(2, '丙'), eq())
  assert.deepEqual(documentNumbering(notebook).headings.map(h => h.number), ['1', '2', '3'])
  assert.deepEqual(labels(notebook, 'section'), ['(1.1)', '(2.1)', '(3.1)'])
  assert.deepEqual(labels(doc(eq(), eq()), 'section'), ['(1)', '(2)'])
})

test('one label per derivation, last-row manual tags consume no automatic number', () => {
  const notebook = doc(heading(2, '场'), eq(String.raw`a&=b\tag{old}\\ c&=d`),
    eq(String.raw`A&=\begin{pmatrix}a&b\\ c&d\end{pmatrix}\tag{A_{12}}`),
    eq(String.raw`a&=b \tag*{任意}`), eq(String.raw`f&=g % \tag{ignored}`),
    eq(String.raw`x&=\text{\tag{ignored}}`), eq(String.raw`g&=x \tag{unfinished`))
  assert.deepEqual(labels(notebook), ['(1.1)', '(A_{12})', '任意', '(1.2)', '(1.3)', '(1.4)'])
})

test('positions match ProseMirror after mixed Unicode, empty blocks, lists, drawings and math atoms', () => {
  const schema = new Schema({ nodes: {
    doc: { content: 'block+' },
    paragraph: { group: 'block', content: 'inline*' },
    heading: { group: 'block', content: 'inline*', attrs: { level: {} } },
    text: { group: 'inline' },
    hardBreak: { group: 'inline', inline: true },
    mathInline: { group: 'inline', inline: true, atom: true, attrs: { latex: {} } },
    drawingImage: { group: 'block', atom: true },
    mathBlock: { group: 'block', atom: true, attrs: { kind: {}, latex: {} } },
    bulletList: { group: 'block', content: 'listItem+' },
    listItem: { content: 'paragraph block*' },
  } })
  const inline = { type: 'mathInline', attrs: { latex: 'p^2' } }
  const block = schema.nodeFromJSON(doc(
    { type: 'paragraph' }, { type: 'paragraph', content: [text('📝 𝛾'), { type: 'hardBreak' }, inline] },
    { type: 'heading', attrs: { level: 2 }, content: [text('动量 '), inline, text(' 的平方')] },
    { type: 'drawingImage' }, { type: 'mathBlock', attrs: { kind: 'display', latex: 'x' } },
    { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph' }, eq()] }] },
    heading(3, ''), eq(),
  ))
  const expected: number[] = []
  block.descendants((node, pos) => {
    if (node.type.name === 'heading' || node.type.name === 'drawingImage' || node.attrs.kind === 'align') expected.push(pos)
  })
  const { headings, equations, figures } = documentNumbering(block.toJSON())
  assert.deepEqual(headings.map(h => h.title), ['动量 p^2 的平方', '未命名节'])
  assert.deepEqual(equations.map(e => e.label), ['(1.1)', '(1.2)'])
  assert.deepEqual(figures.map(f => f.label), ['图 1.1'])
  assert.deepEqual([...headings, ...equations, ...figures].map(x => x.pos).sort((a, b) => a - b), expected)
})
