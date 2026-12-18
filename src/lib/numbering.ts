import type { JSONContent } from '@tiptap/core'
import { splitAlignmentRows } from './alignment.ts'
import { t } from './i18n.ts'

export type EquationNumbering = 'continuous' | 'chapter' | 'section'

export interface DocumentNumbering {
  headings: Array<{ pos: number; level: 2 | 3; number: string; title: string }>
  equations: Array<{ pos: number; label: string }>
  figures: Array<{ pos: number; label: string }>
}

/** Some older notebooks include a literal "01  Title" or "第一章" prefix. */
export function headingPrefix({ title, level, number }: DocumentNumbering['headings'][number]) {
  const manual = /^(?:第\s*[一二三四五六七八九十百零〇\d]+\s*[章节]|(?:Chapter|Kapitel|Section|Abschnitt)\s+\d+\b|\d{1,2}(?:\.\d+)*[、.．]?\s+)/i.test(title)
  return manual ? '' : level === 2 ? t('第 ' + number + ' 章', 'Chapter ' + number, 'Kapitel ' + number) : number
}

function headingTitle(node: JSONContent, level: 2 | 3): string {
  const title = (node.content ?? []).map(child => {
    if (child.type === 'mathInline') return child.attrs?.latex ?? ''
    return child.type === 'hardBreak' ? ' ' : child.text ?? ''
  }).join('').replace(/\s+/g, ' ').trim()
  return title || (level === 2 ? t('未命名章', 'Untitled chapter', 'Unbenanntes Kapitel')
    : t('未命名节', 'Untitled section', 'Unbenannter Abschnitt'))
}

/** Only an outer tag on the numbered (last) row overrides the preview label. */
function lastRowTag(latex: string): string | undefined {
  if (!latex.includes('\\tag')) return
  const row = splitAlignmentRows(latex).at(-1)!
  let groups = 0
  let environments = 0
  let tagStart = -1
  let starred = false
  // Tokenize escaped punctuation before checking braces or comments. A tag may
  // itself contain grouped TeX, such as \tag{A_{12}}.
  const tokens = /%[^\r\n]*|\\(?:begin|end)\s*\{[^{}]*\}|\\tag\*?\s*\{|\\(?:[A-Za-z@]+|[\s\S])|[{}]/g
  for (const match of row.matchAll(tokens)) {
    const token = match[0]
    if (token === '{') groups++
    else if (token === '}') {
      groups = Math.max(0, groups - 1)
      if (!groups && tagStart >= 0) {
        const tag = row.slice(tagStart, match.index)
        return starred ? tag : '(' + tag + ')'
      }
    } else if (token.startsWith('\\tag') && token.endsWith('{')) {
      if (!groups && !environments) {
        tagStart = match.index + token.length
        starred = token.startsWith('\\tag*')
      }
      groups++
    } else if (token.startsWith('\\begin') && token.endsWith('}')) environments++
    else if (token.startsWith('\\end') && token.endsWith('}')) environments = Math.max(0, environments - 1)
  }
}

/** Calculate preview labels from scratch. No numbering is written into the document. */
export function documentNumbering(doc: JSONContent, mode: EquationNumbering = 'chapter'): DocumentNumbering {
  const headings: DocumentNumbering['headings'] = []
  const equations: DocumentNumbering['equations'] = []
  const figures: DocumentNumbering['figures'] = []
  let chapter = 0
  let section = 0
  let hasChapter = false
  let equationCounter = 0
  let figureCounter = 0

  function visit(node: JSONContent, pos: number): number {
    const level = node.attrs?.level
    if (node.type === 'heading' && (level === 2 || level === 3)) {
      // An H3 before the first H2 is a standalone section. Allocate it a
      // top-level number so later chapters never reuse its equation labels.
      if (level === 2 || !hasChapter) {
        chapter++
        hasChapter = level === 2
        section = 0
        figureCounter = 0
        if (mode !== 'continuous') equationCounter = 0
      } else {
        section++
        if (mode === 'section') equationCounter = 0
      }
      headings.push({ pos, level, number: section ? chapter + '.' + section : String(chapter), title: headingTitle(node, level) })
    } else if (node.type === 'drawingImage') {
      // The same drawing may occur twice. Number each appearance by document position.
      figures.push({ pos, label: t('图 ', 'Figure ', 'Abbildung ') + (chapter ? chapter + '.' : '') + ++figureCounter })
    } else if (node.type === 'mathBlock' && node.attrs?.kind === 'align') {
      const tag = lastRowTag(String(node.attrs.latex ?? ''))
      const prefix = mode === 'continuous' || !chapter ? '' : mode === 'section' && section
        ? chapter + '.' + section + '.' : chapter + '.'
      equations.push({ pos, label: tag ?? '(' + prefix + ++equationCounter + ')' })
    }

    // ProseMirror uses UTF-16 offsets for text and a single unit for leaves.
    // A non-leaf, even an empty paragraph with no JSON content, has two edges.
    if (node.type === 'text') return node.text?.length ?? 0
    if (node.type === 'mathInline' || node.type === 'mathBlock' || node.type === 'drawingImage'
      || node.type === 'hardBreak' || node.type === 'horizontalRule') return 1
    let childPos = pos + 1
    for (const child of node.content ?? []) childPos += visit(child, childPos)
    return childPos + 1 - pos
  }

  // The root's opening token lies just outside document coordinates.
  visit(doc, -1)
  return { headings, equations, figures }
}
