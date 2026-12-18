import { LanguageSwitcher, useLanguage } from './components/LanguageSwitcher';
import { MatrixCalculator } from './components/MatrixCalculator';
import { t, localeByLanguage } from './lib/i18n';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight, Calculator, BookOpen, Braces, Check, Star, ChevronRight,
  CircleAlert, CircleHelp, Clipboard, Code2, Download, Ellipsis, FileCode2, FileText,
  Keyboard, FileArchive, FileDown, PenLine, PanelLeftClose, PanelLeftOpen, PanelRightClose, PanelRightOpen,
  Plus, Redo2, Search, Sigma, Trash2, Type, Undo2, Upload, X, KeyRound, LogOut, UserRound,
} from 'lucide-react';
import type { JSONContent } from '@tiptap/core';
import { MathfieldElement } from 'mathlive';
import { MathEditor, type MathEditorHandle, type MathSelection } from './editor/MathEditor';
import { collectDrawingAssets, countMath, normalizeMathInput, parseLatexDocument, serializeDocument, serializeMath, type MathKind } from './lib/latex';
import { createDraft, downloadFile, loadWorkspace, saveWorkspace, validateWorkspace, WORKSPACE_STORAGE_KEY, type Workspace } from './lib/storage';
import { FavoritePanel, InsertMenu } from './components/EditorTools';
import { MathDock } from './components/MathDock';
import { SymbolMenuProvider } from './components/SymbolMenu';
import SymbolLibrary from './components/SymbolLibrary';
import DrawingPad from './components/DrawingPad';
import ShortcutSettings from './components/ShortcutSettings';
import ChapterMenu from './components/ChapterMenu';
import { loadShortcutPreferences } from './lib/shortcuts';
import type { DrawingAsset } from './lib/drawing';
import { downloadLatexBundle } from './lib/exportBundle';
import { createNotebookPdf, downloadPdf } from './lib/exportPdf';
import { formatAlignBody, previewAlignBody } from './lib/alignment';
import { readStorageChange } from './lib/browserStorage';
import type { LocalAccount } from './localAccount';
import './components/workspace-additions.css';

const kindWrappers: Record<MathKind, string> = { inline: '$ … $', display: '$$ … $$', align: 'align' };

function countLabel(n: number, zh: string, en: string, de: string, pluralDe = de, pluralEn = en + 's') {
  return n + ' ' + t(zh, n === 1 ? en : pluralEn, n === 1 ? de : pluralDe);
}

// Localize only the built-in category labels, never rewrite stored drafts.
function categoryLabel(value: string) {
  const categories = [
    ['我的草稿', 'My drafts', 'Meine Entwürfe'],
    ['微积分', 'Calculus', 'Analysis'],
    ['线性代数', 'Linear algebra', 'Lineare Algebra'],
  ] as const;
  const match = categories.find(names => names.some(name => name === value));
  return match ? t(match[0], match[1], match[2]) : value;
}

function SourceEditor({ value, ...props }: React.ComponentPropsWithoutRef<'textarea'> & { value: string }) {
  const numbers = useRef<HTMLSpanElement>(null);
  const lines = value.split('\n').map((_, index) => index + 1).join('\n');
  return <div className="code-editor">
    <div className="code-gutter" aria-hidden="true"><span ref={numbers}>{lines}</span></div>
    <textarea {...props} value={value} spellCheck={false} onScroll={event => {
      // The textarea may have a horizontal scrollbar. Translate by its actual
      // offset so the gutter still lines up at the very end of a long draft.
      if (numbers.current) numbers.current.style.transform = `translateY(-${event.currentTarget.scrollTop}px)`;
    }} />
  </div>;
}

function FormulaPreview({ value, kind }: { value: string; kind: MathKind }) {
  const language = useLanguage();
  const host = useRef<HTMLDivElement>(null);
  const math = useRef<MathfieldElement | null>(null);
  useEffect(() => {
    const field = new MathfieldElement();
    field.readOnly = true;
    field.mathVirtualKeyboardPolicy = 'manual';
    field.setAttribute('aria-label', t("LaTeX 公式预览", "LaTeX preview", "LaTeX-Vorschau"));
    host.current?.append(field); math.current = field;
    return () => { field.remove(); math.current = null; };
  }, [language]);
  useEffect(() => {
    if (math.current) math.current.value = kind === 'align' ? `\\begin{aligned}${previewAlignBody(value)}\\end{aligned}` : value;
  }, [value, kind, language]);
  return <div className="formula-preview" ref={host} />;
}

function Modal({ title, children, onClose, wide = false, studio = false }: { title: string; children: React.ReactNode; onClose: () => void; wide?: boolean; studio?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const focusable = () => Array.from(box.current?.querySelectorAll<HTMLElement>('button:not([disabled]), input, textarea, select, [tabindex="0"]') ?? []);
    const firstField = box.current?.querySelector<MathfieldElement>('.calculator-operand math-field');
    if (firstField) {
      firstField.focus();
      firstField.position = 0;
      if (firstField.value.includes('\\placeholder')) firstField.executeCommand('moveToNextPlaceholder');
    } else focusable()[0]?.focus();
    const keydown = (event: KeyboardEvent) => {
      // MathLive handles Tab inside a matrix. Do not also wrap the modal focus.
      if (event.defaultPrevented || event.isComposing) return;
      if (event.key === 'Escape') { event.preventDefault(); onClose(); }
      if (event.key === 'Tab') {
        if (event.target instanceof MathfieldElement && event.target.value.includes('\\placeholder')) return;
        const items = focusable(); const first = items[0]; const last = items[items.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
    };
    document.addEventListener('keydown', keydown);
    return () => { document.removeEventListener('keydown', keydown); previous?.focus(); };
  }, [onClose]);
  return <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className={`modal ${wide ? 'modal-wide' : ''} ${studio ? 'modal-studio' : ''}`} role="dialog" aria-modal="true" aria-label={title} ref={box}>
      <div className="modal-header"><h2>{title}</h2><button className="icon-button" aria-label={t("关闭对话框", "Close dialog", "Dialog schließen")} onClick={onClose}><X size={19} /></button></div>
      {children}
    </div>
  </div>;
}

export default function App({ account }: { account?: LocalAccount | null }) {
  const language = useLanguage();
  const kindNames: Record<MathKind, string> = { inline: t("行内公式", "Inline math", "Inline-Formel"), display: t("已有独立公式", "Display equation", "Abgesetzte Formel"), align: t("多行推导", "Derivation", "Herleitung") };
  const calculatorTitle = t('矩阵计算器', 'Matrix calculator', 'Matrixrechner');
  const [initial] = useState(() => {
    const loaded = loadWorkspace();
    if (loaded.snapshot !== null || loaded.warning) return { ...loaded, firstDraftId: null };
    // Only the very first visit gets a fresh draft alongside the two examples.
    const first = createDraft();
    return { ...loaded, firstDraftId: first.id,
      workspace: { ...loaded.workspace, drafts: [first, ...loaded.workspace.drafts], activeId: first.id } };
  });
  const pendingMathDraft = useRef<string | null>(initial.firstDraftId);
  const [workspace, setWorkspace] = useState<Workspace>(initial.workspace);
  const workspaceRef = useRef(workspace); workspaceRef.current = workspace;
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving' | 'error'>(initial.warning ? 'error' : 'saved');
  const [storageWarning, setStorageWarning] = useState(initial.warning ?? '');
  const storageBlocked = useRef(Boolean(initial.warning));
  const storageSnapshot = useRef(initial.snapshot);
  const lastSavedContent = useRef<string | null>(initial.warning || initial.snapshot === null ? null : JSON.stringify(initial.workspace));
  const [sidebar, setSidebar] = useState(() => window.innerWidth > 900);
  const [inspector, setInspector] = useState(() => window.innerWidth > 1050);
  const [preview, setPreview] = useState(false);
  const [query, setQuery] = useState('');
  const [sourceTab, setSourceTab] = useState<'formula' | 'document'>('document');
  const [selected, setSelected] = useState<MathSelection | null>(null);
  const selectedRef = useRef(selected); selectedRef.current = selected;
  const [source, setSource] = useState('');
  const sourceFocused = useRef(false);
  const [toast, setToast] = useState<{ message: string; warning: boolean } | null>(null);
  const [pdfProgress, setPdfProgress] = useState('');
  const [dialog, setDialog] = useState<'import' | 'help' | 'delete' | 'symbols' | 'drawing' | 'shortcuts' | 'calculator' | null>(null);
  const [shortcutPreferences, setShortcutPreferences] = useState(() => loadShortcutPreferences().data);
  const [editingDrawing, setEditingDrawing] = useState<{ asset: DrawingAsset; pos: number; documentId: string } | null>(null);
  const [importMode, setImportMode] = useState<'formula' | 'document'>('formula');
  const [importSource, setImportSource] = useState('');
  const [importKind, setImportKind] = useState<MathKind>('align');
  const [menu, setMenu] = useState(false);
  const [favoritesOpen, setFavoritesOpen] = useState(false);
  const editor = useRef<MathEditorHandle>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const closeDialog = useCallback(() => setDialog(null), []);

  const active = workspace.drafts.find(draft => draft.id === workspace.activeId) ?? workspace.drafts[0];
  const allLatex = useMemo(() => serializeDocument(active.content), [active.content]);
  const formulaCount = useMemo(() => countMath(active.content), [active.content]);
  const equationNumbering = active.equationNumbering ?? 'chapter';
  const headings = active.content.content?.filter(node => node.type === 'heading') ?? [];
  const chapterCount = headings.filter(node => node.attrs?.level === 2).length;
  const drawingAssets = useMemo(() => collectDrawingAssets(active.content), [active.content]);
  const filtered = workspace.drafts.filter(draft => `${draft.title} ${draft.category} ${categoryLabel(draft.category)}`.toLowerCase().includes(query.toLowerCase()));
  const parsedImport = useMemo(() => normalizeMathInput(importSource, importKind), [importSource, importKind]);

  const pauseSaving = useCallback((message: string) => {
    storageBlocked.current = true;
    setStorageWarning(message);
    setSaveStatus('error');
  }, []);
  const persistWorkspace = useCallback((overwrite = false): boolean => {
    if (storageBlocked.current && !overwrite) return false;
    const current = workspaceRef.current;
    const content = JSON.stringify(current);
    if (!overwrite && content === lastSavedContent.current) return true;
    const result = saveWorkspace(current, storageSnapshot.current, { overwrite });
    if (result.status === 'saved') {
      storageSnapshot.current = result.snapshot;
      lastSavedContent.current = content;
      storageBlocked.current = false;
      setStorageWarning('');
      setSaveStatus('saved');
      return true;
    }
    pauseSaving(result.status === 'conflict'
      ? t("另一个窗口已修改本地草稿，已暂停此窗口保存。当前内容仍在此窗口中；请先导出备份，再选择载入或覆盖。", "Another window changed your drafts. Saving is paused here. Back up this window before reloading or overwriting.", "Ein anderes Fenster hat die Entwürfe geändert. Die Speicherung wurde hier angehalten. Vor dem Neuladen oder Überschreiben bitte eine Sicherung erstellen.")
      : t("本地保存失败，当前内容尚未保存。请导出备份；恢复存储空间或访问权限后可再次保存此版本。", "Local save failed. Export a backup and check storage space and permissions before retrying.", "Lokales Speichern fehlgeschlagen. Bitte eine Sicherung exportieren und Speicherplatz sowie Zugriffsrechte prüfen."));
    return false;
  }, [pauseSaving]);
  useEffect(() => {
    if (storageBlocked.current || JSON.stringify(workspace) === lastSavedContent.current) return;
    setSaveStatus('saving');
    const timer = setTimeout(() => persistWorkspace(), 350);
    return () => clearTimeout(timer);
  }, [workspace, persistWorkspace]);
  useEffect(() => {
    const save = () => {
      if (!storageBlocked.current && JSON.stringify(workspaceRef.current) !== lastSavedContent.current) persistWorkspace();
    };
    const changedElsewhere = (event: StorageEvent) => {
      if (event.key !== WORKSPACE_STORAGE_KEY && event.key !== null) return;
      if (readStorageChange(event) === storageSnapshot.current) return;
      pauseSaving(t("另一个窗口已修改本地草稿，已暂停此窗口保存。当前内容仍在此窗口中；请先导出备份，再选择载入或覆盖。", "Another window changed your drafts. Saving is paused here. Back up this window before reloading or overwriting.", "Ein anderes Fenster hat die Entwürfe geändert. Die Speicherung wurde hier angehalten. Vor dem Neuladen oder Überschreiben bitte eine Sicherung erstellen."));
    };
    window.addEventListener('pagehide', save);
    window.addEventListener('storage', changedElsewhere);
    return () => { window.removeEventListener('pagehide', save); window.removeEventListener('storage', changedElsewhere); };
  }, [persistWorkspace, pauseSaving]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), toast.warning ? 6000 : 3000);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    selectedRef.current = null;
    setSelected(null); setSource(''); sourceFocused.current = false; setSourceTab('document');
    setFavoritesOpen(false);
    if (pendingMathDraft.current === active.id) editor.current?.startMathDraft(active.id);
    pendingMathDraft.current = null;
  }, [active.id]);
  // React may remove a focused textarea without firing its blur handler.
  useEffect(() => {
    if (!inspector || favoritesOpen || sourceTab !== 'formula') sourceFocused.current = false;
  }, [inspector, favoritesOpen, sourceTab]);
  useEffect(() => {
    const resize = () => {
      // A minimized or detached window can temporarily report no viewport.
      if (window.innerWidth < 100 || window.innerHeight < 100) return;
      if (window.innerWidth <= 900) setSidebar(false);
      if (window.innerWidth <= 700) setInspector(false);
    };
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);

  const notify = useCallback((message: string, warning = false) => setToast({ message, warning }), []);
  const copy = useCallback(async (value: string, label = t("LaTeX 已复制，可以粘贴到 Overleaf", "LaTeX copied. Paste it into Overleaf.", "LaTeX kopiert. In Overleaf einfügen.")) => {
    if (!value.trim()) { notify(t("先写下一些内容，再复制 LaTeX", "Write something before copying LaTeX.", "Vor dem Kopieren von LaTeX bitte etwas eingeben.")); return; }
    try { await navigator.clipboard.writeText(value); notify(label); }
    catch {
      const field = document.createElement('textarea'); field.value = value; field.style.position = 'fixed'; field.style.opacity = '0'; document.body.append(field); field.select();
      const success = document.execCommand('copy'); field.remove();
      notify(success ? label : t("复制未成功，请从源码面板选中代码并手动复制", "Copy failed. Select and copy the code from the source panel.", "Kopieren fehlgeschlagen. Bitte den Code im Quelltextfenster markieren und kopieren."));
    }
  }, [notify]);

  const updateContent = useCallback((content: JSONContent) => {
    setWorkspace(current => ({ ...current, drafts: current.drafts.map(draft => draft.id === current.activeId ? { ...draft, content, updatedAt: Date.now() } : draft) }));
  }, []);
  const selectMath = useCallback((selection: MathSelection | null) => {
    if (!selection) {
      if (!sourceFocused.current) { setSelected(null); setSource(''); setSourceTab('document'); }
      return;
    }
    if (!sourceFocused.current || selectedRef.current?.pos !== selection.pos) setSource(selection.kind === 'align' ? formatAlignBody(selection.latex) : selection.latex);
    if (selectedRef.current?.pos !== selection.pos) setSourceTab('formula');
    setSelected(selection);
  }, []);
  const newDraft = useCallback(() => {
    const draft = createDraft();
    pendingMathDraft.current = draft.id;
    setWorkspace(current => ({ ...current, activeId: draft.id, drafts: [draft, ...current.drafts] }));
    setPreview(false); setQuery('');
    if (window.innerWidth <= 900) setSidebar(false);
    if (window.innerWidth <= 700) setInspector(false);
  }, []);

  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || dialog) return;
      if (event.key === 's') {
        event.preventDefault();
        const saved = persistWorkspace();
        setSaveStatus(saved ? 'saved' : 'error');
        notify(saved ? t("草稿已保存到此浏览器", "Draft saved in this browser", "Entwurf in diesem Browser gespeichert") : t("保存未成功，请导出草稿备份", "Save failed. Export a backup.", "Speichern fehlgeschlagen. Bitte eine Sicherung exportieren."));
      }
      if (event.shiftKey && event.key.toLowerCase() === 'm') { event.preventDefault(); setPreview(false); setTimeout(() => editor.current?.insertMath('align'), 0); }
      if (event.shiftKey && event.key.toLowerCase() === 'l') { event.preventDefault(); setInspector(value => !value); }
    };
    document.addEventListener('keydown', keydown);
    return () => document.removeEventListener('keydown', keydown);
  }, [dialog, notify, persistWorkspace]);

  function insertMath(kind: MathKind) {
    setPreview(false); setSourceTab('formula');
    const insert = () => editor.current?.insertMath(kind, '');
    if (preview) setTimeout(insert, 0); else insert();
  }
  function toggleSidebar() { setSidebar(value => !value); if (window.innerWidth <= 700) setInspector(false); }
  function toggleInspector() { setInspector(value => !value); if (window.innerWidth <= 900) setSidebar(false); }
  const insertTemplate = useCallback((latex: string) => {
    setSourceTab('formula');
    editor.current?.insertTemplate(latex);
  }, []);
  const openLibrary = useCallback(() => setDialog('symbols'), []);
  const runFormulaTool = useCallback((command: string) => editor.current?.runFormulaTool(command, notify), [notify]);
  function insertLibrarySymbol(latex: string) {
    closeDialog(); setPreview(false); setSourceTab('formula');
    if (window.innerWidth <= 700) setInspector(false);
    // Let the modal restore its previous focus before placing the math caret.
    setTimeout(() => {
      const normalized = normalizeMathInput(latex, 'display');
      if (normalized.kind === 'align' && /^\s*\\begin\{(?:align\*?|aligned)\}/.test(latex)) editor.current?.insertMath('align', normalized.latex);
      else editor.current?.insertTemplate(latex);
    }, 0);
  }
  function openDrawing(asset?: DrawingAsset, pos?: number) {
    setEditingDrawing(asset && pos !== undefined ? { asset, pos, documentId: active.id } : null);
    setDialog('drawing');
  }
  function insertDrawing(asset: DrawingAsset) {
    const target = editingDrawing;
    closeDialog(); setPreview(false);
    if (window.innerWidth <= 700) setInspector(false);
    setTimeout(() => {
      if (target && target.documentId === workspaceRef.current.activeId) editor.current?.updateDrawing(target.pos, asset);
      else editor.current?.insertDrawing(asset);
      notify(target ? t("图片已更新，图形、公式和标注随草稿保存", "Figure updated. Shapes, equations and labels are saved with the draft.", "Abbildung aktualisiert. Formen, Formeln und Beschriftungen werden mit dem Entwurf gespeichert.") : t("图片已插入草稿，双击图片可再次编辑", "Figure inserted. Double-click to edit.", "Abbildung eingefügt. Zum Bearbeiten doppelklicken."));
    }, 0);
  }
  function changeSource(value: string) {
    setSource(value);
    if (selected) {
      const normalized = normalizeMathInput(value, selected.kind);
      editor.current?.updateMath(selected.pos, normalized.latex, normalized.kind);
    }
  }
  function copyFormula() {
    void copy(allLatex.trim() && selected?.latex.trim() ? serializeMath(selected.latex, selected.kind) : '', t("当前公式的 LaTeX 已复制", "Equation copied as LaTeX", "Formel als LaTeX kopiert"));
  }
  function copySelection() {
    if (!allLatex.trim()) { void copy(''); return; }
    const instance = editor.current?.getEditor();
    if (!instance) return;
    const { from, to, empty } = instance.state.selection;
    if (!empty) {
      const content = instance.state.doc.slice(from, to).content.toJSON() as JSONContent[];
      void copy(serializeDocument({ type: 'doc', content }), t("选中内容的 LaTeX 已复制", "Selection copied as LaTeX", "Auswahl als LaTeX kopiert"));
    } else if (selected) copyFormula();
    else notify(t("先在草稿中选中文字或点击一条公式", "Select text or click an equation first.", "Zuerst Text auswählen oder eine Formel anklicken."));
  }
  function exportTex() {
    const filename = (active.title || t("数学草稿", "Math draft", "Mathematikentwurf")).replace(/[<>:"/\\|?*]/g, '_');
    downloadFile(`${filename}.tex`, allLatex); setMenu(false); notify(drawingAssets.length ? t("已导出代码；使用「导出 LaTeX 与图片」可同时获得手绘 PNG", "Code exported. Choose “Export LaTeX and figures” to include PNG files.", "Code exportiert. „LaTeX und Abbildungen exportieren“ schließt PNG-Dateien ein.") : t("已导出 LaTeX 内容片段", "LaTeX snippet exported", "LaTeX-Ausschnitt exportiert"));
  }
  async function exportPdf() {
    if (pdfProgress) return;
    setMenu(false);
    setPdfProgress(t("正在准备 PDF", "Preparing PDF…", "PDF wird vorbereitet…"));
    try {
      const { bytes, pageCount, bookmarkCount, fallbackCount } = await createNotebookPdf(active, setPdfProgress);
      downloadPdf(active.title, bytes);
      notify([t('已导出 PDF', 'PDF exported', 'PDF exportiert'), countLabel(pageCount, '页', 'page', 'Seite', 'Seiten'),
        countLabel(bookmarkCount, '个书签', 'bookmark', 'Lesezeichen'),
        fallbackCount ? countLabel(fallbackCount, '处公式以 LaTeX 源码保留', 'equation kept as LaTeX', 'Formel als LaTeX erhalten', 'Formeln als LaTeX erhalten', 'equations kept as LaTeX') : '',
      ].filter(Boolean).join(' · '), fallbackCount > 0);
    } catch (error) {
      notify(t("PDF 导出失败，", "PDF export failed. ", "PDF-Export fehlgeschlagen. ") + (error instanceof Error ? error.message : t("请重试", "Please try again.", "Bitte erneut versuchen.")), true);
    } finally { setPdfProgress(''); }
  }
  function exportWithImages() {
    try {
      const filename = (active.title || t("数学草稿", "Math draft", "Mathematikentwurf")).replace(/[<>:"/\\|?*]/g, '_');
      downloadLatexBundle(`${filename}-LaTeX.zip`, active.content);
      setMenu(false); notify(t('已打包 LaTeX 与 ', 'Packaged LaTeX with ', 'LaTeX exportiert mit ') + countLabel(drawingAssets.length, '张手绘图', 'drawing', 'Zeichnung', 'Zeichnungen'));
    } catch (error) { notify(error instanceof Error ? error.message : t("导出未成功，请先备份草稿", "Export failed. Please back up your drafts.", "Export fehlgeschlagen. Bitte Entwürfe sichern.")); }
  }
  function exportBackup() {
    downloadFile(t("MathDraft-草稿备份.json", "MathDraft-backup.json", "MathDraft-Sicherung.json"), JSON.stringify(workspace, null, 2), 'application/json'); setMenu(false); notify(t("草稿备份已下载", "Backup downloaded", "Sicherung heruntergeladen"));
  }
  async function accountAction(action: 'logout' | 'password') {
    if (!account) return;
    setMenu(false);
    if (!persistWorkspace() && JSON.stringify(workspaceRef.current) !== lastSavedContent.current &&
        !window.confirm(t("有草稿尚未保存，离开后可能丢失。建议先取消并备份全部草稿。仍要离开吗？", "Unsaved changes may be lost. Cancel to make a backup first. Leave anyway?", "Ungespeicherte Änderungen können verloren gehen. Zum Sichern zunächst abbrechen. Trotzdem verlassen?"))) return;
    if (action === 'password') { location.assign('/account'); return; }
    try { await account.logout(); }
    catch { notify(t("退出未完成，请确认墨算本机服务仍在运行后重试。", "Could not sign out. Check that the local service is running.", "Abmeldung fehlgeschlagen. Bitte den lokalen Dienst prüfen."), true); }
  }
  function reloadLocalWorkspace() {
    if (JSON.stringify(workspaceRef.current) !== lastSavedContent.current && !window.confirm(t("重新载入会放弃此窗口尚未保存的修改。请确认已经导出需要保留的草稿。继续载入本地版本？", "Reloading discards unsaved changes in this window. Make a backup first. Reload local drafts?", "Beim Neuladen gehen ungespeicherte Änderungen in diesem Fenster verloren. Bitte vorher sichern. Lokale Entwürfe neu laden?"))) return;
    // Keep pagehide from saving the version the user has chosen to discard.
    storageBlocked.current = true;
    window.location.reload();
  }
  function saveCurrentVersion() {
    if (!window.confirm(t("将用此窗口的全部草稿替换当前本地版本。其他窗口的修改或无法读取的原数据会被覆盖。确认已备份需要保留的内容？", "Replace all local drafts with this window’s drafts? Changes from other windows and unreadable data will be overwritten. Back up first.", "Alle lokalen Entwürfe durch die in diesem Fenster ersetzen? Änderungen anderer Fenster und nicht lesbare Daten werden überschrieben. Bitte vorher sichern."))) return;
    notify(persistWorkspace(true) ? t("此版本已保存，自动保存已恢复", "Saved. Autosave is back on.", "Gespeichert. Automatisches Speichern ist wieder aktiv.") : t("保存未成功，请导出草稿备份", "Save failed. Export a backup.", "Speichern fehlgeschlagen. Bitte eine Sicherung exportieren."));
  }
  async function restoreBackup(file: File) {
    try {
      if (file.size > 25_000_000) throw new Error(t("文件过大（上限 25 MB）", "File too large (25 MB maximum)", "Datei zu groß (maximal 25 MB)"));
      const loaded: unknown = JSON.parse(await file.text());
      if (!validateWorkspace(loaded)) throw new Error(t("不是有效的 MathDraft 备份", "Invalid MathDraft backup", "Ungültige MathDraft-Sicherung"));
      if (loaded.drafts.length + workspaceRef.current.drafts.length > 1000) throw new Error(t("恢复后将超过 1000 份草稿，请先导出备份并整理现有草稿", "Restoring would exceed 1,000 drafts. Back up and sort your drafts first.", "Mehr als 1.000 Entwürfe nach der Wiederherstellung. Bitte zuerst die Entwürfe sichern und aufräumen."));
      const restored = loaded.drafts.map(draft => ({ ...draft, id: crypto.randomUUID(), title: draft.title + t(' · 恢复', ' · Restored', ' · Wiederhergestellt'), updatedAt: Date.now() }));
      setWorkspace(current => ({ ...current, activeId: restored[0].id, drafts: [...restored, ...current.drafts] }));
      const count = countLabel(restored.length, '份草稿', 'draft', 'Entwurf', 'Entwürfe');
      notify(t('已恢复 ', 'Restored ', 'Wiederhergestellt · ') + count + (storageBlocked.current
        ? t('到此窗口，请导出备份或选择「用此版本覆盖保存」', '. Export a backup or overwrite with this version.', '. Bitte Sicherung exportieren oder mit dieser Version überschreiben.')
        : t('，现有内容已保留', '. Existing drafts were kept.', '. Bisherige Entwürfe bleiben erhalten.')));
    } catch (error) { notify(error instanceof Error ? error.message : t("无法导入该备份", "Could not import this backup", "Sicherung konnte nicht importiert werden")); }
  }
  function confirmImport() {
    if (!importSource.trim()) return;
    if (importMode === 'document') {
      const draft = createDraft(t("导入的数学草稿", "Imported draft", "Importierter Entwurf"), parseLatexDocument(importSource));
      setWorkspace(current => ({ ...current, activeId: draft.id, drafts: [draft, ...current.drafts] }));
      notify(t("LaTeX 片段已导入为新草稿", "LaTeX imported into a new draft", "LaTeX in neuen Entwurf importiert"));
    } else {
      setTimeout(() => editor.current?.insertMath(parsedImport.kind, parsedImport.latex), 0);
      setSourceTab('formula');
      notify(t("公式已插入，可以直接点击修改", "Equation inserted. Click to edit.", "Formel eingefügt. Zum Bearbeiten anklicken."));
    }
    setPreview(false); closeDialog(); setImportSource('');
    if (window.innerWidth <= 700) setInspector(false);
  }
  function deleteDraft() {
    const drafts = workspace.drafts.filter(draft => draft.id !== workspace.activeId);
    if (!drafts.length) {
      const first = createDraft();
      pendingMathDraft.current = first.id;
      setPreview(false);
      drafts.push(first);
    }
    setWorkspace({ ...workspace, drafts, activeId: drafts[0].id });
    closeDialog(); notify(t("草稿已删除", "Draft deleted", "Entwurf gelöscht"));
  }

  return <SymbolMenuProvider value={shortcutPreferences} onChange={setShortcutPreferences} onNotify={notify}>
  <div className={`app-shell ${sidebar ? '' : 'sidebar-hidden'} ${inspector ? '' : 'inspector-hidden'}`}>
    {sidebar && <button className="drawer-scrim sidebar-scrim" aria-label={t("关闭草稿列表", "Close draft list", "Entwurfsliste schließen")} onClick={() => setSidebar(false)} />}
    {inspector && <button className="drawer-scrim inspector-scrim" aria-label={t("关闭源码面板", "Close source panel", "Quelltext schließen")} onClick={() => setInspector(false)} />}
    {sidebar && <aside className="sidebar">
      <div className="brand"><div className="brand-mark"><Sigma size={25} strokeWidth={2} /></div><div><strong>{language === 'zh' ? <>墨算<span>MathDraft</span></> : 'MathDraft'}</strong></div></div>
      <button className="new-draft-button" onClick={newDraft}><Plus size={17} />{t(" 新建草稿", " New draft", " Neuer Entwurf")}</button>
      <label className="search-box"><Search size={15} /><input placeholder={t("搜索草稿", "Search drafts", "Entwürfe suchen")} aria-label={t("搜索草稿", "Search drafts", "Entwürfe suchen")} value={query} onChange={event => setQuery(event.target.value)} /></label>
      <div className="sidebar-section-title"><span>{t("我的草稿", "My drafts", "Meine Entwürfe")}</span><span>{workspace.drafts.length}</span></div>
      <nav className="draft-list" aria-label={t("草稿列表", "Draft list", "Entwurfsliste")}>
        {filtered.map(draft => <button key={draft.id} className={`draft-item ${draft.id === active.id ? 'active' : ''}`} onClick={() => { setWorkspace(current => ({ ...current, activeId: draft.id })); setMenu(false); if (window.innerWidth <= 900) setSidebar(false); }}>
          <FileText size={17} /><div><strong>{draft.title || t("未命名草稿", "Untitled draft", "Unbenannter Entwurf")}</strong><span>{categoryLabel(draft.category)} <i>·</i> {new Date(draft.updatedAt).toLocaleDateString(localeByLanguage[language], { month: 'numeric', day: 'numeric' })}</span></div>
          {draft.id === active.id && <span className="active-dot" />}
        </button>)}
        {filtered.length === 0 && <div className="empty-search">{t("没有找到草稿", "No drafts found", "Keine Entwürfe gefunden")}<br /><button onClick={() => setQuery('')}>{t("清除搜索", "Clear search", "Suche löschen")}</button></div>}
      </nav>
      <div className="sidebar-bottom">
        <button className="sidebar-footer-action" onClick={() => setDialog('help')}><CircleHelp size={16} /><span>{t("使用指南与快捷键", "Help and shortcuts", "Hilfe und Tastenkürzel")}</span><ChevronRight size={14} /></button>
        <div className="local-indicator"><span />{t(" 本地草稿 · 自动保存 ", " Local autosave ", " Lokal gespeichert ")}<span className="version">v0.14.0</span></div>
      </div>
    </aside>}

    <div className="workspace">
      <header className="topbar">
        <div className="breadcrumb"><button className="icon-button" aria-label={sidebar ? t("收起草稿列表", "Hide drafts", "Entwürfe ausblenden") : t("展开草稿列表", "Show drafts", "Entwürfe einblenden")} onClick={toggleSidebar}>{sidebar ? <PanelLeftClose size={18} /> : <PanelLeftOpen size={18} />}</button><span>{t("我的草稿", "My drafts", "Meine Entwürfe")}</span><ChevronRight size={13} /><strong>{active.title || t("未命名草稿", "Untitled draft", "Unbenannter Entwurf")}</strong></div>
        <div className="topbar-actions"><span className={`save-status ${saveStatus}`} aria-live="polite">{saveStatus === 'saved' ? <Check size={14} /> : <span className="status-dot" />}{saveStatus === 'saved' ? t("已保存到本地", "Saved locally", "Lokal gespeichert") : saveStatus === 'saving' ? t("正在保存…", "Saving…", "Speichern…") : t("保存异常，请导出备份", "Save failed. Back up now.", "Fehler beim Speichern. Bitte sichern.")}</span>
          <LanguageSwitcher />
          <button className="icon-button calculator-toggle" title={calculatorTitle} aria-label={calculatorTitle} onMouseDown={event => event.preventDefault()} onClick={() => setDialog('calculator')}><Calculator size={18} /></button>
          <button className="icon-button source-toggle" title={t("切换 LaTeX 面板", "Toggle LaTeX panel", "LaTeX-Bereich umschalten")} aria-label={t("切换 LaTeX 面板", "Toggle LaTeX panel", "LaTeX-Bereich umschalten")} onClick={toggleInspector}>{inspector ? <PanelRightClose size={18} /> : <PanelRightOpen size={18} />}</button>
          <button className="primary-button copy-all" onClick={() => void copy(allLatex, drawingAssets.length ? t("LaTeX 已复制；手绘图片请通过「导出 LaTeX 与图片」下载", "LaTeX copied. Export LaTeX and figures to download drawings.", "LaTeX kopiert. Zeichnungen über „LaTeX und Abbildungen exportieren“ herunterladen.") : undefined)}><Clipboard size={15} />{t("复制 LaTeX", "Copy LaTeX", "LaTeX kopieren")}</button>
          <div className="menu-anchor"><button className="icon-button" aria-label={t("更多草稿操作", "More draft actions", "Weitere Aktionen")} onClick={() => setMenu(value => !value)}><Ellipsis size={19} /></button>
            {menu && <><button className="menu-dismiss" aria-label={t("关闭菜单", "Close menu", "Menü schließen")} onClick={() => setMenu(false)} /><div className="dropdown-menu">
              <button onClick={exportPdf} disabled={!!pdfProgress} aria-label={t("导出 PDF", "Export PDF", "PDF exportieren")} title={t("自动添加章节书签", "Add chapter and section bookmarks", "Lesezeichen für Kapitel und Abschnitte")}><FileDown size={16} />{t("导出 PDF", "Export PDF", "PDF exportieren")}<small className="pdf-bookmark-hint">{t("含书签", "Bookmarks", "Lesezeichen")}</small></button>
              <button onClick={exportWithImages}><FileArchive size={16} />{t("导出 LaTeX 与图片", "Export LaTeX and figures", "LaTeX und Abbildungen exportieren")}</button><button onClick={exportTex}><FileCode2 size={16} />{t("仅导出 .tex 文件", "Export .tex only", "Nur .tex exportieren")}</button><button onClick={exportBackup}><Download size={16} />{t("备份全部草稿", "Back up all drafts", "Alle Entwürfe sichern")}</button>
              <button onClick={() => { fileInput.current?.click(); setMenu(false); }}><Upload size={16} />{t("导入草稿备份", "Import backup", "Sicherung importieren")}</button><div className="menu-divider" /><button className="danger" onClick={() => { setMenu(false); setDialog('delete'); }}><Trash2 size={16} />{t("删除当前草稿", "Delete current draft", "Aktuellen Entwurf löschen")}</button>
              {account && <>
                <div className="menu-divider" />
                <div className="menu-account"><UserRound size={15} /><strong>{account.username}</strong><span>{t("本机账号", "Local account", "Lokales Konto")}</span></div>
                <button onClick={() => void accountAction('password')}><KeyRound size={16} />{t("修改密码", "Change password", "Passwort ändern")}</button>
                <button onClick={() => void accountAction('logout')}><LogOut size={16} />{t("退出登录", "Sign out", "Abmelden")}</button>
              </>}
            </div></>}
          </div>
        </div>
      </header>

      <div className="editor-layout">
        <main className="writing-workspace">
          <div className="editor-toolbar">
            <div className="view-switch" role="group" aria-label={t("编辑模式", "View mode", "Ansicht")}><button className={!preview ? 'active' : ''} onClick={() => setPreview(false)}><Type size={15} />{t("编辑", "Edit", "Bearbeiten")}</button><button className={preview ? 'active' : ''} onClick={() => { setPreview(true); if (!allLatex.trim()) setSourceTab('document'); }}><BookOpen size={15} />{t("阅读", "Read", "Lesen")}</button></div>
            <span className="toolbar-divider" />
            <ChapterMenu key={active.id} editorRef={editor} mode={equationNumbering} readOnly={preview}
              onModeChange={mode => setWorkspace(current => ({ ...current, drafts: current.drafts.map(draft =>
                draft.id === current.activeId ? { ...draft, equationNumbering: mode, updatedAt: Date.now() } : draft) }))} />
            {!preview && <>
              <button className="toolbar-button text-trigger" aria-label={t("文字", "Text", "Text")} title={t("继续写文字说明 (Esc)", "Continue in text (Esc)", "Als Text fortfahren (Esc)")} onMouseDown={event => event.preventDefault()} onClick={() => editor.current?.resumeText()}><Type size={16} /><span>{t("文字", "Text", "Text")}</span></button>
              <InsertMenu key={active.id} onMath={insertMath} onDraw={() => openDrawing()} onImport={() => { setImportMode('formula'); setDialog('import'); }} />
              <button className="toolbar-button draw-trigger" aria-label={t("手绘画板", "Drawing pad", "Zeichenbrett")} title={t("手绘画板", "Drawing pad", "Zeichenbrett")} onMouseDown={event => event.preventDefault()} onClick={() => openDrawing()}><PenLine size={16} /><span>{t("画板", "Draw", "Zeichnen")}</span></button>
            </>}
            <div className="toolbar-spacer" />
            <button className="icon-button" title={t("设置符号快捷键", "Symbol shortcuts", "Symbolkürzel")} aria-label={t("设置符号快捷键", "Symbol shortcuts", "Symbolkürzel")} onMouseDown={event => event.preventDefault()} onClick={() => setDialog('shortcuts')}><Keyboard size={17} /></button>
            <button className="icon-button" disabled={preview} title={t("撤销", "Undo", "Rückgängig")} aria-label={t("撤销", "Undo", "Rückgängig")} onMouseDown={event => event.preventDefault()} onClick={() => editor.current?.undo()}><Undo2 size={17} /></button>
            <button className="icon-button" disabled={preview} title={t("重做", "Redo", "Wiederholen")} aria-label={t("重做", "Redo", "Wiederholen")} onMouseDown={event => event.preventDefault()} onClick={() => editor.current?.redo()}><Redo2 size={17} /></button>
          </div>
          <div className="paper-scroller">
            <article className={`paper ${preview ? 'reading' : ''}`}>
              <div className="document-heading">
                <input className="document-title" aria-label={t("草稿标题", "Draft title", "Titel des Entwurfs")} placeholder={t("未命名草稿", "Untitled draft", "Unbenannter Entwurf")} readOnly={preview} value={active.title} onChange={event => { const title = event.target.value; setWorkspace(current => ({ ...current, drafts: current.drafts.map(draft => draft.id === active.id ? { ...draft, title, updatedAt: Date.now() } : draft) })); }} />
                <div className="document-meta">
                  <span className="category-pill">{categoryLabel(active.category)}</span>
                  {chapterCount > 0 && <><span>{countLabel(chapterCount, '章', 'chapter', 'Kapitel')}</span><span className="meta-dot">·</span></>}
                  {headings.length > chapterCount && <><span>{countLabel(headings.length - chapterCount, '节', 'section', 'Abschnitt', 'Abschnitte')}</span><span className="meta-dot">·</span></>}
                  <span>{countLabel(formulaCount, '条公式', 'equation', 'Formel', 'Formeln')}{drawingAssets.length > 0 && ' · ' + countLabel(drawingAssets.length, '张手绘图', 'drawing', 'Zeichnung', 'Zeichnungen')}</span>
                </div>
              </div>
              <div className="paper-rule" />
              <MathEditor ref={editor} documentId={active.id} content={active.content} onChange={updateContent} onMathSelect={selectMath} readOnly={preview} onEditDrawing={openDrawing} shortcutPreferences={shortcutPreferences} equationNumbering={equationNumbering} />
              {!preview && !allLatex.trim() && selected?.kind === 'align' && <div className="math-guide">
                <span>{t("直接输入公式", "Type an equation", "Formel eingeben")}</span><span><kbd>\</kbd>{t(" 选符号", " Symbols", " Symbole")}</span><span><kbd>Enter</kbd>{t(" 换行", " New line", " Neue Zeile")}</span><span><kbd>Esc</kbd>{t(" 写文字", " Text", " Text")}</span>
              </div>}
            </article>
          </div>
        </main>

        {inspector && <aside className="source-panel">
          {favoritesOpen && !preview
            ? <FavoritePanel key={dialog ?? 'idle'} onInsert={insertLibrarySymbol} onLibrary={() => setDialog('symbols')} onClose={() => setFavoritesOpen(false)} />
            : <>
              <div className="source-panel-heading">
                <div><Code2 size={17} /><strong>LaTeX</strong></div>
                {!preview && <button className="favorites-trigger" title={t("打开收藏模板", "Show favorites", "Favoriten anzeigen")} onMouseDown={event => event.preventDefault()} onClick={() => setFavoritesOpen(true)}><Star size={15} />{t("收藏", "Favorites", "Favoriten")}</button>}
              </div>
              <div className="source-tabs" role="tablist" aria-label={t("LaTeX 源码范围", "LaTeX source view", "LaTeX-Ansicht")}><button role="tab" aria-selected={sourceTab === 'formula'} className={sourceTab === 'formula' ? 'active' : ''} onClick={() => setSourceTab('formula')}>{t("当前公式", "Equation", "Formel")}</button><button role="tab" aria-selected={sourceTab === 'document'} className={sourceTab === 'document' ? 'active' : ''} onClick={() => setSourceTab('document')}>{t("全文源码", "Full source", "Quelltext")}</button></div>
              {sourceTab === 'formula' ? selected ? <div className="source-content">
                <div className="source-caption"><span>{kindNames[selected.kind]}</span><code>{kindWrappers[selected.kind]}</code></div>
                <SourceEditor key="formula" aria-label={t("当前公式 LaTeX 源码", "Equation LaTeX source", "LaTeX-Quelltext der Formel")} readOnly={preview} value={source} onFocus={() => { sourceFocused.current = true; }} onBlur={() => { sourceFocused.current = false; const current = selectedRef.current; if (current) setSource(current.kind === 'align' ? formatAlignBody(current.latex) : current.latex); }} onChange={event => changeSource(event.target.value)} />
                <div className="source-hint"><span />{selected.kind === 'inline' ? t("修改代码，公式即时更新", "Edit the code to update the equation.", "Der Code aktualisiert die Formel direkt.") : selected.kind === 'display' ? t("Enter 转为多行推导；空格添加间距", "Enter starts a derivation. Space adds spacing.", "Enter startet eine Herleitung. Leertaste fügt Abstand ein.") : t("公式内 Enter 换行，空格添加间距；仅末行编号", "Enter adds a line. Space adds a gap. Only the last line is numbered.", "Enter für eine neue Zeile, Leertaste für Abstand. Nur die letzte Zeile wird nummeriert.")}</div>
                <button className="secondary-button source-copy" disabled={!allLatex.trim() || !selected.latex.trim()} onClick={copyFormula}><Clipboard size={15} />{t("复制当前公式", "Copy equation", "Formel kopieren")}</button>
                <div className="formula-kind-control"><label htmlFor="formula-kind">{t("公式类型", "Equation type", "Formeltyp")}</label><select id="formula-kind" value={selected.kind} disabled={preview} onChange={event => editor.current?.updateMath(selected.pos, selected.latex, event.target.value as MathKind)}><option value="inline">{t("行内公式 · $", "Inline math · $", "Inline-Formel · $")}</option>{selected.kind === 'display' && <option value="display" disabled>{t("已有独立公式 · $$", "Display math · $$", "Abgesetzte Formel · $$")}</option>}<option value="align">{t("多行推导 · align", "Derivation · align", "Herleitung · align")}</option></select></div>
              </div> : <div className="source-empty"><div><Braces size={28} /></div><h3>{t("每个公式，都有源码", "Equation source", "Formelquelltext")}</h3><p>{t("点击草稿中的任意公式，", "Click an equation to view", "Eine Formel anklicken, um")}<br />{t("在这里查看或修改它的 LaTeX。", "or edit its LaTeX here.", "ihren LaTeX-Code zu bearbeiten.")}</p><button className="secondary-button" onClick={() => insertMath('align')}><Plus size={15} />{t("写一个推导", "Start a derivation", "Herleitung beginnen")}</button></div> : <div className="source-content full-source">
                <div className="source-caption"><span>{t("可直接粘贴到 Overleaf", "Ready for Overleaf", "Bereit für Overleaf")}</span><span className="readonly-tag">{t("只读", "Read only", "Schreibgeschützt")}</span></div>
                <SourceEditor key="document" aria-label={t("全文 LaTeX 源码", "Full LaTeX source", "Gesamter LaTeX-Quelltext")} readOnly value={allLatex} />
                <button className="secondary-button source-copy" onClick={copySelection}><Clipboard size={15} />{t("复制选中内容", "Copy selection", "Auswahl kopieren")}</button>
                {drawingAssets.length > 0 && <button className="image-export-note" onClick={exportWithImages}><FileArchive size={15} /><span>{t('包含 ', 'Includes ', 'Enthält ') + countLabel(drawingAssets.length, '张手绘图', 'drawing', 'Zeichnung', 'Zeichnungen')}<br /><strong>{t("导出代码与图片 ZIP", "Export code and figures as ZIP", "Code und Bilder als ZIP exportieren")}</strong></span></button>}
              </div>}
              {!preview && <div className="source-panel-bottom">
                <button className="import-button" onClick={() => { setImportMode('formula'); setDialog('import'); }}><span><Code2 size={16} /><strong>{t("粘贴 LaTeX", "Paste LaTeX", "LaTeX einfügen")}</strong></span><ArrowRight size={15} /></button>
              </div>}
            </>}
        </aside>}
      </div>
    </div>

    {!preview && <MathDock insert={insertTemplate} onLibrary={openLibrary} onCommand={runFormulaTool}
      formula={!!selected} inline={selected?.kind === 'inline'} alignment={selected?.alignment ?? 'left'} />}

    {pdfProgress ? <div className="toast" role="status"><FileDown size={16} />{pdfProgress}</div>
      : toast && <div className="toast" role={toast.warning ? 'alert' : 'status'}>
        {toast.warning ? <CircleAlert size={16} /> : <Check size={16} />}{toast.message}
      </div>}
    {storageWarning && <div className="storage-warning" role="alert">{storageWarning}<button onClick={exportBackup}>{t("导出当前草稿", "Export drafts", "Entwürfe exportieren")}</button><button onClick={reloadLocalWorkspace}>{t("重新载入本地版本", "Reload local drafts", "Lokal neu laden")}</button><button onClick={saveCurrentVersion}>{t("用此版本覆盖保存", "Overwrite with this version", "Mit dieser Version überschreiben")}</button></div>}
    <input type="file" accept="application/json,.json" hidden ref={fileInput} onChange={event => { const file = event.target.files?.[0]; if (file) void restoreBackup(file); event.target.value = ''; }} />

    {dialog === 'calculator' && <Modal title={calculatorTitle} onClose={closeDialog} studio>
      <MatrixCalculator onInsert={insertLibrarySymbol} onCopy={copy} current={selected?.latex} shortcuts={shortcutPreferences} />
    </Modal>}
    {dialog === 'shortcuts' && <Modal title={t("公式快捷键设置", "Equation shortcuts", "Formelkürzel")} onClose={closeDialog} wide>
      <ShortcutSettings value={shortcutPreferences} onChange={setShortcutPreferences} onNotify={notify} />
    </Modal>}
    {dialog === 'symbols' && <Modal title={t("数学与理论物理符号库", "Math and physics symbols", "Mathematische und physikalische Symbole")} onClose={closeDialog} studio>
      <SymbolLibrary onInsert={insertLibrarySymbol} currentFormula={!allLatex.trim() || !selected?.latex.trim() ? undefined : selected.kind === 'align' ? `\\begin{aligned}${previewAlignBody(selected.latex)}\\end{aligned}` : selected?.latex} onNotify={notify} />
    </Modal>}
    {dialog === 'drawing' && <Modal title={editingDrawing ? t("编辑手绘图", "Edit drawing", "Zeichnung bearbeiten") : t("手绘画板", "Drawing pad", "Zeichenbrett")} onClose={closeDialog} studio>
      <DrawingPad initialDrawing={editingDrawing?.asset.drawing} initialCaption={editingDrawing?.asset.caption}
        shortcutPreferences={shortcutPreferences} onInsert={insertDrawing} onNotify={notify} />
    </Modal>}

    {dialog === 'import' && <Modal title={t("从 LaTeX 开始", "Import LaTeX", "LaTeX importieren")} onClose={closeDialog} wide>
      <p className="modal-description">{t("粘贴已有代码，让想法在草稿中继续。", "Paste LaTeX to continue working in your draft.", "Zum Weiterarbeiten LaTeX-Code einfügen.")}</p>
      <div className="import-tabs"><button className={importMode === 'formula' ? 'active' : ''} onClick={() => setImportMode('formula')}>{t("插入一个公式", "Insert equation", "Formel einfügen")}</button><button className={importMode === 'document' ? 'active' : ''} onClick={() => setImportMode('document')}>{t("导入文字与公式", "Import text and equations", "Text und Formeln importieren")}</button></div>
      <label className="input-label" htmlFor="import-source">{t("LaTeX 代码", "LaTeX code", "LaTeX-Code")}</label>
      <textarea id="import-source" className="import-source" value={importSource} onChange={event => setImportSource(event.target.value)} placeholder={importMode === 'formula' ? '\\frac{-b\\pm\\sqrt{b^2-4ac}}{2a}' : t("设 $x>0$，我们有：\n$$f(x)=x^2$$", "For $x>0$ we have\n$$f(x)=x^2$$", "Für $x>0$ gilt\n$$f(x)=x^2$$")} spellCheck={false} />
      {importMode === 'formula' ? <><div className="import-kind-row"><label htmlFor="import-kind">{t("无定界符时按此类型插入", "Without delimiters", "Ohne Begrenzer")}</label><select id="import-kind" value={importKind} onChange={event => setImportKind(event.target.value as MathKind)}><option value="inline">{t("行内公式", "Inline math", "Inline-Formel")}</option><option value="align">{t("多行推导（也支持单行）", "Derivation (one or more lines)", "Herleitung (eine oder mehrere Zeilen)")}</option></select></div><div className="import-preview"><span>{t("公式预览", "Preview", "Vorschau")}</span>{importSource.trim() ? <FormulaPreview value={parsedImport.latex} kind={parsedImport.kind === 'inline' ? 'inline' : 'align'} /> : <p>{t("输入代码后，预览会出现在这里", "Enter code for a preview", "Code für Vorschau eingeben")}</p>}</div></> : <p className="import-note">{t("把正文片段导入新草稿。单独成行的 \\section 和 \\subsection 会成为章、节标题。支持文字、$行内公式$、$$独立公式$$ 和 align。请省略导言区。", "Import a document fragment without its preamble. Use \\section or \\subsection on separate lines for headings. Text, $inline math$, $$display math$$ and align are supported.", "Ein Textfragment ohne Präambel importieren. \\section und \\subsection in eigenen Zeilen erzeugen Überschriften. Text, $Inline-Formeln$, $$abgesetzte Formeln$$ und align werden unterstützt.")}</p>}
      <div className="modal-actions"><button className="secondary-button" onClick={closeDialog}>{t("取消", "Cancel", "Abbrechen")}</button><button className="primary-button" disabled={!importSource.trim()} onClick={confirmImport}>{importMode === 'formula' ? t("插入公式", "Insert equation", "Formel einfügen") : t("创建草稿", "Create draft", "Entwurf erstellen")}<ArrowRight size={15} /></button></div>
    </Modal>}
    {dialog === 'help' && <Modal title={t("使用指南与快捷键", "Help and shortcuts", "Hilfe und Tastenkürzel")} onClose={closeDialog}>
      <p className="modal-description">{t("在「章节」中添加章和节、转换已有标题或跳转到目录中的任一节。预览公式可按章、按节或连续编号，复制到 Overleaf 后由论文模板编号。", "Use Chapters to add headings, navigate and choose preview numbering. In Overleaf, your document class controls numbering.", "Unter „Kapitel“ lassen sich Überschriften hinzufügen, ansteuern und die Nummerierung der Vorschau festlegen. In Overleaf gilt die Nummerierung des Dokuments.")}</p>
      <div className="help-steps"><div><span>01</span><p><strong>{t("新建后直接写公式", "Start with math", "Direkt mit Formeln beginnen")}</strong>{t("按 Esc 或点「文字」写说明。从「插入」中选择行内公式或多行推导。", "Press Esc or choose Text to write a note. Use Insert for inline math and derivations.", "Mit Esc oder „Text“ schreiben Sie eine Anmerkung. „Einfügen“ bietet Inline-Formeln und Herleitungen.")}</p></div><div><span>02</span><p><strong>{t("按 Enter 继续推导", "Press Enter for a new line", "Neue Zeile mit Enter")}</strong>{t("Enter 新增一行，空格插入数学间距。也可以在右侧「当前公式」中修改 LaTeX。", "Space adds math spacing. Edit LaTeX in the equation panel on the right.", "Die Leertaste fügt mathematische Abstände ein. Rechts können Sie den LaTeX-Code der Formel bearbeiten.")}</p></div><div><span>03</span><p><strong>{t("带着结果回到论文", "Move your work to Overleaf", "Nach Overleaf übertragen")}</strong>{t("多行推导导出为 align，前面的行自动添加 nonumber，只在最后一行编号。", "Derivations use align. Every line except the last gets a nonumber command.", "Herleitungen verwenden align. Alle Zeilen außer der letzten erhalten den Befehl nonumber.")}</p></div></div>
      <div className="shortcut-list"><span>{t("插入推导", "Insert derivation", "Herleitung einfügen")}<kbd>Ctrl / ⌘ ⇧ M</kbd></span><span>{t("推导内换行", "New line", "Neue Zeile")}<kbd>Enter</kbd></span><span>{t("空行 / 行首回上一行", "Join previous line at line start", "Am Zeilenanfang verbinden")}<kbd>Backspace</kbd></span><span>{t("数学间距", "Math spacing", "Abstand")}<kbd>Space</kbd></span><span>{t("展开 / 收起源码", "Toggle source", "Quelltext ein/aus")}<kbd>Ctrl / ⌘ ⇧ L</kbd></span><span>{t("保存草稿", "Save draft", "Entwurf speichern")}<kbd>Ctrl / ⌘ S</kbd></span><span>{t("离开公式，继续写字", "Return to text", "Zurück zum Text")}<kbd>Esc</kbd></span><span>{t("撤销 / 重做", "Undo / redo", "Rückgängig / Wiederholen")}<kbd>Ctrl / ⌘ Z</kbd></span></div>
      <button className="secondary-button" onClick={() => setDialog('shortcuts')}><Keyboard size={15} />{t("设置符号快捷键", "Symbol shortcuts", "Symbolkürzel")}</button>
      <p className="help-note">{t("公式默认靠左。点底部排版栏可切换左、中、右对齐，或按各行的等号对齐。选中符号可调整字体、字号和颜色。没有选区时，样式用于后续输入，「清除格式」作用于当前公式。「清空公式」会移除内容，可撤销。彩色公式导入 Overleaf 时需加载 xcolor。", "Use the bottom toolbar to align equations to the left, center, right or at equals signs. Font, size and color apply to the selection or to new input. Without a selection, Clear formatting applies to the whole equation. Clearing content can be undone. Load xcolor in Overleaf for colors.", "Die untere Leiste richtet Formeln links, mittig, rechts oder am Gleichheitszeichen aus. Schrift, Größe und Farbe gelten für die Auswahl oder die nächste Eingabe. Ohne Auswahl entfernt „Formatierung löschen“ die Formatierung der ganzen Formel. Das Leeren der Formel lässt sich rückgängig machen. Für Farben in Overleaf xcolor laden.")}</p>
      <p className="help-note">{t("右上角「⋯ → 导出 PDF」会自动把章、节标题做成两级书签。打开 PDF 阅读器的目录侧栏即可跳转。没有章节时，草稿标题会成为首页书签。", "Export PDF in the ⋯ menu creates bookmarks from chapters and sections. Without headings, the title becomes the first bookmark.", "„PDF exportieren“ im Menü ⋯ erstellt Lesezeichen für Kapitel und Abschnitte. Ohne Überschriften wird der Titel zum ersten Lesezeichen.")}</p>
      <p className="help-note">{t("草稿和画板都保留直接输入的字母。输入 ", "In the editor and drawing pad, ", "Im Editor und auf dem Zeichenbrett ergibt ")}<code>in</code>{t(" 会得到两个字母，输入 ", " stays as letters. Type ", " zwei Buchstaben. Geben Sie ")}<code>\in</code>{t(" 再按空格会得到 ∈。横排候选可用数字键选择。底部点「全览」可展开所有快捷符号，悬停可放大。右键点击底部、符号库或收藏中的符号，第一行设置快捷键，第二行查看或复制 TeX。", " then Space for ∈. Use number keys for suggestions. Expand the symbol bar to see all symbols, hover to enlarge, and right-click to set a shortcut or copy TeX.", " und ein Leerzeichen für ∈ ein. Zifferntasten wählen Vorschläge. Die Symbolleiste lässt sich erweitern. Mit der Maus vergrößern Sie ein Symbol, per Rechtsklick legen Sie ein Kürzel fest oder kopieren TeX.")}</p>
      <p className="help-note">{t("在「手绘画板」选择「文字」后点一下画纸。在同一文字框中用「行内」和「多行推导」插入公式，按 Esc 返回文字。点「完成」或按 Ctrl / ⌘ + Enter 保存标注。双击标注可修改，拖动右下角可缩放。", "On the drawing pad, select Text and click the canvas. Add inline math or derivations and press Esc to return to text. Save with Done or Ctrl / ⌘ + Enter. Double-click to edit and drag the lower-right corner to resize.", "Wählen Sie auf dem Zeichenbrett „Text“ und klicken Sie auf die Fläche. Fügen Sie Formeln ein und kehren Sie mit Esc zum Text zurück. „Fertig“ oder Strg / ⌘ + Enter speichert die Beschriftung. Ein Doppelklick öffnet sie erneut, die untere rechte Ecke ändert die Größe.")}</p>
      <p className="help-note">{t("双击草稿中的图片可重开画板。JSON 备份保留可编辑的文字、公式、图形和笔迹。「更多 → 导出 LaTeX 与图片」可下载代码和 PNG。在 Overleaf 中建议加载 amsmath 和 amssymb 以支持多行推导和物理符号。图片需要 graphicx，中文说明需要项目已配置中文支持。", "Double-click a drawing to edit it. JSON backups keep drawings and formulas editable. Export LaTeX and figures to download PNGs with the code. Load amsmath and amssymb in Overleaf, graphicx for images and Chinese support for Chinese text.", "Ein Doppelklick öffnet die Zeichnung. JSON-Sicherungen erhalten bearbeitbare Zeichnungen und Formeln. Der Export mit Abbildungen liefert LaTeX und PNG-Dateien. Verwenden Sie in Overleaf amsmath und amssymb, für Bilder graphicx und bei Bedarf Unterstützung für chinesischen Text.")}</p>
      <p className="help-note">{t('点击顶部计算器，在矩阵中输入实数或复数（例如 1+2i），填完后自动显示乘积。','Use the calculator in the top bar to multiply matrices. Fill the cells with real or complex values such as 1+2i. The product appears automatically.', 'Der Rechner in der oberen Leiste multipliziert Matrizen. Nach Eingabe aller reellen oder komplexen Werte wie 1+2i erscheint das Produkt automatisch.')}</p>
      <div className="modal-actions"><button className="primary-button" onClick={closeDialog}>{t("开始写作", "Start writing", "Loslegen")}<ArrowRight size={15} /></button></div>
    </Modal>}
    {dialog === 'delete' && <Modal title={t("删除这份草稿？", "Delete this draft?", "Entwurf löschen?")} onClose={closeDialog}><p className="modal-description"><strong>{active.title || t("未命名草稿", "Untitled draft", "Unbenannter Entwurf")}</strong>{t(' 将从本地草稿列表中删除。你可以先通过更多菜单导出备份。', ' will be removed from local drafts. You can export a backup from the More menu first.', ' wird aus den lokalen Entwürfen gelöscht. Über das Menü „Weitere Aktionen“ lässt sich vorab eine Sicherung exportieren.')}</p><div className="modal-actions"><button className="secondary-button" onClick={closeDialog}>{t("保留草稿", "Keep draft", "Entwurf behalten")}</button><button className="danger-button" onClick={deleteDraft}>{t("删除草稿", "Delete draft", "Entwurf löschen")}</button></div></Modal>}
  </div>
  </SymbolMenuProvider>;
}
