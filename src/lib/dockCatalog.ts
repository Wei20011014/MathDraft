import { BASE_TEMPLATES, type SymbolCategory, type SymbolTemplate } from './symbolCatalog.ts'
import { quickGroups } from './quickSymbols.ts'
import { structureGroups } from './quickStructures.ts'
import { markGroups } from './quickMarks.ts'

// Toolbar positions can change without invalidating saved favorites and chords.
// The same TeX may be useful in two panels but only needs one library record.
function symbolId(latex: string) {
  let hash = 2166136261
  for (const char of latex) hash = Math.imul(hash ^ char.codePointAt(0)!, 16777619)
  return 'dock-' + (hash >>> 0).toString(36)
}

const layout = [
  ['greek', '希腊', 'αβ', 29], ['structure', '结构', '√□', 37],
  ['physics', '物理', '⟨ψ|', 43], ['relation', '运算', '±≡', 29],
  ['special', '字符', 'ℏℝ', 30], ['accent', '重音', 'âẋ', 31],
  ['wide', '装饰', '⏞', 36], ['bracket', '括号', '( )', 35],
  ['integral', '积分', '∫∮', 36], ['operator', '算符', '∑∏', 37],
  ['matrix', '矩阵', '[⋮]', 43], ['arrow', '箭头', '⇌', 35],
] as const satisfies readonly (readonly [SymbolCategory, string, string, number])[]

const groups = [...quickGroups, ...structureGroups, ...markGroups]
const catalog = new Map(BASE_TEMPLATES.map(template => [template.latex, { ...template }]))

export const DOCK_GROUPS = layout.map(([id, name, icon, width]) => {
  const group = groups.find(item => item.id === id)!
  const items = group.items.map(item => {
    let template = catalog.get(item.latex)
    if (!template) {
      // These five buttons formerly inserted the dotted illustration. Reuse
      // their old identifiers so existing favorites and key bindings still work.
      const key = item.previous ?? item.latex
      template = {
        id: symbolId(key), category: id, name: item.name, latex: item.latex,
        preview: item.preview ?? item.latex.replaceAll('#?', '\\square '),
        keywords: [],
      }
      catalog.set(item.latex, template)
    }
    // Keep alternative button names and glyphs searchable when their TeX
    // resolves to an older template or appears in multiple groups.
    template.keywords = [...new Set([...template.keywords, item.label, item.name, group.name])]
    if (item.matrix) template.keywords.push('行数', '列数', '尺寸', '省略', '自定义', 'matrix')
    return { ...item, template }
  })
  return { id, name, icon, width, title: group.name, items }
})

export type DockEntry = typeof DOCK_GROUPS[number]['items'][number]
export const SYMBOL_TEMPLATES: SymbolTemplate[] = Array.from(catalog.values())
// Old shortcuts also contain a snapshot of the inserted LaTeX. Migrate
// only these two built-ins, leaving custom templates with a literal x alone.
export const LEGACY_SCRIPT_TEMPLATES = new Map([
  [symbolId('x^{#?}'), catalog.get('#?^{#?}')!],
  [symbolId('x_{#?}'), catalog.get('#?_{#?}')!],
])
export const MATRIX_CHOICES = new Map(DOCK_GROUPS.flatMap(group => group.items)
  .filter(entry => entry.matrix).map(entry => [entry.template.id, { spec: entry.matrix!, name: entry.name }]))

// Keep a single pair of braces per editable argument in copied TeX.
export function templateTex(latex: string) {
  return latex.replace(/\\placeholder\{\}/g, '#?').replace(/\{#\?\}|#\?/g, '{}')
}
