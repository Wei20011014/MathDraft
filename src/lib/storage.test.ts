import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { createDraft, initialWorkspace, isDrawingAsset, loadWorkspace, saveWorkspace, validateWorkspace, WORKSPACE_STORAGE_KEY } from './storage.ts';
import { getLanguage, setLanguage } from './i18n.ts';
import type { DrawingAsset } from './drawing.ts';

class MemoryStorage {
  values = new Map<string, string>();
  getItem(key: string) { return this.values.get(key) ?? null; }
  setItem(key: string, value: string) { this.values.set(key, value); }
  removeItem(key: string) { this.values.delete(key); }
}

let storage: MemoryStorage;
beforeEach(() => {
  storage = new MemoryStorage();
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
});

test('examples start in English regardless of the interface, while new draft labels follow the UI', () => {
  const savedLanguage = getLanguage();
  try {
    setLanguage('zh', false);
    const saved = initialWorkspace();
    assert.equal(saveWorkspace(saved, null).status, 'saved');
    for (const [language, title, category] of [
      ['en', 'Untitled draft', 'My drafts'],
      ['de', 'Unbenannter Entwurf', 'Meine Entwürfe'],
      ['zh', '未命名草稿', '我的草稿'],
    ] as const) {
      setLanguage(language, false);
      const newDraft = createDraft();
      assert.equal(newDraft.title, title);
      assert.equal(newDraft.category, category);
      const examples = initialWorkspace();
      assert.equal(examples.drafts[0].category, 'Calculus');
      assert.ok(JSON.stringify(examples.drafts[1].content).includes('Rotation matrix'));
      assert.doesNotMatch(JSON.stringify(examples), /\p{Script=Han}/u);
      assert.equal(createDraft('我的公式').title, '我的公式');
      assert.deepEqual(loadWorkspace().workspace, saved);
    }
  } finally { setLanguage(savedLanguage, false); }
});

test('pristine legacy examples upgrade in place without replacing edits or changing the save baseline', () => {
  for (const language of ['zh', 'de'] as const) {
    const saved = initialWorkspace(language);
    const english = initialWorkspace();
    saved.activeId = saved.drafts[1].id;
    saved.drafts[1].equationNumbering = 'continuous';
    const math = saved.drafts[0].content.content!.find(node => node.type === 'mathBlock')!;
    math.attrs!.alignment = null;
    const snapshot = JSON.stringify(saved);
    storage.setItem(WORKSPACE_STORAGE_KEY, snapshot);
    const loaded = loadWorkspace();
    assert.equal(loaded.snapshot, snapshot);
    assert.equal(storage.getItem(WORKSPACE_STORAGE_KEY), snapshot);
    assert.equal(loaded.workspace.activeId, saved.activeId);
    assert.deepEqual(loaded.workspace.drafts, saved.drafts.map((draft, index) => ({
      ...draft, title: english.drafts[index].title, category: english.drafts[index].category,
      content: english.drafts[index].content,
    })));
    assert.equal(saveWorkspace(loaded.workspace, loaded.snapshot).status, 'saved');
    assert.deepEqual(loadWorkspace().workspace, loaded.workspace);
  }
});

test('renamed, edited, copied or deleted samples stay exactly as the user left them', () => {
  const saved = initialWorkspace('zh');
  saved.drafts.push({ ...structuredClone(saved.drafts[1]), id: 'copy' });
  saved.drafts[0].title += '（笔记）';
  const math = saved.drafts[1].content.content!.find(node => node.type === 'mathBlock')!;
  math.attrs!.latex += '+z';
  storage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(saved));
  assert.deepEqual(loadWorkspace().workspace, saved);
  saved.drafts.shift();
  saved.activeId = saved.drafts[0].id;
  saved.drafts[0].content.content!.push({ type: 'paragraph', content: [{ type: 'text', text: '我的说明' }] });
  storage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(saved));
  assert.deepEqual(loadWorkspace().workspace, saved);
});

test('equation numbering survives save and restore per draft, including older workspaces', () => {
  const workspace = initialWorkspace();
  assert.ok(validateWorkspace(workspace));
  workspace.drafts[0].equationNumbering = 'section';
  workspace.drafts[1].equationNumbering = 'continuous';
  assert.equal(saveWorkspace(workspace, null).status, 'saved');
  const restored = loadWorkspace().workspace;
  assert.equal(restored.drafts[0].equationNumbering, 'section');
  assert.equal(restored.drafts[1].equationNumbering, 'continuous');
  assert.equal(validateWorkspace({ ...restored, drafts: [{ ...restored.drafts[0], equationNumbering: 'other' }] }), false);
});

test('a stale window cannot overwrite a newer saved workspace, even before its storage event arrives', () => {
  const original = initialWorkspace();
  storage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(original));
  const windowA = loadWorkspace();
  const windowB = loadWorkspace();
  windowA.workspace.drafts[0].title = 'A 窗口的新推导';
  const savedA = saveWorkspace(windowA.workspace, windowA.snapshot);
  assert.equal(savedA.status, 'saved');

  windowB.workspace.drafts[0].title = 'B 窗口的旧分支';
  assert.deepEqual(saveWorkspace(windowB.workspace, windowB.snapshot), { status: 'conflict' });
  assert.equal(loadWorkspace().workspace.drafts[0].title, 'A 窗口的新推导');
});

test('successful writes advance the snapshot used by subsequent autosaves', () => {
  const loaded = loadWorkspace();
  assert.equal(loaded.snapshot, null);
  const first = saveWorkspace(loaded.workspace, loaded.snapshot);
  assert.equal(first.status, 'saved');
  if (first.status !== 'saved') return;
  loaded.workspace.drafts[0].title = '下一次修改';
  const second = saveWorkspace(loaded.workspace, first.snapshot);
  assert.equal(second.status, 'saved');
  assert.equal(loadWorkspace().workspace.drafts[0].title, '下一次修改');
});

test('removing saved data in another window is a conflict, not permission to restore stale data', () => {
  storage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(initialWorkspace()));
  const loaded = loadWorkspace();
  storage.removeItem(WORKSPACE_STORAGE_KEY);
  assert.deepEqual(saveWorkspace(loaded.workspace, loaded.snapshot), { status: 'conflict' });
  assert.equal(storage.getItem(WORKSPACE_STORAGE_KEY), null);
});

test('failed loading preserves the original bytes and explicit recovery can resume normal saving', () => {
  const damaged = '{"version":1,"drafts": unfinished';
  storage.setItem(WORKSPACE_STORAGE_KEY, damaged);
  const loaded = loadWorkspace();
  assert.ok(loaded.warning);
  assert.equal(loaded.snapshot, damaged);
  assert.equal(storage.getItem(WORKSPACE_STORAGE_KEY), damaged);

  const restored = initialWorkspace();
  restored.drafts[0].title = '从备份恢复的草稿';
  // An unknown baseline is never enough to authorize an automatic replacement.
  assert.deepEqual(saveWorkspace(restored, undefined), { status: 'conflict' });
  assert.equal(storage.getItem(WORKSPACE_STORAGE_KEY), damaged);
  const recovery = saveWorkspace(restored, loaded.snapshot, { overwrite: true });
  assert.equal(recovery.status, 'saved');
  if (recovery.status !== 'saved') return;
  assert.equal(loadWorkspace().warning, undefined);
  restored.drafts[0].title = '恢复后继续编辑';
  assert.equal(saveWorkspace(restored, recovery.snapshot).status, 'saved');
  assert.equal(loadWorkspace().workspace.drafts[0].title, '恢复后继续编辑');
});

test('an explicit overwrite chooses the current window without retaining a stale baseline', () => {
  storage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(initialWorkspace()));
  const local = loadWorkspace();
  const remote = initialWorkspace();
  remote.drafts[0].title = '另一个窗口';
  storage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(remote));
  local.workspace.drafts[0].title = '用户明确选择此版本';
  const result = saveWorkspace(local.workspace, local.snapshot, { overwrite: true });
  assert.equal(result.status, 'saved');
  assert.equal(loadWorkspace().workspace.drafts[0].title, '用户明确选择此版本');
});

test('quota failures and invalid workspaces leave the saved copy intact', () => {
  const original = JSON.stringify(initialWorkspace());
  storage.setItem(WORKSPACE_STORAGE_KEY, original);
  const loaded = loadWorkspace();
  loaded.workspace.drafts = [];
  assert.deepEqual(saveWorkspace(loaded.workspace, loaded.snapshot), { status: 'error' });
  assert.equal(storage.getItem(WORKSPACE_STORAGE_KEY), original);

  storage.setItem = () => { throw new Error('QuotaExceededError'); };
  assert.deepEqual(saveWorkspace(initialWorkspace(), original), { status: 'error' });
  assert.equal(storage.getItem(WORKSPACE_STORAGE_KEY), original);
});

test('unreadable storage exposes no baseline and a warning instead of enabling blind autosave', () => {
  storage.getItem = () => { throw new Error('SecurityError'); };
  const loaded = loadWorkspace();
  assert.equal(loaded.snapshot, undefined);
  assert.ok(loaded.warning);
  assert.deepEqual(saveWorkspace(loaded.workspace, loaded.snapshot), { status: 'conflict' });
  assert.equal(storage.values.size, 0);
});

const sketch: DrawingAsset = {
  id: 'saved-sketch-1',
  dataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',
  width: 1000, height: 600, caption: '位势示意图',
  drawing: { version: 1, width: 1000, height: 600, background: 'grid', strokes: [
    { tool: 'pen', color: '#286653', width: 3, points: [{ x: 10, y: 20 }, { x: 200, y: 300 }] },
  ] },
};

test('drawing backups retain both PNG and editable strokes without changing older drafts', () => {
  assert.ok(validateWorkspace(initialWorkspace()));
  const workspace = initialWorkspace();
  workspace.drafts[0].content.content!.push({ type: 'drawingImage', attrs: sketch });
  assert.ok(validateWorkspace(workspace));
  const result = saveWorkspace(workspace, null);
  assert.equal(result.status, 'saved');
  assert.deepEqual(loadWorkspace().workspace.drafts[0].content.content!.at(-1)?.attrs, sketch);
});

test('unsafe image payloads or malformed drawing metadata are rejected on backup import', () => {
  assert.ok(isDrawingAsset(sketch));
  for (const invalid of [
    { ...sketch, id: '../outside' },
    { ...sketch, dataUrl: 'data:image/svg+xml;base64,PHN2Zz4=' },
    { ...sketch, dataUrl: 'https://example.com/image.png' },
    { ...sketch, width: Infinity },
    { ...sketch, height: -1 },
    { ...sketch, caption: 'a'.repeat(1001) },
    { ...sketch, dataUrl: `data:image/png;base64,iVBORw0KGgo${'a'.repeat(3 * 1024 * 1024)}` },
    { ...sketch, drawing: { ...sketch.drawing, strokes: [{ tool: 'pen', color: '#000000', width: 3, points: [{ x: NaN, y: 0 }] }] } },
  ]) {
    assert.equal(isDrawingAsset(invalid), false);
    const workspace = initialWorkspace();
    workspace.drafts[0].content.content!.push({ type: 'drawingImage', attrs: invalid });
    assert.equal(validateWorkspace(workspace), false);
  }
});

test('one draft cannot contain the same image ID with conflicting PNG data', () => {
  const workspace = initialWorkspace();
  workspace.drafts[0].content.content!.push({ type: 'drawingImage', attrs: sketch },
    { type: 'drawingImage', attrs: { ...sketch, caption: '同图的另一个说明' } });
  assert.ok(validateWorkspace(workspace));
  const differentImage = { ...sketch, dataUrl: sketch.dataUrl.replace('CYII=', 'CYIA=') };
  assert.ok(isDrawingAsset(differentImage));
  workspace.drafts[0].content.content!.at(-1)!.attrs = differentImage;
  assert.equal(validateWorkspace(workspace), false);
  workspace.drafts[0].content.content!.pop();
  workspace.drafts[1].content.content!.push({ type: 'drawingImage', attrs: differentImage });
  assert.ok(validateWorkspace(workspace), 'IDs are scoped to each exported draft');
});
