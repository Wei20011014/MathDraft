import { t } from '../lib/i18n';
import { symbolName } from '../lib/symbolNames';
import { useLanguage } from './LanguageSwitcher';
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { BookmarkPlus, Check, Keyboard, Plus, Search, Star, Trash2, X } from 'lucide-react';
import { MathfieldElement } from 'mathlive';
import { useSymbolMenu } from './SymbolMenu';
import {
  SYMBOL_CATEGORIES, SYMBOL_TEMPLATES, loadSymbolPreferences, saveSymbolPreferences, searchSymbols,
  type SymbolCategory, type SymbolPreferences, type SymbolTemplate,
} from '../lib/symbols';
import './symbol-library.css';
import { DOCK_GROUPS } from '../lib/dockCatalog';

// One observer per open library. Keep all buttons accessible to the keyboard
// while mounting MathLive only for the viewport and a spare row on either side.
export function createPreviewObserver() {
  const callbacks = new Map<Element, (visible: boolean) => void>();
  let observer: IntersectionObserver | undefined;
  return (host: HTMLElement, callback: (visible: boolean) => void) => {
    observer ??= new IntersectionObserver(entries => {
      for (const entry of entries) callbacks.get(entry.target)?.(entry.isIntersecting);
    }, { root: host.closest('.symbol-grid'), rootMargin: '130px 0px' });
    callbacks.set(host, callback);
    observer.observe(host);
    return () => {
      callbacks.delete(host);
      observer?.unobserve(host);
      if (!callbacks.size) { observer?.disconnect(); observer = undefined; }
    };
  };
}

export const SymbolPreview = memo(function SymbolPreview({ latex, name, observe }: {
  latex: string; name: string; observe: ReturnType<typeof createPreviewObserver>;
}) {
  useLanguage();
  const host = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => observe(host.current!, setVisible), [observe]);
  useLayoutEffect(() => {
    if (!visible) return;
    const box = host.current!;
    const math = new MathfieldElement();
    math.readOnly = true;
    // A card preview must let the surrounding insert button receive clicks.
    // MathLive's shadow content otherwise remains an interactive hit target.
    math.inert = true;
    math.mathVirtualKeyboardPolicy = 'manual';
    math.setAttribute('tabindex', '-1');
    math.setAttribute('aria-hidden', 'true');
    math.value = latex;
    box.append(math);
    // Measure the rendered expression, including tall matrices. Transforms
    // leave the natural dimensions and the grid's scroll position unchanged.
    const resize = new ResizeObserver(() => {
      if (!box.clientWidth || !math.offsetWidth) return;
      const scale = Math.min(1, (box.clientWidth - 8) / math.offsetWidth, (box.clientHeight - 6) / math.offsetHeight);
      math.style.transform = `scale(${scale})`;
    });
    resize.observe(box);
    resize.observe(math);
    return () => { resize.disconnect(); math.remove(); };
  }, [visible, latex]);
  return <span className="symbol-card-preview" aria-label={name + t('预览', ' preview', ' · Vorschau')} ref={host} />;
});

type CategoryFilter = SymbolCategory | 'all' | 'favorites';
interface SymbolLibraryProps {
  onInsert: (latex: string) => void;
  currentFormula?: string;
  onNotify?: (message: string) => void;
}

export default function SymbolLibrary({ onInsert, currentFormula, onNotify }: SymbolLibraryProps) {
  useLanguage();
  const { openSymbolMenu, openSymbolShortcut, insertSymbol } = useSymbolMenu();
  const [initial] = useState(loadSymbolPreferences);
  const [preferences, setPreferences] = useState<SymbolPreferences>(initial.data);
  const preferencesRef = useRef(preferences);
  const snapshot = useRef(initial.snapshot);
  const blocked = useRef(Boolean(initial.warning));
  const [warning, setWarning] = useState(initial.warning ?? '');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<CategoryFilter>('common');
  const [customName, setCustomName] = useState('');
  const [showCustom, setShowCustom] = useState(false);
  const [removeId, setRemoveId] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const grid = useRef<HTMLDivElement>(null);
  const observe = useMemo(createPreviewObserver, []);
  const templates = useMemo(() => [...SYMBOL_TEMPLATES, ...preferences.custom], [preferences.custom]);
  const favorites = useMemo(() => new Set(preferences.favorites), [preferences.favorites]);
  const visible = useMemo(() => {
    if (query.trim()) return searchSymbols(query, templates);
    if (category === 'favorites') return templates.filter(template => favorites.has(template.id));
    if (category === 'all') return templates;
    const palette = DOCK_GROUPS.find(group => group.id === category);
    if (palette) return palette.items.map(item => item.template);
    return templates.filter(template => template.category === category);
  }, [category, favorites, query, templates]);
  const fieldTheory = !query.trim() && ['field', 'spinor', 'gauge', 'propagator', 'scattering', 'functional'].includes(category);

  useLayoutEffect(() => {
    if (grid.current) grid.current.scrollTop = 0;
  }, [category, query]);

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(''), 2500);
    return () => clearTimeout(timer);
  }, [message]);

  function commit(next: SymbolPreferences) {
    preferencesRef.current = next;
    setPreferences(next);
    if (blocked.current) return false;
    const result = saveSymbolPreferences(next, snapshot.current);
    if (result.snapshot !== undefined) { snapshot.current = result.snapshot; return true; }
    if (result.warning) { blocked.current = true; setWarning(result.warning); }
    return false;
  }

  function toggleFavorite(template: SymbolTemplate) {
    const data = preferencesRef.current;
    const next = new Set(data.favorites);
    if (next.has(template.id)) next.delete(template.id); else next.add(template.id);
    commit({ ...data, favorites: [...next] });
  }

  function chooseCategory(next: CategoryFilter) {
    if (grid.current) grid.current.scrollTop = 0;
    setCategory(next); setQuery(''); setRemoveId(null);
  }

  function saveCustom(event: React.FormEvent) {
    event.preventDefault();
    const name = customName.trim();
    const latex = currentFormula?.trim();
    if (!name || !latex) return;
    if (preferencesRef.current.custom.length >= 100) { setWarning(t('最多保存 100 个自定义模板。可以先移除不再需要的模板。', 'You can save up to 100 custom templates. Remove an unused template first.', 'Sie können bis zu 100 eigene Vorlagen speichern. Entfernen Sie zuerst eine ungenutzte Vorlage.')); return; }
    if (latex.length > 20_000) { setWarning(t('这条公式过长，暂不能保存为模板。', 'This formula is too long to save as a template.', 'Diese Formel ist zu lang für eine Vorlage.')); return; }
    const id = `custom-${crypto.randomUUID()}`;
    const template: SymbolTemplate = { id, name, category: 'custom', latex, preview: latex, keywords: [name] };
    const data = preferencesRef.current;
    const saved = commit({ ...data, custom: [template, ...data.custom], favorites: [...data.favorites, id] });
    setCustomName(''); setShowCustom(false); chooseCategory('custom');
    setMessage(saved ? t('已保存为自定义模板，并加入收藏', 'Template saved and added to favorites', 'Vorlage gespeichert und zu den Favoriten hinzugefügt') : t('模板已加入当前窗口，尚未保存到本地', 'Template added to this window only. It has not been saved locally.', 'Die Vorlage ist nur in diesem Fenster verfügbar und noch nicht lokal gespeichert.'));
    onNotify?.(saved ? t('公式已保存到符号库', 'Formula saved to the symbol library', 'Formel in der Symbolbibliothek gespeichert') : t('模板仅在当前窗口保留，请留意符号库提示', 'Template available in this window only. Check the symbol library for details.', 'Vorlage nur in diesem Fenster verfügbar. Beachten Sie den Hinweis in der Symbolbibliothek.'));
  }

  function removeCustom(id: string) {
    const data = preferencesRef.current;
    commit({ ...data, custom: data.custom.filter(template => template.id !== id), favorites: data.favorites.filter(item => item !== id) });
    setRemoveId(null); setMessage(t('已移除自定义模板', 'Custom template removed', 'Eigene Vorlage entfernt'));
  }

  return <section className="symbol-library" aria-label={t('数学与理论物理符号库', 'Math and theoretical physics symbols', 'Symbole für Mathematik und theoretische Physik')}>
    <p className="symbol-library-intro">{t('点击模板插入，按 ', 'Click a template to insert it. Press ', 'Klicken Sie zum Einfügen auf eine Vorlage. Mit ')}<kbd>Tab</kbd>{t(' 逐个填写。右键可设置快捷键或复制 TeX。', ' to move between fields. Right-click to set a shortcut or copy TeX.', ' zum nächsten Feld wechseln. Per Rechtsklick ein Kürzel festlegen oder TeX kopieren.')}</p>
    <div className="symbol-search-row">
      <label className="symbol-search"><Search size={16} /><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder={t('搜索矩阵元、ket、传播子、\\sum…', 'Search matrix element, ket, propagator, \\sum…', 'Matrixelement, Ket, Propagator, \\sum…')} aria-label={t('搜索数学和物理符号', 'Search math and physics symbols', 'Mathematische und physikalische Symbole suchen')} />{query && <button type="button" aria-label={t('清除符号搜索', 'Clear symbol search', 'Symbolsuche leeren')} onClick={() => setQuery('')}><X size={14} /></button>}</label>
      <button type="button" className={`symbol-favorites-toggle ${category === 'favorites' && !query ? 'active' : ''}`} onClick={() => chooseCategory('favorites')} aria-pressed={category === 'favorites' && !query} aria-label={t('查看收藏的符号', 'Show favorite symbols', 'Favorisierte Symbole anzeigen')}><Star size={15} /><span>{t('收藏', 'Favorites', 'Favoriten')}</span><small>{preferences.favorites.length}</small></button>
    </div>
    <div className="symbol-categories" role="group" aria-label={t('符号分类', 'Symbol categories', 'Symbolkategorien')}>
      <button type="button" className={category === 'all' && !query ? 'active' : ''} aria-pressed={category === 'all' && !query} onClick={() => chooseCategory('all')}>{t('全部', 'All', 'Alle')}</button>
      {SYMBOL_CATEGORIES.map(item => <button key={item.id} type="button" className={category === item.id && !query ? 'active' : ''} aria-pressed={category === item.id && !query} onClick={() => chooseCategory(item.id)}>{symbolName(item.name)}</button>)}
      <button type="button" className={category === 'custom' && !query ? 'active' : ''} aria-pressed={category === 'custom' && !query} onClick={() => chooseCategory('custom')}>{t('自定义', 'Custom', 'Eigene')}{preferences.custom.length > 0 && <span>{preferences.custom.length}</span>}</button>
    </div>
    {warning && <p className="symbol-library-warning" role="alert">{warning}</p>}
    <div className="symbol-results-caption"><span>{query.trim() ? t('搜索全部分类', 'Search all categories', 'Alle Kategorien durchsuchen') : category === 'favorites' ? t('你的常用收藏', 'Your favorites', 'Ihre Favoriten') : category === 'custom' ? t('你的公式模板', 'Your templates', 'Ihre Vorlagen') : category === 'all' ? t('全部符号与结构', 'All symbols and structures', 'Alle Symbole und Strukturen') : symbolName(SYMBOL_CATEGORIES.find(item => item.id === category)?.name ?? '')}</span><span>{visible.length}{t(' 项', visible.length === 1 ? ' item' : ' items', visible.length === 1 ? ' Eintrag' : ' Einträge')}</span></div>
    <div className="symbol-grid" ref={grid} aria-label={t('符号模板列表', 'Symbol templates', 'Symbolvorlagen')}>
      {visible.map(template => {
        const label = template.category === 'custom' ? template.name : symbolName(template.name);
        return <article className="symbol-card" key={template.id}
          onMouseDown={event => { if (event.button === 2) event.preventDefault(); }}
          onContextMenu={event => openSymbolMenu(event, template)}>
          <button type="button" className="symbol-insert" aria-haspopup="menu" onClick={() => insertSymbol(template, onInsert)}
            aria-label={t('插入', 'Insert ', 'Einfügen · ') + label} title={template.latex.replace(/#\?/g, '…')}>
            <SymbolPreview latex={template.preview} name={label} observe={observe} />
            <span className="symbol-card-name" title={label}>{label}</span>
            <span className="symbol-card-action"><Plus size={12} />{t('插入', 'Insert', 'Einfügen')}</span>
          </button>
          <button type="button" className="symbol-shortcut" title={t('设置快捷键', 'Set shortcut', 'Tastenkürzel festlegen')} aria-label={t(`设置${label}快捷键`, `Set shortcut for ${label}`, `Tastenkürzel für „${label}“ festlegen`)} onClick={() => openSymbolShortcut(template)}><Keyboard size={15} /></button>
          <button type="button" className={`symbol-star ${favorites.has(template.id) ? 'is-favorite' : ''}`} aria-label={favorites.has(template.id)
            ? t(`取消收藏${label}`, `Remove ${label} from favorites`, `„${label}“ aus den Favoriten entfernen`)
            : t(`收藏${label}`, `Add ${label} to favorites`, `„${label}“ zu den Favoriten hinzufügen`)} aria-pressed={favorites.has(template.id)} onClick={() => toggleFavorite(template)}><Star size={14} fill={favorites.has(template.id) ? 'currentColor' : 'none'} /></button>
          {template.category === 'custom' && <button type="button" className="symbol-remove" aria-label={t('移除模板', 'Remove template ', 'Vorlage entfernen · ') + label} onClick={() => setRemoveId(template.id)}><Trash2 size={13} /></button>}
          {removeId === template.id && <div className="symbol-remove-confirm"><span>{t('移除这个模板？', 'Remove this template?', 'Vorlage entfernen?')}</span><div><button type="button" onClick={() => setRemoveId(null)}>{t('保留', 'Keep', 'Behalten')}</button><button type="button" className="symbol-remove-yes" onClick={() => removeCustom(template.id)}>{t('移除', 'Remove', 'Entfernen')}</button></div></div>}
        </article>;
      })}
      {!visible.length && <div className="symbol-empty"><Star size={27} /><strong>{query ? t('没有找到匹配的符号', 'No matching symbols', 'Keine passenden Symbole') : category === 'favorites' ? t('把常用符号放在这里', 'Keep favorite symbols here', 'Favoriten hier sammeln') : t('建立自己的公式工具箱', 'Create your own templates', 'Eigene Vorlagen erstellen')}</strong><p>{query ? t('试试中文、英文、德文名称或 LaTeX 命令。', 'Try a name in English, German or Chinese, or a LaTeX command.', 'Versuchen Sie einen deutschen, englischen oder chinesischen Namen oder einen LaTeX-Befehl.') : category === 'favorites' ? t('点击模板右上角的星标，即可加入收藏。', 'Click the star at the top right of a template to add it to favorites.', 'Klicken Sie auf den Stern oben rechts, um eine Vorlage zu den Favoriten hinzuzufügen.') : t('先选中草稿中的公式，再把它保存为模板。', 'Select a formula in your draft, then save it as a template.', 'Wählen Sie im Entwurf eine Formel aus und speichern Sie sie als Vorlage.')}</p>{query && <button type="button" onClick={() => { setQuery(''); setCategory('all'); }}>{t('查看全部符号', 'Show all symbols', 'Alle Symbole anzeigen')}</button>}</div>}
    </div>
    <div className="symbol-library-footer">
      <div className="symbol-footer-note">{fieldTheory ? <>
        <span>{t('自然单位 ℏ = c = 1 · 度规 (+, −, −, −)', 'Natural units ℏ = c = 1 · Metric (+, −, −, −)', 'Natürliche Einheiten ℏ = c = 1 · Metrik (+, −, −, −)')}</span>
        <small>{category === 'scattering' ? t('散射过程按 p₁ + p₂ → p₃ + p₄ 标记。', 'Scattering convention p₁ + p₂ → p₃ + p₄.', 'Streuprozesse mit p₁ + p₂ → p₃ + p₄.') :
          category === 'gauge' ? t('QED 顶角采用 Dμ = ∂μ + ieAμ 的约定。', 'QED vertex convention Dμ = ∂μ + ieAμ.', 'QED-Vertex mit Dμ = ∂μ + ieAμ.') : t('在 Overleaf 中加载 amsmath 和 amssymb。', 'Load amsmath and amssymb in Overleaf.', 'In Overleaf amsmath und amssymb laden.')}</small>
      </> : <>
        <span>{t('支持中文、英文、德文和 LaTeX 命令搜索', 'Search in English, German, Chinese or LaTeX', 'Suche auf Deutsch, Englisch, Chinesisch oder mit LaTeX')}</span>
        <small>{t('试试 Pauli、QFT、传播子或 \\gamma。命令区分大小写。', 'Try Pauli, QFT, propagator or \\gamma. Commands are case-sensitive.', 'Versuchen Sie Pauli, QFT, Propagator oder \\gamma. Bei Befehlen zählt die Groß- und Kleinschreibung.')}</small>
      </>}</div>
      <button type="button" className="symbol-save-current" disabled={!currentFormula?.trim()} onClick={() => setShowCustom(value => !value)} aria-expanded={showCustom} title={currentFormula?.trim() ? t('把当前公式保存为可重复使用的模板', 'Save the current formula as a reusable template', 'Aktuelle Formel als Vorlage speichern') : t('先选中草稿中的一条公式', 'Select a formula in your draft first', 'Zuerst eine Formel im Entwurf auswählen')}><BookmarkPlus size={15} />{t('保存当前公式', 'Save formula', 'Formel speichern')}</button>
    </div>
    {showCustom && <form className="symbol-custom-form" onSubmit={saveCustom}>
      <label htmlFor="custom-symbol-name">{t('模板名称', 'Template name', 'Vorlagenname')}</label><div><input id="custom-symbol-name" aria-label={t('自定义模板名称', 'Custom template name', 'Name der eigenen Vorlage')} value={customName} onChange={event => setCustomName(event.target.value)} maxLength={60} placeholder={t('例如：常用跃迁矩阵元', 'e.g. Transition matrix element', 'z. B. Übergangsmatrixelement')} autoFocus /><button type="submit" disabled={!customName.trim() || !currentFormula?.trim()}><Check size={14} />{t('保存模板', 'Save template', 'Vorlage speichern')}</button></div>
    </form>}
    {message && <p className="symbol-feedback" role="status"><Check size={13} />{message}</p>}
  </section>;
}
