import { t } from '../lib/i18n'
import { symbolName } from '../lib/symbolNames'
import { useLanguage } from './LanguageSwitcher'
import {
  createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState,
  type MouseEvent as ReactMouseEvent, type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { Copy, Keyboard, X } from 'lucide-react';
import { formatShortcutChord, type ShortcutPreferences } from '../lib/shortcuts';
import type { SymbolTemplate } from '../lib/symbols';
import { MATRIX_CHOICES, templateTex } from '../lib/dockCatalog';
import { MatrixPicker, type MatrixRequest } from './MatrixPicker';
import ShortcutSettings, { findTemplateBinding, type ShortcutSettingsProps } from './ShortcutSettings';
import './symbol-menu.css';

interface SymbolMenuControls {
  insertSymbol: (template: Pick<SymbolTemplate, 'id' | 'latex'>, insert: (latex: string) => void) => void;
  openSymbolMenu: (event: ReactMouseEvent<HTMLElement>, template: SymbolTemplate) => void;
  openSymbolShortcut: (template: SymbolTemplate) => void;
}

interface MenuPosition {
  template: SymbolTemplate;
  host: HTMLElement;
  x: number;
  y: number;
  keyboard: boolean;
}

const MenuContext = createContext<SymbolMenuControls | null>(null);

export function useSymbolMenu() {
  const controls = useContext(MenuContext);
  if (!controls) throw new Error('useSymbolMenu requires SymbolMenuProvider');
  return controls;
}

async function copyTex(code: string) {
  try {
    await navigator.clipboard.writeText(code);
    return true;
  } catch {
    // On file: or older WebKit, supply clipboard data without focusing a
    // temporary textarea, which would clear the current MathLive selection.
    let copied = false;
    function copy(event: ClipboardEvent) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!event.clipboardData) return;
      event.clipboardData.setData('text/plain', code);
      copied = true;
    }
    document.addEventListener('copy', copy, true);
    try { return document.execCommand('copy') && copied; }
    catch { return false; }
    finally { document.removeEventListener('copy', copy, true); }
  }
}

function ShortcutDialog({ close, ...settings }: ShortcutSettingsProps & { close: () => void }) {
  useLanguage();
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return <dialog className="modal modal-wide symbol-shortcut-dialog" ref={ref} aria-label={t('公式快捷键', 'Equation shortcuts', 'Formelkürzel')}
    onKeyDown={event => event.stopPropagation()}
    onCancel={event => { event.preventDefault(); event.stopPropagation(); close(); }}>
    <div className="modal-header">
      <h2>{t('公式快捷键', 'Equation shortcuts', 'Formelkürzel')}</h2>
      <button type="button" className="icon-button" aria-label={t('关闭快捷键设置', 'Close shortcut settings', 'Tastenkürzel-Einstellungen schließen')} onClick={close}><X size={19} /></button>
    </div>
    <ShortcutSettings {...settings} />
  </dialog>;
}

function SymbolMenu({ menu, value, close, onCopy }: {
  menu: MenuPosition;
  value: ShortcutPreferences;
  close: () => void;
  onCopy: (code: string) => void;
}) {
  const { openSymbolShortcut } = useSymbolMenu();
  useLanguage();
  const panel = useRef<HTMLDivElement>(null);
  const { template, x, y, keyboard } = menu;
  const binding = findTemplateBinding(value.bindings, template);
  const code = templateTex(template.latex);
  const choice = MATRIX_CHOICES.get(template.id);
  const label = choice ? `\\begin{${choice.spec.environment}} · ${t('选择尺寸…', 'Choose size…', 'Größe wählen…')}` : code;

  useLayoutEffect(() => {
    const box = panel.current!;
    const previous = document.activeElement as HTMLElement | null;
    const items = Array.from(box.querySelectorAll('button'));
    const place = () => {
      box.style.left = Math.max(6, Math.min(x, window.innerWidth - box.offsetWidth - 6)) + 'px';
      const bottom = window.innerHeight - box.offsetHeight - 6;
      box.style.top = Math.max(6, y <= bottom ? y : Math.min(y - box.offsetHeight, bottom)) + 'px';
    };
    place();
    if (keyboard) items[0].focus({ preventScroll: true });

    // Pointer use leaves the formula focused. Handle the menu keys before the
    // editor, the underlying panel's Escape handler, or a native dialog sees them.
    function keydown(event: KeyboardEvent) {
      if (event.isComposing) return;
      if (!['Escape', 'ArrowDown', 'ArrowUp', 'Home', 'End', 'Tab', 'Enter', ' '].includes(event.key)) {
        if (!event.ctrlKey && !event.metaKey && !event.altKey && event.key.length === 1) close();
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      if (event.key === 'Escape') { close(); return; }
      const current = items.indexOf(document.activeElement as HTMLButtonElement);
      if (event.key === 'Enter' || event.key === ' ') {
        items[Math.max(current, 0)].click();
        return;
      }
      const backward = event.key === 'ArrowUp' || (event.key === 'Tab' && event.shiftKey);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? 1
        : current < 0 ? Number(backward) : 1 - current;
      items[next].focus({ preventScroll: true });
    }
    function outside(event: MouseEvent) {
      if (box.contains(event.target as Node)) return;
      // Consume both the backdrop's mousedown and the subsequent click so
      // dismissal cannot insert another symbol or close the surrounding dialog.
      event.preventDefault();
      event.stopPropagation();
      if (event.type === 'click' || event.button !== 0) close();
    }
    window.addEventListener('keydown', keydown, true);
    window.addEventListener('mousedown', outside, true);
    window.addEventListener('click', outside, true);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', close, true);
    window.addEventListener('blur', close);
    return () => {
      window.removeEventListener('keydown', keydown, true);
      window.removeEventListener('mousedown', outside, true);
      window.removeEventListener('click', outside, true);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('blur', close);
      if (box.contains(document.activeElement)) previous?.focus({ preventScroll: true });
    };
  }, [menu, close, x, y, keyboard]);

  return <div ref={panel} role="menu" className="symbol-menu" aria-label={(template.category === 'custom' ? template.name : symbolName(template.name)) + t(' 符号菜单', ' symbol menu', ' · Symbolmenü')}
    onPointerDown={event => event.stopPropagation()} onMouseDown={event => event.preventDefault()}
    onContextMenu={event => event.preventDefault()}>
    <button type="button" role="menuitem" tabIndex={-1} onClick={() => openSymbolShortcut(template)}>
      <Keyboard size={15} /><span>{t('设置快捷键…', 'Set shortcut…', 'Tastenkürzel festlegen…')}</span>
      {binding && <kbd>{formatShortcutChord(binding.chord)}{!binding.enabled && t('（已禁用）', ' (disabled)', ' (inaktiv)')}</kbd>}
    </button>
    <button type="button" role="menuitem" tabIndex={-1} aria-label={t('复制 TeX ', 'Copy TeX ', 'TeX kopieren · ') + label}
      title={label} onClick={() => onCopy(code)}>
      <Copy size={14} /><span>TeX</span><code>{label}</code>
    </button>
  </div>;
}

export function SymbolMenuProvider({ children, value, onChange, onNotify }: Omit<ShortcutSettingsProps, 'initialTemplate'> & {
  children: ReactNode;
}) {
  const [menu, setMenu] = useState<MenuPosition | null>(null);
  const [target, setTarget] = useState<SymbolTemplate>();
  const [matrix, setMatrix] = useState<MatrixRequest>();
  const [notice, setNotice] = useState<{ host: HTMLElement; message: string }>();
  const close = useCallback(() => setMenu(null), []);
  const controls = useMemo<SymbolMenuControls>(() => ({
    insertSymbol(template, insert) {
      const choice = MATRIX_CHOICES.get(template.id);
      if (choice) setMatrix({ ...choice, accept: insert });
      else insert(template.latex);
    },
    openSymbolMenu(event, template) {
      event.preventDefault();
      event.stopPropagation();
      const anchor = event.currentTarget;
      const rect = anchor.getBoundingClientRect();
      const keyboard = event.button === 0 || (!event.clientX && !event.clientY);
      setMenu({
        template, keyboard, host: anchor.closest('dialog[open]') ?? document.body,
        x: keyboard ? rect.left : event.clientX, y: keyboard ? rect.bottom : event.clientY,
      });
    },
    openSymbolShortcut(template) { setMenu(null); setTarget(template); },
  }), []);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(undefined), 2400);
    return () => clearTimeout(timer);
  }, [notice]);
  function copy(code: string) {
    const { host, template } = menu!;
    close();
    const choice = MATRIX_CHOICES.get(template.id);
    if (choice) setMatrix({ ...choice, copy: true, accept: latex => deliver(host, templateTex(latex)) });
    else void deliver(host, code);
  }
  async function deliver(host: HTMLElement, code: string) {
    const message = await copyTex(code) ? t('TeX 已复制', 'TeX copied', 'TeX kopiert') : t('未能复制 TeX，请检查剪贴板权限', 'Could not copy TeX. Check clipboard permissions.', 'TeX konnte nicht kopiert werden. Bitte Zugriff auf die Zwischenablage prüfen.');
    // A native dialog in the drawing pad obscures the application's usual toast.
    if (host !== document.body && host.isConnected) setNotice({ host, message });
    else if (onNotify) onNotify(message);
    else setNotice({ host: document.body, message });
  }
  return <MenuContext.Provider value={controls}>
    {children}
    {matrix && createPortal(<MatrixPicker request={matrix} close={() => setMatrix(undefined)} />, document.body)}
    {menu && createPortal(<SymbolMenu menu={menu} value={value} close={close} onCopy={copy} />, menu.host)}
    {target && createPortal(<ShortcutDialog initialTemplate={target} value={value} onChange={onChange}
      onNotify={onNotify} close={() => setTarget(undefined)} />, document.body)}
    {notice && createPortal(<div role="status" className="toast">{notice.message}</div>, notice.host)}
  </MenuContext.Provider>;
}
