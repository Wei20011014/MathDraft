import type { SymbolCategory, SymbolTemplate } from './symbols.ts'

/** Fixed notation previews itself. A template with holes supplies a filled example. */
export function physics(
  id: string, name: string, category: Exclude<SymbolCategory, 'custom'>, latex: string,
  keywords: string, preview: string = latex,
): SymbolTemplate {
  return { id, name, category, latex, preview, keywords: keywords.split(/\s+/) }
}
