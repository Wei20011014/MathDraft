import { t } from '../lib/i18n';
import { symbolName } from '../lib/symbolNames';
import { useLanguage } from './LanguageSwitcher';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Check, Keyboard, Pencil, Plus, RotateCcw, Trash2, X } from 'lucide-react';
import { SYMBOL_CATEGORIES, SYMBOL_TEMPLATES, type SymbolTemplate } from '../lib/symbols';
import { MATRIX_CHOICES } from '../lib/dockCatalog';
import { readStorageChange } from '../lib/browserStorage';
import {
  DEFAULT_SHORTCUT_PREFERENCES, SHORTCUT_STORAGE_KEY, createDefaultShortcutPreferences,
  displayShortcutName, formatShortcutChord, keyboardEventToChord, loadShortcutPreferences,
  reservedShortcutReason, saveShortcutPreferences, validateShortcutPreferences,
  type ShortcutBinding, type ShortcutChord, type ShortcutPreferences,
} from '../lib/shortcuts';
import './shortcut-settings.css';

export interface ShortcutSettingsProps {
  value: ShortcutPreferences;
  onChange: (value: ShortcutPreferences) => void;
  onNotify?: (message: string) => void;
  initialTemplate?: SymbolTemplate;
}

function KeyCapture({ chord, name, onCapture, disabled, initialFocus }: {
  chord: ShortcutChord | null;
  name: string;
  onCapture: (chord: ShortcutChord) => boolean;
  disabled?: boolean;
  initialFocus?: boolean;
}) {
  const [recording, setRecording] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!initialFocus) return;
    // Let the modal establish its focus trap before focusing the requested shortcut.
    const frame = requestAnimationFrame(() => button.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [initialFocus]);
  function capture(event: KeyboardEvent<HTMLButtonElement>) {
    if (!recording) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.key === 'Escape') { setRecording(false); return; }
    const candidate = keyboardEventToChord(event.nativeEvent);
    if (candidate && onCapture(candidate)) setRecording(false);
  }
  const hint = recording
    ? t(`正在录制${name}按键`, `Recording shortcut for ${name}`, `Tastenkürzel für „${name}“ aufnehmen`)
    : t(`修改${name}按键`, `Change shortcut for ${name}`, `Tastenkürzel für „${name}“ ändern`);
  return <button type="button" ref={button} className={`shortcut-key ${recording ? 'is-recording' : ''}`}
    disabled={disabled} aria-label={hint + (chord ? t('，当前为 ', ', currently ', ', derzeit ') + formatShortcutChord(chord) : '')}
    aria-pressed={recording} onClick={event => { event.currentTarget.focus(); setRecording(!recording); }}
    onKeyDownCapture={capture} onBlur={() => setRecording(false)}>
    <Keyboard size={14} />
    <span>{recording ? t('按下新组合… Esc 取消', 'Press keys… Esc to cancel', 'Tasten drücken… Esc zum Abbrechen') : chord ? formatShortcutChord(chord) : t('点击录制按键', 'Record shortcut', 'Kürzel aufnehmen')}</span>
  </button>;
}

function describeBinding(binding: ShortcutBinding): string {
  switch (binding.action.type) {
    case 'fraction': return t('将选中内容或左侧项放入分子', 'Use the selection or previous term as the numerator', 'Auswahl oder linken Term als Zähler verwenden');
    case 'superscript': return t('在当前基底后输入上标', 'Add a superscript to the current base', 'Hochstellung an der aktuellen Basis');
    case 'subscript': return t('在当前基底后输入下标', 'Add a subscript to the current base', 'Tiefstellung an der aktuellen Basis');
    case 'insertLatex': return binding.action.symbolId ? t('插入符号模板', 'Insert a symbol template', 'Symbolvorlage einfügen') : t('插入自定义 LaTeX', 'Insert custom LaTeX', 'Eigenes LaTeX einfügen');
  }
}

export function findTemplateBinding(bindings: ShortcutBinding[], template: SymbolTemplate) {
  // Keep the built-in actions intact. They operate on the current selection
  // or base, whereas a plain TeX template would insert a literal expression.
  const actionId = template.latex === '#?^{#?}' ? 'superscript'
    : template.latex === '#?_{#?}' ? 'subscript' : template.id;
  const matches = bindings.filter(({ action }) => action.type === 'insertLatex'
    ? action.symbolId === template.id || action.latex === template.latex
    : action.type === actionId);
  return matches.find(binding => binding.enabled) ?? matches[0];
}

export default function ShortcutSettings({ value, onChange, onNotify, initialTemplate }: ShortcutSettingsProps) {
  useLanguage();
  // The disk snapshot and the data must be read together. A stale parent value must
  // never acquire a fresh snapshot and replace settings changed in another window.
  const [initial] = useState(loadShortcutPreferences);
  const [preferences, setPreferences] = useState(initial.data);
  const current = useRef(initial.data);
  const snapshot = useRef(initial.snapshot);
  const [warning, setWarning] = useState(initial.warning ?? '');
  const [blocked, setBlocked] = useState(Boolean(initial.warning));
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const callbacks = useRef({ onChange, onNotify });
  callbacks.current = { onChange, onNotify };
  const parentInitial = useRef(value);
  const [target] = useState(() => initialTemplate && findTemplateBinding(initial.data.bindings, initialTemplate));
  const [showForm, setShowForm] = useState(Boolean(initialTemplate && !target));
  const [editingId, setEditingId] = useState<string | null>(null);
  const [source, setSource] = useState(() => !initialTemplate ? 'sum'
    : SYMBOL_TEMPLATES.find(item => item.id === initialTemplate.id && item.latex === initialTemplate.latex)?.id ?? 'custom');
  const [name, setName] = useState(initialTemplate?.name ?? '求和');
  const [latex, setLatex] = useState(initialTemplate?.latex ?? '');
  const [newChord, setNewChord] = useState<ShortcutChord | null>(null);
  const sourceTemplate = SYMBOL_TEMPLATES.find(item => item.id === source);
  const displayedName = sourceTemplate?.name === name ? symbolName(name) : name;
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    if (JSON.stringify(parentInitial.current) !== JSON.stringify(initial.data)) callbacks.current.onChange(initial.data);
    if (initial.warning) callbacks.current.onNotify?.(initial.warning);
    function changed(event: StorageEvent) {
      if (event.key !== SHORTCUT_STORAGE_KEY && event.key !== null) return;
      if (event.key === SHORTCUT_STORAGE_KEY && readStorageChange(event) === snapshot.current) return;
      setBlocked(true);
      setWarning(t('快捷键已在其他窗口变化。请重新读取最新配置后再修改。', 'Shortcuts changed in another window. Reload before editing.', 'Die Tastenkürzel wurden in einem anderen Fenster geändert. Laden Sie die Einstellungen vor dem Bearbeiten erneut.'));
    }
    window.addEventListener('storage', changed);
    return () => window.removeEventListener('storage', changed);
  }, [initial]);

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(''), 2600);
    return () => clearTimeout(timer);
  }, [message]);

  function commit(next: ShortcutPreferences, success = t('快捷键已保存', 'Shortcuts saved', 'Tastenkürzel gespeichert')) {
    const validation = validateShortcutPreferences(next);
    if (!validation.valid) { setError(validation.issues[0]?.message ?? t('请检查快捷键配置。', 'Check your shortcuts.', 'Überprüfen Sie die Tastenkürzel.')); return false; }
    if (blocked) { setError(t('请先重新读取本地配置，再进行修改。', 'Reload local settings before editing.', 'Laden Sie die lokalen Einstellungen vor dem Bearbeiten erneut.')); return false; }
    const saved = saveShortcutPreferences(next, snapshot.current);
    if (saved.warning || saved.snapshot === undefined) {
      const notice = saved.warning ?? t('快捷键保存失败，本次修改未生效。', 'Could not save your shortcut changes.', 'Die Änderungen an den Tastenkürzeln konnten nicht gespeichert werden.');
      setWarning(notice);
      setBlocked(true);
      setError('');
      callbacks.current.onNotify?.(notice);
      return false;
    }
    snapshot.current = saved.snapshot;
    current.current = next;
    setPreferences(next);
    callbacks.current.onChange(next);
    setWarning('');
    setError('');
    setMessage(success);
    return true;
  }

  function reload() {
    const loaded = loadShortcutPreferences();
    snapshot.current = loaded.snapshot;
    current.current = loaded.data;
    setPreferences(loaded.data);
    callbacks.current.onChange(loaded.data);
    setBlocked(Boolean(loaded.warning));
    setWarning(loaded.warning ?? '');
    setError('');
    setConfirmReset(false);
    setShowForm(false);
    if (loaded.warning) callbacks.current.onNotify?.(loaded.warning);
    else setMessage(t('已读取最新配置', 'Latest settings loaded', 'Aktuelle Einstellungen geladen'));
  }

  function updateBinding(id: string, patch: Partial<ShortcutBinding>) {
    return commit({ version: 1, bindings: current.current.bindings.map(binding => binding.id === id ? { ...binding, ...patch } : binding) });
  }

  function openForm(binding?: ShortcutBinding) {
    const action = binding?.action;
    const template = action?.type === 'insertLatex' && action.symbolId ? SYMBOL_TEMPLATES.find(item => item.id === action.symbolId) : undefined;
    setEditingId(binding?.id ?? null);
    setSource(binding ? template?.id ?? 'custom' : 'sum');
    setName(binding?.name ?? SYMBOL_TEMPLATES.find(item => item.id === 'sum')?.name ?? '求和');
    setLatex(action?.type === 'insertLatex' ? action.latex : '');
    setNewChord(binding?.chord ?? null);
    setShowForm(true);
    setError('');
  }

  function chooseSource(id: string) {
    setSource(id);
    if (id !== 'custom') setName(SYMBOL_TEMPLATES.find(item => item.id === id)?.name ?? '');
    else if (!editingId) setName('');
  }

  function validateNewChord(chord: ShortcutChord) {
    const reserved = reservedShortcutReason(chord);
    if (reserved) { setError(reserved); return false; }
    const candidate: ShortcutBinding = {
      id: editingId ?? 'new-binding', name: displayedName.trim() || t('新增快捷键', 'New shortcut', 'Neues Tastenkürzel'), enabled: true, chord,
      action: { type: 'insertLatex', latex: 'x' },
    };
    const next = { version: 1 as const, bindings: [...current.current.bindings.filter(item => item.id !== editingId), candidate] };
    const validation = validateShortcutPreferences(next);
    if (!validation.valid) { setError(validation.issues[0]?.message ?? t('按键无法使用。', 'This shortcut is unavailable.', 'Dieses Tastenkürzel ist nicht verfügbar.')); return false; }
    setNewChord(chord);
    setError('');
    return true;
  }

  function submitBinding() {
    if (!name.trim()) { setError(t('请为快捷键填写名称。', 'Enter a shortcut name.', 'Geben Sie einen Namen für das Tastenkürzel ein.')); return; }
    if (!newChord) { setError(t('请点击“录制按键”，再按下一个组合。', 'Click “Record shortcut”, then press a key combination.', 'Klicken Sie auf „Kürzel aufnehmen“ und drücken Sie eine Tastenkombination.')); return; }
    const template = SYMBOL_TEMPLATES.find(item => item.id === source);
    const code = source === 'custom' ? latex.trim() : template?.latex ?? '';
    if (!code) { setError(t('请输入要插入的 LaTeX。', 'Enter the LaTeX to insert.', 'Geben Sie den LaTeX-Code zum Einfügen ein.')); return; }
    const existing = current.current.bindings.find(item => item.id === editingId);
    const binding: ShortcutBinding = {
      id: editingId ?? `custom-${crypto.randomUUID()}`, name: name.trim(), enabled: existing?.enabled ?? true, chord: newChord,
      action: { type: 'insertLatex', latex: code, ...(template ? { symbolId: template.id } : {}) },
    };
    const bindings = editingId ? current.current.bindings.map(item => item.id === editingId ? binding : item) : [...current.current.bindings, binding];
    if (commit({ version: 1, bindings })) { setShowForm(false); setEditingId(null); }
  }

  return <section className="shortcut-settings" aria-label={t('公式快捷键设置', 'Math shortcuts', 'Formelkürzel')}>
    <p className="shortcut-intro">{t('仅在公式内的数学输入模式生效。点击按键可重新录制；文字段落与 LaTeX 源码输入不受影响。', 'Click a shortcut to change it. Shortcuts apply only in math mode. Text and LaTeX source editing stay unchanged.', 'Klicken Sie zum Ändern auf ein Kürzel. Die Kürzel gelten nur im Mathematikmodus. Text und LaTeX-Quellcode bleiben unberührt.')}</p>
    <div className="shortcut-key-guide"><span><kbd>Ctrl</kbd> = Control</span><span><kbd>⌘</kbd> = Command</span><span>{t('Mac 上两者分别设置，互不替代。', 'On Mac, set each key separately.', 'Auf dem Mac werden beide Tasten getrennt belegt.')}</span></div>
    {warning && <div className="shortcut-warning" role="alert"><span>{warning}</span><button type="button" aria-label={t('重新读取最新快捷键配置', 'Reload current shortcuts', 'Aktuelle Tastenkürzel neu laden')} onClick={reload}>{t('重新读取', 'Reload', 'Neu laden')}</button></div>}
    <div className="shortcut-bindings">
      {preferences.bindings.map(binding => {
        const standard = DEFAULT_SHORTCUT_PREFERENCES.bindings.find(item => item.id === binding.id);
        const label = displayShortcutName(binding);
        const selected = binding.id === target?.id;
        return <div key={binding.id} className={`shortcut-row ${!binding.enabled ? 'is-disabled' : ''} ${selected ? 'is-target' : ''}`}>
          <label className="shortcut-enabled" title={binding.enabled ? t('禁用快捷键', 'Disable shortcut', 'Tastenkürzel deaktivieren') : t('启用快捷键', 'Enable shortcut', 'Tastenkürzel aktivieren')}>
            <input type="checkbox" checked={binding.enabled} disabled={blocked} aria-label={binding.enabled
              ? t(`禁用${label}快捷键`, `Disable shortcut for ${label}`, `Tastenkürzel für „${label}“ deaktivieren`)
              : t(`启用${label}快捷键`, `Enable shortcut for ${label}`, `Tastenkürzel für „${label}“ aktivieren`)} onChange={event => updateBinding(binding.id, { enabled: event.target.checked })} />
          </label>
          <div className="shortcut-description"><strong>{label}</strong><small>{describeBinding(binding)}{!binding.enabled && t(' · 已禁用', ' · Disabled', ' · Inaktiv')}</small></div>
          <KeyCapture chord={binding.chord} name={label} disabled={blocked} initialFocus={selected} onCapture={chord => updateBinding(binding.id, { chord })} />
          <div className="shortcut-row-actions">
            {standard ? <button type="button" disabled={blocked} title={t('恢复默认按键并启用', 'Restore and enable default shortcut', 'Standardkürzel wiederherstellen und aktivieren')} aria-label={t(`恢复${label}默认快捷键`, `Restore default shortcut for ${label}`, `Standardkürzel für „${label}“ wiederherstellen`)} onClick={() => updateBinding(binding.id, { chord: { ...standard.chord }, enabled: true })}><RotateCcw size={14} /></button> : <>
              <button type="button" disabled={blocked} title={t('编辑绑定', 'Edit shortcut', 'Tastenkürzel bearbeiten')} aria-label={t(`编辑${label}快捷键`, `Edit shortcut for ${label}`, `Tastenkürzel für „${label}“ bearbeiten`)} onClick={() => openForm(binding)}><Pencil size={14} /></button>
              <button type="button" disabled={blocked} className="shortcut-delete" title={t('删除绑定', 'Delete shortcut', 'Tastenkürzel löschen')} aria-label={t(`删除${label}快捷键`, `Delete shortcut for ${label}`, `Tastenkürzel für „${label}“ löschen`)} onClick={() => commit({ version: 1, bindings: current.current.bindings.filter(item => item.id !== binding.id) }, t('快捷键已删除', 'Shortcut deleted', 'Tastenkürzel gelöscht'))}><Trash2 size={14} /></button>
            </>}
          </div>
        </div>;
      })}
      {preferences.bindings.length === 0 && <p className="shortcut-empty">{t('尚未设置公式快捷键，可新增或恢复默认配置。', 'No math shortcuts yet. Add one or restore defaults.', 'Noch keine Formelkürzel. Legen Sie ein Kürzel an oder stellen Sie die Standardwerte wieder her.')}</p>}
    </div>

    {error && <p className="shortcut-error" role="alert">{error}</p>}
    {showForm ? <form className="shortcut-form" onSubmit={event => { event.preventDefault(); submitBinding(); }}>
      <div className="shortcut-form-heading"><strong>{editingId ? t('编辑快捷键', 'Edit shortcut', 'Tastenkürzel bearbeiten') : t('新增快捷键', 'New shortcut', 'Neues Tastenkürzel')}</strong><button type="button" aria-label={t('关闭快捷键编辑表单', 'Close shortcut editor', 'Kürzeleditor schließen')} onClick={() => { setShowForm(false); setError(''); }}><X size={15} /></button></div>
      <label>{t('插入内容', 'Insert', 'Einfügen')}<select aria-label={t('选择符号模板或自定义 LaTeX', 'Choose a symbol template or custom LaTeX', 'Symbolvorlage oder eigenes LaTeX auswählen')} disabled={blocked} value={source} onChange={event => chooseSource(event.target.value)}>
        <option value="custom">{t('自定义 LaTeX', 'Custom LaTeX', 'Eigenes LaTeX')}</option>
        {SYMBOL_CATEGORIES.map(category => <optgroup key={category.id} label={symbolName(category.name)}>{SYMBOL_TEMPLATES.filter(item => item.category === category.id).map(template => <option value={template.id} key={template.id}>{symbolName(template.name)}</option>)}</optgroup>)}
      </select></label>
      <label>{t('名称', 'Name', 'Name')}<input aria-label={t('快捷键名称', 'Shortcut name', 'Name des Tastenkürzels')} value={displayedName} disabled={blocked} maxLength={60} placeholder={t('例如：哈密顿量矩阵元', 'e.g. Hamiltonian matrix element', 'z. B. Matrixelement des Hamiltonoperators')} onChange={event => setName(event.target.value)} /></label>
      {source === 'custom' ? <label>{t('LaTeX 代码', 'LaTeX code', 'LaTeX-Code')}<textarea aria-label={t('快捷键插入的 LaTeX 代码', 'LaTeX code to insert', 'Einzufügender LaTeX-Code')} disabled={blocked} value={latex} maxLength={20_000} rows={3} spellCheck={false} placeholder={String.raw`\left\langle #?\middle|\hat H\middle|#?\right\rangle`} onChange={event => setLatex(event.target.value)} /><small>{t('直接填写公式内容，无需 $ 或 $$；可用 #? 设置待填写的位置。', 'Enter math without $ or $$ delimiters. Use #? for a placeholder.', 'Formel ohne $ oder $$ eingeben. #? dient als Platzhalter.')}</small></label> : <code className="shortcut-template-code">{MATRIX_CHOICES.has(source) ? t('按下快捷键后选择尺寸', 'Choose a size after pressing the shortcut', 'Nach dem Tastenkürzel die Größe auswählen') : sourceTemplate?.latex}</code>}
      <div className="shortcut-form-footer"><KeyCapture chord={newChord} name={editingId ? t('快捷键', 'Shortcut', 'Tastenkürzel') : t('新增快捷键', 'New shortcut', 'Neues Tastenkürzel')} disabled={blocked} initialFocus={Boolean(initialTemplate)} onCapture={validateNewChord} /><button type="submit" className="shortcut-primary" disabled={blocked} aria-label={editingId ? t('保存快捷键修改', 'Save shortcut changes', 'Änderungen am Kürzel speichern') : t('添加快捷键', 'Add shortcut', 'Kürzel hinzufügen')}><Check size={14} />{editingId ? t('保存修改', 'Save changes', 'Speichern') : t('添加快捷键', 'Add shortcut', 'Kürzel hinzufügen')}</button></div>
    </form> : <button type="button" className="shortcut-add" disabled={blocked} aria-label={t('新增公式快捷键', 'Add math shortcut', 'Formelkürzel hinzufügen')} onClick={() => openForm()}><Plus size={14} />{t('新增快捷键', 'New shortcut', 'Neues Tastenkürzel')}<span>{SYMBOL_TEMPLATES.length}{t(' 个符号模板 / 自定义 LaTeX', ' templates / custom LaTeX', ' Vorlagen / eigenes LaTeX')}</span></button>}

    <div className="shortcut-footer"><div><p>{t('组合支持 Ctrl、Command、Alt / Option、Shift 与字母或数字。', 'Combine Ctrl, Command, Alt / Option or Shift with a letter or digit.', 'Kombinieren Sie Ctrl, Command, Alt / Option oder Shift mit einem Buchstaben oder einer Ziffer.')}</p><small>{t('复制、粘贴、撤销、保存及草稿本已有组合会保留；部分系统按键可能被系统先行处理。', 'Copy, paste, undo, save and existing draft shortcuts are reserved. Some keys may be handled by your system.', 'Kopieren, Einfügen, Rückgängig, Speichern und bestehende Entwurfskürzel sind reserviert. Manche Tasten belegt das System.')}</small></div>
      <button type="button" disabled={blocked} aria-label={t('恢复全部默认公式快捷键', 'Restore all default math shortcuts', 'Alle Standardkürzel für Formeln wiederherstellen')} onClick={() => setConfirmReset(true)}><RotateCcw size={13} />{t('恢复默认', 'Restore defaults', 'Zurücksetzen')}</button>
    </div>
    {confirmReset && <div className="shortcut-reset-confirm" role="alert"><span>{t('恢复默认将移除新增绑定，并启用 Ctrl + F / H / L。', 'Resetting removes added shortcuts and enables Ctrl + F / H / L.', 'Beim Zurücksetzen werden eigene Kürzel entfernt und Ctrl + F / H / L aktiviert.')}</span><div><button type="button" aria-label={t('取消恢复默认快捷键', 'Cancel shortcut reset', 'Zurücksetzen der Kürzel abbrechen')} onClick={() => setConfirmReset(false)}>{t('取消', 'Cancel', 'Abbrechen')}</button><button type="button" className="shortcut-primary" aria-label={t('确认恢复全部默认快捷键', 'Confirm resetting all shortcuts', 'Zurücksetzen aller Kürzel bestätigen')} onClick={() => { if (commit(createDefaultShortcutPreferences(), t('已恢复默认快捷键', 'Default shortcuts restored', 'Standardkürzel wiederhergestellt'))) { setConfirmReset(false); setShowForm(false); } }}>{t('确认恢复', 'Confirm reset', 'Zurücksetzen bestätigen')}</button></div></div>}
    <div className="shortcut-message" role="status" aria-live="polite">{message && <><Check size={13} />{message}</>}</div>
  </section>;
}
