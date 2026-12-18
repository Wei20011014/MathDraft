import { formatAlignBody, previewAlignBody, splitAlignmentColumns, splitAlignmentStructure } from './alignment.ts'

/** Join two mathematical cells without fusing TeX control words or comments. */
function joinCells(previous: string, current: string): string {
  const left = previous.trimEnd()
  const right = current.trimStart()
  if (!left) return right
  if (!right) return left
  const lastLine = left.slice(left.lastIndexOf('\n') + 1)
  let endsInComment = false
  for (let at = 0; at < lastLine.length; at++) {
    if (lastLine[at] === '\\') { at++; continue }
    if (lastLine[at] === '%') { endsInComment = true; break }
  }
  return left + (endsInComment ? '\n' : ' ') + right
}

/**
 * Merge one outer alignment row into the previous row, column by column.
 * The removed boundary is the only row separator removed. A matrix, fraction,
 * extra equation column or explicit spacing on any other boundary stays intact.
 */
export function mergeAlignmentRow(body: string, rowIndex: number): string | null {
  const { rows, separators } = splitAlignmentStructure(previewAlignBody(body))
  if (!Number.isInteger(rowIndex) || rowIndex <= 0 || rowIndex >= rows.length) return null
  const previous = splitAlignmentColumns(rows[rowIndex - 1])
  const current = splitAlignmentColumns(rows[rowIndex])
  const columns = Math.max(previous.length, current.length)
  const merged = Array.from({ length: columns }, (_, column) => joinCells(previous[column] ?? '', current[column] ?? '')).join(' & ')
  rows.splice(rowIndex - 1, 2, merged)
  separators.splice(rowIndex - 1, 1)
  return formatAlignBody(rows.map((row, index) => row + (separators[index] ?? '')).join(''))
}
