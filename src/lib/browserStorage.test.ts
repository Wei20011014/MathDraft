import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { browserStorage, enableAccountStorage, readStorageChange } from './browserStorage.ts'
import { DRAWING_CACHE_KEY } from './drawing.ts'
import { loadWorkspace, saveWorkspace, WORKSPACE_STORAGE_KEY } from './storage.ts'
import { loadShortcutPreferences, saveShortcutPreferences, SHORTCUT_STORAGE_KEY } from './shortcuts.ts'
import { loadSymbolPreferences, saveSymbolPreferences, SYMBOL_STORAGE_KEY } from './symbols.ts'

class MemoryStorage {
  values = new Map<string, string>()
  getItem(key: string) { return this.values.get(key) ?? null }
  setItem(key: string, value: string) { this.values.set(key, value) }
  removeItem(key: string) { this.values.delete(key) }
}

let disk: MemoryStorage
const key = new Uint8Array(32).fill(17)
const changed = (key: string | null, newValue: string | null) => readStorageChange({ key, newValue } as StorageEvent)

beforeEach(() => {
  disk = new MemoryStorage()
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: disk })
  enableAccountStorage(key)
})

test('large Unicode and LaTeX snapshots use fresh nonces and round-trip in storage events', () => {
  const source = JSON.stringify({ text: '推导 🧮 \\frac{\\hbar}{2} \\in \\mathbb R\n'.repeat(16000) })
  const callerKey = key.slice()
  enableAccountStorage(callerKey)
  callerKey.fill(0)
  browserStorage.setItem(DRAWING_CACHE_KEY, source)
  const first = disk.getItem(DRAWING_CACHE_KEY)!
  assert.ok(first.startsWith('enc:v1:') && !first.includes('推导'))
  enableAccountStorage(key)
  assert.equal(browserStorage.getItem(DRAWING_CACHE_KEY), source)
  browserStorage.setItem(DRAWING_CACHE_KEY, source)
  assert.ok(first !== disk.getItem(DRAWING_CACHE_KEY))
  assert.equal(changed(DRAWING_CACHE_KEY, first), source)
  browserStorage.removeItem(DRAWING_CACHE_KEY)
  assert.equal(disk.getItem(DRAWING_CACHE_KEY), null)
  assert.equal(changed(DRAWING_CACHE_KEY, null), null)
  assert.equal(changed(null, null), null)
})

test('wrong keys, modified data, plaintext and swapping ciphertext between keys fail closed', () => {
  const name = WORKSPACE_STORAGE_KEY
  const data = JSON.stringify(loadWorkspace().workspace)
  browserStorage.setItem(name, data)
  const raw = disk.getItem(name)!
  assert.throws(() => enableAccountStorage(new Uint8Array(31)))
  assert.equal(changed(SYMBOL_STORAGE_KEY, raw), undefined)
  enableAccountStorage(new Uint8Array(32).fill(18))
  assert.throws(() => browserStorage.getItem(name))
  assert.equal(changed(name, raw), undefined)
  enableAccountStorage(key)
  const corrupt = raw.slice(0, 60) + (raw[60] === 'A' ? 'B' : 'A') + raw.slice(61)
  for (const bad of [data, corrupt, raw.slice(0, -4), raw + ' ', 'enc:v1:!', 'enc:v1:']) {
    disk.setItem(name, bad)
    assert.throws(() => browserStorage.getItem(name))
    assert.equal(changed(name, bad), undefined)
    const loaded = loadWorkspace()
    assert.ok(loaded.warning)
    assert.equal(loaded.snapshot, undefined)
    assert.equal(saveWorkspace(loaded.workspace, loaded.snapshot).status, 'conflict')
    assert.equal(disk.getItem(name), bad)
  }
})

test('two account windows still compare decrypted snapshots before saving', () => {
  const initial = loadWorkspace()
  assert.equal(saveWorkspace(initial.workspace, null).status, 'saved')
  const first = loadWorkspace()
  const stale = loadWorkspace()
  first.workspace.drafts[0].title = '量子场论'
  const result = saveWorkspace(first.workspace, first.snapshot)
  assert.equal(result.status, 'saved')
  assert.equal(changed(WORKSPACE_STORAGE_KEY, disk.getItem(WORKSPACE_STORAGE_KEY)), result.snapshot)
  assert.equal(saveWorkspace(stale.workspace, stale.snapshot).status, 'conflict')
  assert.equal(loadWorkspace().workspace.drafts[0].title, '量子场论')
  assert.equal(saveWorkspace(first.workspace, result.snapshot).status, 'saved')
})

test('symbols and shortcuts encrypt by default without wrapping explicitly supplied stores', () => {
  const shortcuts = loadShortcutPreferences().data
  const symbols = loadSymbolPreferences().data
  symbols.favorites.push('matrix-element')
  assert.ok(saveShortcutPreferences(shortcuts, null).snapshot)
  assert.ok(saveSymbolPreferences(symbols, null).snapshot)
  for (const name of [SHORTCUT_STORAGE_KEY, SYMBOL_STORAGE_KEY]) assert.ok(disk.getItem(name)?.startsWith('enc:v1:'))
  assert.deepEqual(loadShortcutPreferences().data, shortcuts)
  assert.deepEqual(loadSymbolPreferences().data, symbols)
  const custom = new MemoryStorage()
  saveShortcutPreferences(shortcuts, null, custom)
  saveSymbolPreferences(symbols, null, custom)
  assert.equal(custom.getItem(SHORTCUT_STORAGE_KEY), JSON.stringify(shortcuts))
  assert.equal(custom.getItem(SYMBOL_STORAGE_KEY), JSON.stringify(symbols))
  assert.deepEqual(loadShortcutPreferences(custom).data, shortcuts)
  assert.deepEqual(loadSymbolPreferences(custom).data, symbols)
})
