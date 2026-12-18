import assert from 'node:assert/strict';
import test from 'node:test';
import { parseLatexDocument, serializeDocument, serializeMath } from './latex.ts';
import {
  SYMBOL_TEMPLATES, SYMBOL_CATEGORIES, SYMBOL_STORAGE_KEY, emptySymbolPreferences,
  loadSymbolPreferences, saveSymbolPreferences, searchSymbols,
  type SymbolStorage, type SymbolTemplate,
} from './symbols.ts';

const find = (id: string) => SYMBOL_TEMPLATES.find(template => template.id === id)!;
class MemoryStorage implements SymbolStorage {
  value: string | null = null;
  getItem(key: string) { assert.equal(key, SYMBOL_STORAGE_KEY); return this.value; }
  setItem(key: string, value: string) { assert.equal(key, SYMBOL_STORAGE_KEY); this.value = value; }
}

test('old script favorites point to editable bases without overwriting the snapshot', () => {
  const storage = new MemoryStorage();
  storage.value = JSON.stringify({ ...emptySymbolPreferences(), favorites: ['dock-1ikd1nh', 'power', 'dock-197u9ai'] });
  const loaded = loadSymbolPreferences(storage);
  assert.deepEqual(loaded.data.favorites.map(id => find(id).latex), ['#?^{#?}', '#?_{#?}']);
  assert.equal(loaded.snapshot, storage.value);
});

test('the requested operators and Dirac structures are available without package-specific bra/ket commands', () => {
  assert.ok(SYMBOL_TEMPLATES.length >= 40);
  assert.equal(new Set(SYMBOL_TEMPLATES.map(template => template.id)).size, SYMBOL_TEMPLATES.length);
  assert.match(find('sum').latex, /\\sum/);
  assert.match(find('product').latex, /\\prod/);
  assert.equal(find('ket').latex, String.raw`\left|#?\right\rangle`);
  assert.equal(find('bra').latex, String.raw`\left\langle #?\right|`);
  assert.equal(find('matrix-element').latex, String.raw`\left\langle #?\middle|#?\middle|#?\right\rangle`);
  for (const id of ['ket', 'bra', 'inner-product', 'outer-product', 'matrix-element', 'expectation']) {
    assert.ok(find(id).preview.length > 0);
    assert.doesNotMatch(find(id).latex, /\\(?:bra|ket|braket|Bra|Ket|Braket)\b/);
    assert.ok(!find(id).preview.includes('#?'), 'Previews must show a readable example');
  }
});

test('users can find templates using Chinese names, English words and LaTeX commands', () => {
  for (const [glyph, code] of [['∞', '\\infty'], ['∝', '\\propto'], ['ϕ', '\\phi'], ['φ', '\\varphi'], ['Φ', '\\Phi']]) {
    assert.ok(searchSymbols(glyph).some(template => template.latex === code), glyph);
  }
  assert.ok(searchSymbols('物理速记').some(template => template.id === 'ket'));
  assert.ok(searchSymbols('矩阵元').some(template => template.id === 'matrix-element'));
  assert.ok(searchSymbols('ket').some(template => template.id === 'ket'));
  assert.ok(searchSymbols('连乘').some(template => template.id === 'product'));
  assert.ok(searchSymbols(String.raw`\sum`).some(template => template.id === 'sum'));
  assert.ok(searchSymbols('INNER overlap').some(template => template.id === 'inner-product'));
  assert.deepEqual(searchSymbols('不存在的运算abcdef'), []);
});

test('physics templates have distinct bodies, complete previews and reusable LaTeX', () => {
  assert.equal(new Set(SYMBOL_TEMPLATES.map(t => t.latex)).size, SYMBOL_TEMPLATES.length);
  for (const {id, category, preview, latex} of SYMBOL_TEMPLATES) {
    assert.ok(SYMBOL_CATEGORIES.some(group => group.id === category), id);
    assert.ok(preview.trim() && !preview.includes('#?'), id);
    assert.doesNotMatch(latex, /\\(?:bra|ket|braket|bm|slashed|dv|pdv|qty|mel|expect)\b/i, id);
    const filled = latex.replaceAll('#?', 'x');
    for (const kind of ['inline', 'align'] as const) {
      const code = serializeMath(filled, kind);
      assert.equal(serializeDocument(parseLatexDocument(code)), code, id + ' ' + kind);
    }
  }
});

test('search distinguishes TeX commands and ranks physics notation ahead of partial matches', () => {
  const examples = {
    '\\in': 'math-in', '\\Gamma': 'greek-Gamma', '\\gamma': 'greek-gamma', 'Γ': 'greek-Gamma',
    '\\ket': 'ket', '\\slashed': 'qft-slash-p', 'QM Pauli x': 'qm-pauli-x', 'σ_x': 'qm-pauli-x',
    'CG': 'qm-clebsch-gordan', '产生算符': 'qm-creation', 'QFT gamma5': 'qft-gamma-five',
    '场强张量': 'qft-field-strength', '量子场论 费米子传播子': 'fermion-propagator',
    '泛函导数': 'functional-derivative', '相空间元': 'phase-space', 'Kallen': 'kallen',
  };
  for (const [query, id] of Object.entries(examples)) assert.equal(searchSymbols(query)[0]?.id, id, query);
  assert.deepEqual(searchSymbols('\\in').map(t => t.id), ['math-in']);
  assert.ok(searchSymbols('\\gam').some(t => t.id === 'qft-gamma'));
  assert.ok(!searchSymbols('\\gam').some(t => t.id === 'greek-Gamma'));
  assert.ok(!searchSymbols('传播子').some(t => t.id === 'vacuum-ket'));
  assert.ok(!searchSymbols('Pauli x').some(t => t.id === 'qm-pauli-y'));
  assert.ok(searchSymbols('\\Gamma').every(t => t.latex.includes('\\Gamma')));
  assert.ok(searchSymbols('\\gamma').every(t => t.latex.includes('\\gamma')));
  assert.ok(searchSymbols('量子力学').some(t => t.category === 'spin'));
});

test('favorites and a user formula survive saving and reopening the symbol library', () => {
  const storage = new MemoryStorage();
  const initial = loadSymbolPreferences(storage);
  const custom: SymbolTemplate = { id: 'custom-test', name: '我的矩阵元', category: 'custom', latex: String.raw`\langle n|\hat H|m\rangle`, preview: String.raw`\langle n|\hat H|m\rangle`, keywords: ['我的矩阵元'] };
  const data = { ...initial.data, favorites: ['ket', 'custom-test'], custom: [custom] };
  assert.ok(saveSymbolPreferences(data, initial.snapshot, storage).snapshot);
  assert.deepEqual(loadSymbolPreferences(storage).data, data);
  assert.ok(searchSymbols('我的矩阵元', [...SYMBOL_TEMPLATES, ...data.custom]).some(template => template.id === 'custom-test'));
});

test('damaged symbol data remains intact when loading or attempting to save', () => {
  const storage = new MemoryStorage();
  storage.value = '{broken';
  const initial = loadSymbolPreferences(storage);
  assert.ok(initial.warning);
  assert.ok(saveSymbolPreferences(emptySymbolPreferences(), initial.snapshot, storage).warning);
  assert.equal(storage.value, '{broken');
});

test('a stale library window cannot replace another window’s favorites', () => {
  const storage = new MemoryStorage();
  const first = loadSymbolPreferences(storage);
  const other = { ...first.data, favorites: ['matrix-element'] };
  const saved = saveSymbolPreferences(other, first.snapshot, storage);
  assert.ok(saved.snapshot);
  assert.ok(saveSymbolPreferences({ ...first.data, favorites: ['sum'] }, first.snapshot, storage).warning);
  assert.deepEqual(loadSymbolPreferences(storage).data.favorites, ['matrix-element']);
});

test('blocked storage produces an explicit warning instead of throwing away in-memory work', () => {
  const storage: SymbolStorage = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); } };
  assert.ok(loadSymbolPreferences(storage).warning);
  assert.ok(saveSymbolPreferences(emptySymbolPreferences(), null, storage).warning);
});
