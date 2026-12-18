import assert from 'node:assert/strict';
import test from 'node:test';
import { SYMBOL_TEMPLATES } from './symbols.ts';
import { setLanguage } from './i18n.ts';
import {
  SHORTCUT_STORAGE_KEY, createDefaultShortcutPreferences, formatShortcutChord,
  keyboardEventToChord, loadShortcutPreferences, matchFormulaShortcut,
  saveShortcutPreferences, validateShortcutPreferences,
  type ShortcutKeyboardEvent, type ShortcutStorage,
} from './shortcuts.ts';

setLanguage('zh', false);

const event = (key: string, patch: Partial<ShortcutKeyboardEvent> = {}): ShortcutKeyboardEvent => ({ key, ctrlKey: true, metaKey: false, altKey: false, shiftKey: false, ...patch });
const math = { mode: 'math' };
class MemoryStorage implements ShortcutStorage {
  value: string | null = null;
  getItem(key: string) { assert.equal(key, SHORTCUT_STORAGE_KEY); return this.value; }
  setItem(key: string, value: string) { assert.equal(key, SHORTCUT_STORAGE_KEY); this.value = value; }
}

test('default fraction and script keys emit semantic actions rather than inserting a fixed base', () => {
  const preferences = createDefaultShortcutPreferences();
  assert.equal(validateShortcutPreferences(preferences).valid, true);
  assert.deepEqual(matchFormulaShortcut(event('f'), preferences, math), { type: 'fraction' });
  assert.deepEqual(matchFormulaShortcut(event('h'), preferences, math), { type: 'superscript' });
  assert.deepEqual(matchFormulaShortcut(event('l'), preferences, math), { type: 'subscript' });
  preferences.bindings[0].enabled = false;
  assert.equal(matchFormulaShortcut(event('f'), preferences, math), null);
  assert.equal(createDefaultShortcutPreferences().bindings[0].enabled, true, 'Defaults must not share mutable binding objects with a loaded configuration');
});

test('only math input consumes shortcuts and composing text is left alone', () => {
  const preferences = createDefaultShortcutPreferences();
  for (const mode of ['text', 'latex', 'command', undefined]) assert.equal(matchFormulaShortcut(event('f'), preferences, { mode }), null);
  assert.equal(matchFormulaShortcut(event('f', { isComposing: true }), preferences, math), null);
  assert.equal(matchFormulaShortcut(event('f'), preferences, { ...math, isComposing: true }), null);
  assert.equal(matchFormulaShortcut(event('Process', { code: 'KeyF' }), preferences, math), null);
});

test('Control and Command are distinct and every modifier must match exactly', () => {
  const preferences = createDefaultShortcutPreferences();
  assert.equal(matchFormulaShortcut(event('f', { ctrlKey: false, metaKey: true }), preferences, math), null);
  assert.equal(matchFormulaShortcut(event('f', { shiftKey: true }), preferences, math), null);
  assert.equal(matchFormulaShortcut(event('f', { metaKey: true }), preferences, math), null);
  assert.equal(matchFormulaShortcut(event('f', { altKey: true }), preferences, math), null);
  preferences.bindings[0].chord = { key: 'F', ctrl: false, meta: true, alt: false, shift: false };
  assert.deepEqual(matchFormulaShortcut(event('f', { ctrlKey: false, metaKey: true }), preferences, math), { type: 'fraction' });
  assert.equal(matchFormulaShortcut(event('f'), preferences, math), null);
  assert.match(formatShortcutChord(preferences.bindings[0].chord), /Command/);
  assert.match(formatShortcutChord(createDefaultShortcutPreferences().bindings[0].chord), /Ctrl/);
});

test('capture supports letters, shifted digits and Option keys without accepting plain typing', () => {
  assert.equal(keyboardEventToChord(event('f'))?.key, 'F');
  assert.equal(keyboardEventToChord(event('!', { code: 'Digit1', shiftKey: true }))?.key, '1');
  assert.equal(keyboardEventToChord(event('∑', { code: 'KeyW', ctrlKey: false, altKey: true }))?.key, 'W');
  assert.equal(keyboardEventToChord(event('Dead', { code: 'KeyE', ctrlKey: false, altKey: true }))?.key, 'E');
  assert.equal(keyboardEventToChord(event('f', { ctrlKey: false })), null);
  assert.equal(keyboardEventToChord(event('Control', { code: 'ControlLeft' })), null);
  assert.equal(keyboardEventToChord(event('Escape')), null);
});

test('active conflicts and preserved editing/app shortcuts are rejected while default F/H/L are allowed', () => {
  const preferences = createDefaultShortcutPreferences();
  preferences.bindings[1].chord = { ...preferences.bindings[0].chord };
  assert.equal(validateShortcutPreferences(preferences).issues[0]?.code, 'conflict');
  preferences.bindings[1].enabled = false;
  assert.equal(validateShortcutPreferences(preferences).valid, true);
  for (const key of ['C', 'V', 'X', 'A', 'Z', 'Y', 'S']) {
    for (const shift of [false, true]) {
      preferences.bindings[0].chord = { key, ctrl: true, meta: false, alt: false, shift };
      assert.equal(validateShortcutPreferences(preferences).issues[0]?.code, 'reserved');
      assert.equal(matchFormulaShortcut(event(key, { shiftKey: shift }), preferences, math), null);
      preferences.bindings[0].chord = { key, ctrl: false, meta: true, alt: false, shift };
      assert.equal(validateShortcutPreferences(preferences).issues[0]?.code, 'reserved');
    }
  }
  for (const key of ['M', 'L']) {
    preferences.bindings[0].chord = { key, ctrl: false, meta: true, alt: false, shift: true };
    assert.equal(validateShortcutPreferences(preferences).issues[0]?.code, 'reserved');
  }
  assert.equal(validateShortcutPreferences(createDefaultShortcutPreferences()).valid, true);
});

test('changing fraction to Ctrl+H reports both conflicting actions regardless of their array order', () => {
  const preferences = createDefaultShortcutPreferences();
  preferences.bindings[0].chord.key = 'H';
  for (const bindings of [preferences.bindings, [...preferences.bindings].reverse()]) {
    const issue = validateShortcutPreferences({ ...preferences, bindings }).issues.find(item => item.code === 'conflict');
    assert.ok(issue);
    assert.match(issue.message, /Ctrl \+ H/);
    assert.match(issue.message, /“分数”/);
    assert.match(issue.message, /“上标”/);
    assert.match(issue.message, /之间冲突/);
  }
});

test('a standard Dirac template can be bound, saved and matched after reload', () => {
  const storage = new MemoryStorage();
  const initial = loadShortcutPreferences(storage);
  const template = SYMBOL_TEMPLATES.find(item => item.id === 'matrix-element')!;
  initial.data.bindings.push({ id: 'custom-dirac', name: template.name, enabled: true,
    chord: { key: 'D', ctrl: true, meta: false, alt: false, shift: true },
    action: { type: 'insertLatex', latex: template.latex, symbolId: template.id } });
  assert.ok(saveShortcutPreferences(initial.data, initial.snapshot, storage).snapshot);
  const loaded = loadShortcutPreferences(storage);
  assert.deepEqual(loaded.data, initial.data);
  assert.deepEqual(matchFormulaShortcut(event('D', { shiftKey: true }), loaded.data, math), { type: 'insertLatex', latex: template.latex, symbolId: template.id });
});

test('corrupt, malformed or conflicting stored configuration is preserved on read and write', () => {
  const invalidChord = createDefaultShortcutPreferences();
  invalidChord.bindings[0].chord.key = 'Escape';
  const conflicting = createDefaultShortcutPreferences();
  conflicting.bindings[0].chord.key = 'H';
  const wrongAction = { version: 1, bindings: [{ ...createDefaultShortcutPreferences().bindings[0], action: { type: 'runCode', code: 'x' } }] };
  for (const original of ['{broken', '{"version":2,"bindings":[]}', JSON.stringify(invalidChord), JSON.stringify(conflicting), JSON.stringify(wrongAction)]) {
    const storage = new MemoryStorage();
    storage.value = original;
    const loaded = loadShortcutPreferences(storage);
    assert.ok(loaded.warning);
    assert.deepEqual(loaded.data, createDefaultShortcutPreferences());
    assert.ok(saveShortcutPreferences(loaded.data, loaded.snapshot, storage).warning);
    assert.equal(storage.value, original);
  }
});

test('old exponent buttons keep their shortcut with an empty base, literal custom x remains intact', () => {
  const storage = new MemoryStorage();
  const data = createDefaultShortcutPreferences();
  data.bindings[0].action = { type: 'insertLatex', symbolId: 'dock-1ikd1nh', latex: 'x^{#?}' };
  data.bindings[1].action = { type: 'insertLatex', symbolId: 'custom-power', latex: 'x^{#?}' };
  storage.value = JSON.stringify(data);
  const loaded = loadShortcutPreferences(storage);
  assert.deepEqual(loaded.data.bindings[0].action, { type: 'insertLatex', symbolId: 'power', latex: '#?^{#?}' });
  assert.deepEqual(loaded.data.bindings[1].action, data.bindings[1].action);
  assert.equal(loaded.snapshot, JSON.stringify(data));
});

test('a stale window cannot replace another window’s shortcut changes', () => {
  const storage = new MemoryStorage();
  const first = loadShortcutPreferences(storage);
  const other = createDefaultShortcutPreferences();
  other.bindings[0].chord.key = 'D';
  const saved = saveShortcutPreferences(other, first.snapshot, storage);
  assert.ok(saved.snapshot);
  assert.ok(saveShortcutPreferences(first.data, first.snapshot, storage).warning);
  assert.equal(loadShortcutPreferences(storage).data.bindings[0].chord.key, 'D');
});

test('unreadable storage and failed saves report errors without claiming a successful snapshot', () => {
  const denied: ShortcutStorage = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); } };
  const loaded = loadShortcutPreferences(denied);
  assert.ok(loaded.warning);
  assert.equal(loaded.snapshot, undefined);
  assert.ok(saveShortcutPreferences(loaded.data, loaded.snapshot, denied).warning);
  const full: ShortcutStorage = { getItem: () => null, setItem: () => { throw new Error('quota exceeded'); } };
  const failed = saveShortcutPreferences(createDefaultShortcutPreferences(), null, full);
  assert.ok(failed.warning);
  assert.equal(failed.snapshot, undefined);
});
