import { t } from './i18n.ts';
import { browserStorage } from './browserStorage.ts';
import { SYMBOL_CATEGORIES, type SymbolCategory, type SymbolTemplate } from './symbolCatalog.ts';
import { DOCK_GROUPS, LEGACY_SCRIPT_TEMPLATES, SYMBOL_TEMPLATES } from './dockCatalog.ts';
import { symbolName } from './symbolNames.ts';

export { SYMBOL_CATEGORIES, SYMBOL_TEMPLATES, type SymbolCategory, type SymbolTemplate };

const quantumCategories = new Set<SymbolCategory>(['quantum', 'dirac', 'spin']);
const fieldCategories = new Set<SymbolCategory>(['field', 'spinor', 'gauge', 'propagator', 'scattering', 'functional']);
// Accept common package shorthand in searches, but insert portable delimiters.
const commandAliases: Record<string, string> = {
  ket: '\\ket', bra: '\\bra', 'inner-product': '\\braket', 'math-bold': '\\bm',
};
const greekCommands = new Map(SYMBOL_TEMPLATES.filter(t => t.category === 'greek').map(t => [t.name[0], t.latex]));

// Keep the index independent of the current UI language. A single template
// can appear on more than one panel under different names.
function translations(name: string) {
  return [symbolName(name, 'en'), symbolName(name, 'de')];
}
const localizedNames = new Map(SYMBOL_TEMPLATES.map(t => [t.id, {
  titles: translations(t.name), aliases: [] as string[],
}]));
const localizedCategories = new Map<SymbolCategory, string[]>(SYMBOL_CATEGORIES.map(c => [c.id, translations(c.name)]));
for (const group of DOCK_GROUPS) {
  const groupTitles = translations(group.title);
  for (const { template, name, matrix } of group.items) {
    const { aliases } = localizedNames.get(template.id)!;
    if (name !== template.name) aliases.push(...translations(name));
    aliases.push(...groupTitles);
    if (matrix) aliases.push('rows columns size ellipsis custom Zeilen Spalten Größe Auslassungspunkte');
  }
}

export function searchSymbols(query: string, templates: SymbolTemplate[] = SYMBOL_TEMPLATES): SymbolTemplate[] {
  const input = query.trim();
  if (!input) return templates;
  const lowerInput = input.toLowerCase();
  const terms = input.split(/\s+/).map(term =>
    term.replace(/^\p{Script=Greek}(?=[_^])/u, glyph => greekCommands.get(glyph) ?? glyph));
  const matches: {template: SymbolTemplate; score: number}[] = [];
  for (const template of templates) {
    const { category, name, latex, keywords, preview } = template;
    const label = SYMBOL_CATEGORIES.find(candidate => candidate.id === category)?.name ?? '自定义';
    const subject = fieldCategories.has(category) ? '量子场论 qft quantum field theory Quantenfeldtheorie'
      : quantumCategories.has(category) ? '量子力学 qm quantum mechanics Quantenmechanik' : '';
    const aliases = category === 'dirac' ? '狄拉克' : '';
    const localized = localizedNames.get(template.id);
    const titles = localized?.titles ?? [];
    const names = localized?.aliases ?? [];
    const categories = localizedCategories.get(category) ?? [];
    const text = [name, ...titles, ...names, ...categories, ...keywords, latex, preview, aliases, subject].join(' ');
    const folded = text.toLowerCase();
    const commands: string[] = latex.match(/\\[a-zA-Z]+/g) ?? [];
    const shorthand = commandAliases[template.id];
    let score = latex === input ? 20 : titles.some(n => n.toLowerCase() === lowerInput) ? 12 : 0;
    const found = terms.every(term => {
      // TeX control words and Greek glyphs are case-sensitive. In particular
      // \in must not match \int, and \Gamma must not match \gamma.
      const word = term.toLowerCase();
      if (/^\\[A-Za-z]+$/.test(term)) {
        if (!commands.includes(term) && !keywords.includes(term) && shorthand !== term) return false;
      } else if (term.startsWith('\\') || /^\p{Script=Greek}$/u.test(term)) {
        if (!text.includes(term)) return false;
      } else if (terms.length > 1 && /^[a-z]$/i.test(term)) {
        // A single-letter component in "Pauli x" is a variable, not the
        // final character of a word like "matrix" or an environment name.
        const words = [name, ...titles, ...names, ...keywords, latex].join(' ').match(/[A-Za-z]+/g);
        if (!words?.includes(term)) return false;
      } else if (!folded.includes(word) && label.toLowerCase() !== word) return false;
      if (latex === term || name === term || name.startsWith(term + ' ·') || shorthand === term) score += 10;
      else if (name.toLowerCase().includes(word) || titles.some(n => n.toLowerCase().includes(word))) score += 4;
      else if (keywords.some(key => key.toLowerCase() === word) || commands.includes(term)) score += 2;
      return true;
    });
    if (found) matches.push({template, score});
  }
  // While a command is still being typed, suggest completions. A complete
  // command always wins over a longer command with the same prefix.
  if (!matches.length && /^\\[A-Za-z]+$/.test(input)) {
    return templates.filter(t => t.latex.includes(input) || commandAliases[t.id]?.startsWith(input));
  }
  return matches.sort((a, b) => b.score - a.score).map(match => match.template);
}

export interface SymbolPreferences { version: 1; favorites: string[]; custom: SymbolTemplate[] }
export interface SymbolStorage { getItem(key: string): string | null; setItem(key: string, value: string): void }
export const SYMBOL_STORAGE_KEY = 'mathdraft.symbol-library.v1';
export const emptySymbolPreferences = (): SymbolPreferences => ({ version: 1, favorites: [], custom: [] });

function validPreferences(value: unknown): value is SymbolPreferences {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as SymbolPreferences;
  return candidate.version === 1 && Array.isArray(candidate.favorites) && candidate.favorites.length <= Math.max(500, SYMBOL_TEMPLATES.length + 100)
    && candidate.favorites.every(id => typeof id === 'string')
    && Array.isArray(candidate.custom) && candidate.custom.length <= 100
    && new Set(candidate.custom.map(template => template?.id)).size === candidate.custom.length
    && candidate.custom.every(template => template && typeof template.id === 'string' && template.id.startsWith('custom-')
      && template.category === 'custom' && typeof template.name === 'string' && template.name.length <= 60
      && typeof template.latex === 'string' && template.latex.length <= 20_000
      && typeof template.preview === 'string' && template.preview.length <= 20_000
      && Array.isArray(template.keywords) && template.keywords.every(keyword => typeof keyword === 'string'));
}

export function loadSymbolPreferences(storage?: SymbolStorage): { data: SymbolPreferences; snapshot: string | null | undefined; warning?: string } {
  let snapshot: string | null | undefined;
  try {
    const target = storage ?? browserStorage;
    snapshot = target.getItem(SYMBOL_STORAGE_KEY);
    if (snapshot === null) return { data: emptySymbolPreferences(), snapshot };
    const data: unknown = JSON.parse(snapshot);
    if (!validPreferences(data)) throw new Error('Invalid symbol library');
    data.favorites = [...new Set(data.favorites.map(id => LEGACY_SCRIPT_TEMPLATES.get(id)?.id ?? id))];
    return { data, snapshot };
  } catch {
    return { data: emptySymbolPreferences(), snapshot, warning: t('无法读取符号收藏。本次更改仅在当前窗口保留，原收藏不会被覆盖。', 'Could not load favorite symbols. Changes are kept in this window only. Your saved favorites are unchanged.', 'Die Favoriten konnten nicht geladen werden. Änderungen gelten nur in diesem Fenster. Ihre gespeicherten Favoriten bleiben erhalten.') };
  }
}

export function saveSymbolPreferences(data: SymbolPreferences, expectedSnapshot: string | null | undefined, storage?: SymbolStorage): { snapshot?: string; warning?: string } {
  try {
    const target = storage ?? browserStorage;
    if (expectedSnapshot === undefined || target.getItem(SYMBOL_STORAGE_KEY) !== expectedSnapshot) {
      return { warning: t('符号收藏已在其他窗口变化。本次更改暂未保存，请重新打开符号库后重试。', 'Favorites changed in another window. Changes were not saved. Reopen the symbol library and try again.', 'Die Favoriten wurden in einem anderen Fenster geändert. Ihre Änderungen wurden nicht gespeichert. Öffnen Sie die Symbolbibliothek erneut.') };
    }
    if (expectedSnapshot !== null) {
      try {
        if (!validPreferences(JSON.parse(expectedSnapshot))) return { warning: t('本地符号收藏格式异常，原数据未被覆盖。', 'Invalid local favorites format. Your data is unchanged.', 'Das Format der lokalen Favoriten ist ungültig. Ihre Daten bleiben erhalten.') };
      } catch { return { warning: t('本地符号收藏格式异常，原数据未被覆盖。', 'Invalid local favorites format. Your data is unchanged.', 'Das Format der lokalen Favoriten ist ungültig. Ihre Daten bleiben erhalten.') }; }
    }
    if (!validPreferences(data)) return { warning: t('符号库已达到容量上限，无法保存更多模板。', 'The symbol library is full. Remove a template to save another.', 'Die Symbolbibliothek ist voll. Entfernen Sie eine Vorlage, um eine neue zu speichern.') };
    const snapshot = JSON.stringify(data);
    target.setItem(SYMBOL_STORAGE_KEY, snapshot);
    return { snapshot };
  } catch { return { warning: t('符号收藏保存失败。本次更改仅在当前窗口保留。', 'Could not save your favorite symbols. Changes are kept in this window only.', 'Die Favoriten konnten nicht gespeichert werden. Änderungen gelten nur in diesem Fenster.') }; }
}
