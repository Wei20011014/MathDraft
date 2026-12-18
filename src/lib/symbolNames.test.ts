import assert from 'node:assert/strict'
import test from 'node:test'
import { DOCK_GROUPS } from './dockCatalog.ts'
import { getLanguage, setLanguage } from './i18n.ts'
import { symbolName } from './symbolNames.ts'
import { SYMBOL_CATEGORIES, SYMBOL_TEMPLATES, searchSymbols } from './symbols.ts'

test('all built-in library and dock labels have English and German translations', () => {
  const names = new Set([
    ...SYMBOL_CATEGORIES.map(c => c.name),
    ...SYMBOL_TEMPLATES.map(t => t.name),
    ...DOCK_GROUPS.flatMap(g => [g.name, g.title, ...g.items.map(item => item.name)]),
  ])
  for (const name of names) {
    assert.equal(symbolName(name, 'zh'), name)
    for (const lang of ['en', 'de'] as const) {
      const translated = symbolName(name, lang)
      assert.ok(translated.trim(), name)
      assert.doesNotMatch(translated, /\p{Script=Han}/u, lang + ' ' + name)
    }
  }
})

test('the dock follows the interface language while retaining the original labels', () => {
  const original = getLanguage()
  try {
    setLanguage('en', false)
    assert.equal(symbolName('上标'), 'Superscript')
    assert.equal(symbolName('下标'), 'Subscript')
    assert.equal(symbolName('求和 · 仅下限'), 'Sum · lower limit only')
    setLanguage('de', false)
    assert.equal(symbolName('平方'), 'Quadrat')
    assert.equal(symbolName('求和 · 仅下限'), 'Summe · nur untere Grenze')
    assert.equal(symbolName('测试公式'), '测试公式')
    setLanguage('zh', false)
    assert.equal(symbolName('求和 · 仅下限'), '求和 · 仅下限')
  } finally {
    setLanguage(original, false)
  }
})

test('search finds the same built-in templates by name in all three languages', () => {
  for (const query of ['场强张量', 'Field strength tensor', 'Feldstärketensor', 'Quantenfeldtheorie Feldstärketensor']) {
    assert.equal(searchSymbols(query)[0]?.id, 'qft-field-strength', query)
  }
  for (const query of ['产生算符', 'Creation operator', 'Erzeugungsoperator']) {
    assert.equal(searchSymbols(query)[0]?.id, 'qm-creation', query)
  }
  for (const query of ['内积', 'Inner product', 'Skalarprodukt']) {
    assert.ok(searchSymbols(query).some(t => t.id === 'inner-product'), query)
  }
  for (const query of ['仅下限', 'lower limit only', 'nur untere Grenze']) {
    assert.equal(searchSymbols(query)[0]?.name, '求和 · 仅下限', query)
  }
  assert.ok(searchSymbols('Matrizen und Fälle').some(t => t.category === 'matrix'))
  assert.ok(searchSymbols('Größe Spaltenvektor').some(t => t.name === '自定义列向量'))
})
