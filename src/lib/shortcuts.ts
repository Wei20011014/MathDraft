import { t } from './i18n.ts';
import { symbolName } from './symbolNames.ts';
import { LEGACY_SCRIPT_TEMPLATES, SYMBOL_TEMPLATES } from './dockCatalog.ts';
import { browserStorage } from './browserStorage.ts';

export interface ShortcutChord {
  key: string;
  ctrl: boolean;
  meta: boolean;
  alt: boolean;
  shift: boolean;
}

export type ShortcutAction =
  | { type: 'fraction' }
  | { type: 'superscript' }
  | { type: 'subscript' }
  | { type: 'insertLatex'; latex: string; symbolId?: string };

export interface ShortcutBinding {
  id: string;
  name: string;
  enabled: boolean;
  chord: ShortcutChord;
  action: ShortcutAction;
}

export interface ShortcutPreferences { version: 1; bindings: ShortcutBinding[] }
export interface ShortcutStorage { getItem(key: string): string | null; setItem(key: string, value: string): void }
export interface ShortcutKeyboardEvent {
  key: string;
  code?: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  isComposing?: boolean;
}
export interface ShortcutIssue { code: 'format' | 'reserved' | 'conflict'; message: string; bindingId?: string }
export const SHORTCUT_STORAGE_KEY = 'mathdraft.formula-shortcuts.v1';
export const MAX_SHORTCUT_BINDINGS = 80;

export const DEFAULT_SHORTCUT_PREFERENCES: ShortcutPreferences = {
  version: 1,
  bindings: [
    { id: 'fraction', name: '分数', enabled: true, chord: { key: 'F', ctrl: true, meta: false, alt: false, shift: false }, action: { type: 'fraction' } },
    { id: 'superscript', name: '上标', enabled: true, chord: { key: 'H', ctrl: true, meta: false, alt: false, shift: false }, action: { type: 'superscript' } },
    { id: 'subscript', name: '下标', enabled: true, chord: { key: 'L', ctrl: true, meta: false, alt: false, shift: false }, action: { type: 'subscript' } },
  ],
};

// Persist original labels for built-ins so language changes never rewrite a binding.
export function displayShortcutName({ name, action }: ShortcutBinding): string {
  if (action.type === 'insertLatex') {
    const template = action.symbolId && SYMBOL_TEMPLATES.find(item => item.id === action.symbolId);
    return template && template.name === name ? symbolName(name) : name;
  }
  if (action.type === 'fraction' && name === '分数') return t('分数', 'Fraction', 'Bruch');
  return symbolName(name);
}

export function createDefaultShortcutPreferences(): ShortcutPreferences {
  return { version: 1, bindings: DEFAULT_SHORTCUT_PREFERENCES.bindings.map(binding => ({ ...binding, chord: { ...binding.chord }, action: { ...binding.action } })) };
}

function validChord(chord: unknown): chord is ShortcutChord {
  if (!chord || typeof chord !== 'object') return false;
  const c = chord as ShortcutChord;
  return typeof c.key === 'string' && /^[A-Z0-9]$/.test(c.key)
    && ['ctrl', 'meta', 'alt', 'shift'].every(key => typeof c[key as keyof ShortcutChord] === 'boolean')
    && (c.ctrl || c.meta || c.alt || c.shift);
}

function validAction(value: unknown): value is ShortcutAction {
  if (!value || typeof value !== 'object') return false;
  const action = value as ShortcutAction;
  if (['fraction', 'superscript', 'subscript'].includes(action.type)) return true;
  return action.type === 'insertLatex' && typeof action.latex === 'string' && action.latex.trim().length > 0 && action.latex.length <= 20_000
    && (action.symbolId === undefined || (typeof action.symbolId === 'string' && action.symbolId.length <= 100));
}

export function shortcutChordId(chord: ShortcutChord): string {
  return `${Number(chord.ctrl)}${Number(chord.meta)}${Number(chord.alt)}${Number(chord.shift)}:${chord.key}`;
}

export function formatShortcutChord(chord: ShortcutChord): string {
  return [chord.ctrl && 'Ctrl', chord.meta && '⌘ Command', chord.alt && 'Alt / Option', chord.shift && 'Shift', chord.key].filter(Boolean).join(' + ');
}

/** Use the printed letter; code is a fallback for Shift+digits and Option-modified keys. */
export function keyboardEventToChord(event: ShortcutKeyboardEvent): ShortcutChord | null {
  if (event.isComposing || event.key === 'Process') return null;
  let key = event.key.toUpperCase();
  if (!/^[A-Z0-9]$/.test(key)) {
    const code = /^(?:Key([A-Z])|Digit([0-9]))$/.exec(event.code ?? '');
    if (!code) return null;
    key = code[1] ?? code[2];
  }
  const chord = { key, ctrl: event.ctrlKey, meta: event.metaKey, alt: event.altKey, shift: event.shiftKey };
  return validChord(chord) ? chord : null;
}

export function reservedShortcutReason(chord: ShortcutChord): string | null {
  // Preserve editor clipboard, selection, history and save shortcuts, with or without Shift.
  if ((chord.ctrl || chord.meta) && !chord.alt && /^[CVXAZYS]$/.test(chord.key)) {
    return t('此组合保留给复制、粘贴、剪切、全选、撤销、重做或保存。', 'This shortcut is reserved for copying, pasting, cutting, selecting all, undoing, redoing or saving.', 'Dieses Kürzel ist für Kopieren, Einfügen, Ausschneiden, Alles auswählen, Rückgängig, Wiederholen oder Speichern reserviert.');
  }
  if ((chord.ctrl || chord.meta) && !chord.alt && chord.shift && /^[ML]$/.test(chord.key)) {
    return t('此组合保留给草稿本的公式插入或 LaTeX 面板。', 'This shortcut is reserved for inserting equations or opening the LaTeX panel.', 'Dieses Kürzel ist für das Einfügen von Formeln oder das Öffnen des LaTeX-Bereichs reserviert.');
  }
  return null;
}

export function validateShortcutPreferences(value: unknown): { valid: boolean; issues: ShortcutIssue[] } {
  const format = (message = t('快捷键配置格式异常。', 'Invalid shortcut settings.', 'Die Einstellungen für Tastenkürzel sind ungültig.')): { valid: false; issues: ShortcutIssue[] } => ({ valid: false, issues: [{ code: 'format', message }] });
  if (!value || typeof value !== 'object') return format();
  const prefs = value as ShortcutPreferences;
  if (prefs.version !== 1 || !Array.isArray(prefs.bindings) || prefs.bindings.length > MAX_SHORTCUT_BINDINGS) return format(t(
    `快捷键配置须为版本 1，且最多包含 ${MAX_SHORTCUT_BINDINGS} 个绑定。`,
    `Use shortcut format version 1 with up to ${MAX_SHORTCUT_BINDINGS} shortcuts.`,
    `Verwenden Sie Formatversion 1 mit höchstens ${MAX_SHORTCUT_BINDINGS} Tastenkürzeln.`,
  ));
  const ids = new Set<string>();
  const active = new Map<string, ShortcutBinding>();
  const issues: ShortcutIssue[] = [];
  for (const binding of prefs.bindings) {
    if (!binding || typeof binding !== 'object' || typeof binding.id !== 'string' || !binding.id.trim() || binding.id.length > 100
      || ids.has(binding.id) || typeof binding.name !== 'string' || !binding.name.trim() || binding.name.length > 60
      || typeof binding.enabled !== 'boolean' || !validChord(binding.chord) || !validAction(binding.action)) return format();
    ids.add(binding.id);
    if (!binding.enabled) continue;
    const reserved = reservedShortcutReason(binding.chord);
    if (reserved) issues.push({ code: 'reserved', bindingId: binding.id, message: `${formatShortcutChord(binding.chord)}${t('：', ' · ', ' · ')}${reserved}` });
    const chordId = shortcutChordId(binding.chord);
    const existing = active.get(chordId);
    if (existing) {
      const first = displayShortcutName(existing);
      const second = displayShortcutName(binding);
      const key = formatShortcutChord(binding.chord);
      issues.push({ code: 'conflict', bindingId: binding.id, message: t(
        `${key} 在“${first}”和“${second}”之间冲突，请换一个组合或先禁用其中一个绑定。`,
        `${key} is assigned to both “${first}” and “${second}”. Choose a different shortcut or disable one of them.`,
        `${key} ist „${first}“ und „${second}“ zugewiesen. Wählen Sie ein anderes Tastenkürzel oder deaktivieren Sie eine der Zuordnungen.`,
      ) });
    } else active.set(chordId, binding);
  }
  return { valid: issues.length === 0, issues };
}

/** Only mathematical input consumes bindings. Command is never substituted for Control. */
export function matchFormulaShortcut(
  event: ShortcutKeyboardEvent,
  preferences: ShortcutPreferences,
  context: { mode?: string; isComposing?: boolean },
): ShortcutAction | null {
  if (context.mode !== 'math' || context.isComposing || event.isComposing) return null;
  const chord = keyboardEventToChord(event);
  if (!chord || reservedShortcutReason(chord)) return null;
  return preferences.bindings.find(binding => binding.enabled && shortcutChordId(binding.chord) === shortcutChordId(chord))?.action ?? null;
}

export function loadShortcutPreferences(storage?: ShortcutStorage): { data: ShortcutPreferences; snapshot: string | null | undefined; warning?: string } {
  let snapshot: string | null | undefined;
  try {
    const target = storage ?? browserStorage;
    snapshot = target.getItem(SHORTCUT_STORAGE_KEY);
    if (snapshot === null) return { data: createDefaultShortcutPreferences(), snapshot };
    const data: unknown = JSON.parse(snapshot);
    if (!validateShortcutPreferences(data).valid) throw new Error('Invalid shortcut preferences');
    const preferences = data as ShortcutPreferences;
    for (const { action } of preferences.bindings) {
      if (action.type !== 'insertLatex' || !action.symbolId) continue;
      const updated = LEGACY_SCRIPT_TEMPLATES.get(action.symbolId);
      if (updated && action.latex === 'x' + updated.latex.slice(2)) {
        action.latex = updated.latex;
        action.symbolId = updated.id;
      }
    }
    return { data: preferences, snapshot };
  } catch {
    return { data: createDefaultShortcutPreferences(), snapshot, warning: t('无法读取本地快捷键配置，暂用默认配置。原数据未被覆盖；请重新读取后再修改。', 'Could not read local shortcuts. Defaults are in use. Your data is unchanged. Reload before editing.', 'Die lokalen Tastenkürzel konnten nicht geladen werden. Die Standardkürzel sind aktiv. Ihre Daten bleiben erhalten. Laden Sie die Einstellungen vor dem Bearbeiten erneut.') };
  }
}

export function saveShortcutPreferences(
  data: ShortcutPreferences,
  expectedSnapshot: string | null | undefined,
  storage?: ShortcutStorage,
): { snapshot?: string; warning?: string } {
  const validation = validateShortcutPreferences(data);
  if (!validation.valid) return { warning: validation.issues[0]?.message ?? t('快捷键配置格式异常，未保存。', 'Invalid shortcut settings. Changes were not saved.', 'Ungültige Einstellungen. Änderungen wurden nicht gespeichert.') };
  try {
    const target = storage ?? browserStorage;
    if (expectedSnapshot === undefined) return { warning: t('尚未成功读取本地快捷键配置，未保存。请重新读取后重试。', 'Could not load local shortcuts. Reload and try saving again.', 'Die lokalen Tastenkürzel konnten nicht geladen werden. Laden Sie sie erneut und speichern Sie noch einmal.') };
    if (target.getItem(SHORTCUT_STORAGE_KEY) !== expectedSnapshot) return { warning: t('快捷键已在其他窗口变化，本次修改未保存。请重新读取最新配置后再修改。', 'Shortcuts changed in another window. Changes were not saved. Reload before editing.', 'Die Tastenkürzel wurden in einem anderen Fenster geändert. Ihre Änderungen wurden nicht gespeichert. Laden Sie die Einstellungen vor dem Bearbeiten erneut.') };
    if (expectedSnapshot !== null) {
      try {
        if (!validateShortcutPreferences(JSON.parse(expectedSnapshot)).valid) return { warning: t('本地快捷键配置格式异常，原数据未被覆盖。', 'Invalid local shortcut settings. Your data is unchanged.', 'Die lokalen Einstellungen sind ungültig. Ihre Daten bleiben erhalten.') };
      } catch { return { warning: t('本地快捷键配置格式异常，原数据未被覆盖。', 'Invalid local shortcut settings. Your data is unchanged.', 'Die lokalen Einstellungen sind ungültig. Ihre Daten bleiben erhalten.') }; }
    }
    const snapshot = JSON.stringify(data);
    target.setItem(SHORTCUT_STORAGE_KEY, snapshot);
    return { snapshot };
  } catch { return { warning: t('快捷键保存失败，本次修改未生效。请检查浏览器存储权限或可用空间后重试。', 'Could not save your shortcuts. Check browser storage permissions and free space, then try again.', 'Die Tastenkürzel konnten nicht gespeichert werden. Überprüfen Sie die Speicherberechtigungen im Browser und den verfügbaren Speicherplatz.') }; }
}
