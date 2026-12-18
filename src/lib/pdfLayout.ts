import { t } from './i18n.ts'
export type PdfFlowRow = { height: number; gap: number; keepNext?: boolean }
export type PdfPosition = { page: number; top: number }

/** Lay out once, then use these exact coordinates for both ink and destinations. */
export function paginate(rows: PdfFlowRow[], top: number, bottom: number): PdfPosition[] {
  const capacity = bottom - top
  let page = 0, cursor = top, groupEnd = -1
  return rows.map(({ height, gap }, index) => {
    if (height > capacity || !Number.isFinite(height) || height < 0) throw new Error(t('段落超出 PDF 页面高度', 'A paragraph exceeds the PDF page height', 'Ein Absatz überschreitet die PDF-Seitenhöhe'))
    let together = height
    // Measure each group once. For a derivation longer than a page, lock in
    // the rows that fit before considering the next page-sized chunk.
    if (index > groupEnd) {
      groupEnd = index
      while (rows[groupEnd].keepNext && groupEnd + 1 < rows.length) {
        const next = rows[groupEnd + 1]
        if (together + next.gap + next.height > capacity) break
        together += next.gap + next.height
        groupEnd++
      }
    }
    if (cursor > top && cursor + gap + together > bottom) {
      page++
      cursor = top
    }
    const position = { page, top: cursor + (cursor === top ? 0 : gap) }
    cursor = position.top + height
    return position
  })
}

type Word = { text?: string; width: number }
const closing = /^[，。、！：；？）】》」』”’…,.!?;:)\]}]$/u
const opening = /^[（【《「『“‘(\[{]$/u
const space = (word: Word) => word.text !== undefined && /^[ \t]+$/.test(word.text)

/** Words, CJK characters and inline formula images all share the same line box. */
export function wrapWords<T extends Word>(words: T[], maxWidth: number): T[][] {
  const lines: T[][] = []
  let line: T[] = [], width = 0
  function flush() {
    while (line.length && space(line[line.length - 1])) line.pop()
    lines.push(line)
    line = []
    width = 0
  }
  for (const word of words) {
    if (word.text === '\n') { flush(); continue }
    if (line.length && width + word.width > maxWidth) {
      const last = line.at(-1)!
      const carry = line.length > 1 && (opening.test(last.text ?? '') || closing.test(word.text ?? ''))
        && last.width + word.width <= maxWidth && !space(last) ? line.pop() : null
      flush()
      if (carry) { line.push(carry); width = carry.width }
    }
    if (!line.length && space(word)) continue
    line.push(word)
    width += word.width
  }
  if (line.length || !lines.length) flush()
  return lines
}

export function textTokens(value: string) {
  return value.replace(/\r\n?/g, '\n').match(/\n|[ \t]+|[a-zA-Z0-9]+(?:[-.'’][a-zA-Z0-9]+)*|\P{M}\p{M}*|\p{M}/gu) ?? []
}
