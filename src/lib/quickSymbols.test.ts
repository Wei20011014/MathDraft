import assert from 'node:assert/strict'
import test from 'node:test'
import { convertLatexToMarkup, validateLatex } from 'mathlive'
import { parseLatexDocument, serializeDocument, serializeMath } from './latex.ts'
import { BASE_TEMPLATES } from './symbolCatalog.ts'
import { DOCK_GROUPS, SYMBOL_TEMPLATES } from './dockCatalog.ts'
import { quickGroups } from './quickSymbols.ts'

const group = (id: string) => quickGroups.find(g => g.id === id)!.items
const all = DOCK_GROUPS.flatMap(g => g.items)

test('every dock entry targets its own command in the searchable shortcut catalog', () => {
  const byId = new Map(SYMBOL_TEMPLATES.map(t => [t.id, t]))
  assert.equal(byId.size, SYMBOL_TEMPLATES.length)
  assert.equal(DOCK_GROUPS.length, 12)
  for (const { latex, template, name } of all) {
    assert.equal(byId.get(template.id)?.latex, latex, name)
  }
})

test('quick panels have compact labels, distinct buttons and complete four-row columns', () => {
  for (const { id, items } of quickGroups) {
    assert.ok(items.length > 0 && items.length % 4 === 0, id)
    for (const key of ['label', 'name', 'latex'] as const) {
      assert.equal(new Set(items.map(item => item[key])).size, items.length, id + ' ' + key)
    }
    for (const { label, name, latex } of items) {
      assert.ok(label.trim() && Array.from(label).length <= 3, label)
      assert.ok(name.trim() && latex.trim(), label)
    }
  }
})

test('the original quick symbols remain directly accessible', () => {
  const greek = group('greek').map(t => t.latex)
  for (const t of BASE_TEMPLATES.filter(t => t.category === 'greek')) assert.ok(greek.includes(t.latex), t.name)
  const relation = group('relation').map(t => t.latex)
  for (const command of ['infty', 'partial', 'le', 'ge', 'ne', 'to', 'in', 'hbar', 'otimes', 'nabla']) {
    assert.ok(relation.includes('\\' + command), command)
  }
  for (const name of ['分数', '根式', '上标', '下标', '积分', '求和', '极限', '矩阵', '分段']) {
    assert.ok(group('structure').some(t => t.name === name), name)
  }
})

test('all miniature previews and filled formulas render and round-trip in inline and align environments', () => {
  for (const { latex, preview, name } of all) {
    const filled = latex.replaceAll('#?', 'x')
    if (preview) assert.doesNotMatch(preview, /#\?/, name)
    const sample = preview ?? latex.replaceAll('#?', '\\square ')
    for (const expression of new Set([filled, sample])) {
      assert.deepEqual(validateLatex(expression), [], name)
      assert.doesNotMatch(convertLatexToMarkup(expression), /ML__error/, name)
    }
    for (const kind of ['inline', 'align'] as const) {
      const code = serializeMath(filled, kind)
      assert.equal(serializeDocument(parseLatexDocument(code)), code, name + ' ' + kind)
    }
  }
})

test('script buttons expose two empty slots and the lower-only sum exposes exactly one', () => {
  const command = (name: string) => group('structure').find(item => item.name === name)!.latex
  assert.equal(command('上标'), '#?^{#?}')
  assert.equal(command('下标'), '#?_{#?}')
  assert.equal(command('求和 · 仅下限'), '\\sum\\limits_{#?}')
  assert.ok(command('求和').includes('^'))
})

test('ordered tensor indices and Dirac templates retain separate argument positions', () => {
  const indices = group('structure').find(t => t.name.includes('三列'))!.latex
  const values = ['T', '\\mu', '\\nu', '\\sigma']
  assert.equal(indices.replace(/#\?/g, () => values.shift()!), String.raw`T^{\mu}{}_{\nu}{}_{\sigma}`)
  for (const id of ['ket', 'bra', 'inner-product', 'matrix-element', 'outer-product', 'qft-lorentz-matrix']) {
    const original = BASE_TEMPLATES.find(t => t.id === id)!
    assert.ok(group('physics').some(t => t.latex === original.latex), id)
  }
})

test('special characters include circled digits, standard number sets and every calligraphic capital', () => {
  const special = group('special')
  for (const glyph of '①②③④⑤⑥⑦⑧') assert.ok(special.some(t => t.label === glyph), glyph)
  for (const letter of 'QCRNZ') assert.ok(special.some(t => t.latex === '\\mathbb{' + letter + '}'), letter)
  for (const letter of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
    assert.ok(special.some(t => t.latex === '\\mathcal{' + letter + '}'), letter)
  }
})
