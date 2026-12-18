import { splitAlignmentColumns, splitAlignmentRows } from './alignment.ts'
import { isMatrixSize, MAX_MATRIX_CELLS } from './matrixSize.ts'

const matrixSpec = { shape: 'matrix', environment: 'bmatrix' } as const
const environments = new Set(['matrix', 'pmatrix', 'bmatrix', 'Bmatrix', 'vmatrix', 'Vmatrix', 'array'])

// Strip only spacing commands at the edges. A literal "\ " loses its meaning
// if String.trim() removes the space first.
function trimSpacing(source: string) {
  let first = -1, last = 0
  for (const token of source.matchAll(/\\(?:[A-Za-z@]+|[\s\S])|\s+|[^\\\s]+/g)) {
    if (/^\s|^\\(?:[,;:! ]|quad|qquad|enspace|thinspace)$/.test(token[0])) continue
    if (first < 0) first = token.index
    last = token.index + token[0].length
  }
  return first < 0 ? '' : source.slice(first, last)
}

function readCells(environment: string, body: string): string[][] | null {
  let columns = 0
  if (environment === 'array') {
    const spec = /^\s*\{([clr|\s]+)\}/.exec(body)
    if (!spec) return null
    columns = spec[1].replace(/[\s|]/g, '').length
    if (!columns || columns > MAX_MATRIX_CELLS) return null
    body = body.slice(spec[0].length)
  }
  const rows = splitAlignmentRows(body)
  if (rows.length > MAX_MATRIX_CELLS) return null
  const cells: string[][] = []
  for (const [index, row] of rows.entries()) {
    const fields = splitAlignmentColumns(index ? row.replace(/^\{\}(?=\[)/, '') : row)
    if (environment === 'array' && fields.length > columns) return null
    columns = Math.max(columns, fields.length)
    if (!isMatrixSize(matrixSpec, { rows: rows.length, columns })) return null
    cells.push(fields.map(field => {
      const value = trimSpacing(field)
      return /^(?:\\placeholder\s*)?\{\s*\}$/.test(value) ? '' : value
    }))
  }
  // TeX allows a row to end before its last column.
  for (const row of cells) while (row.length < columns) row.push('')
  return cells
}

// Consume whole environments so that nested matrices stay inside their cell.
// Ignore escaped commands and comments, including commented-out delimiters.
function* matrices(latex: string) {
  const tokens = /%[^\r\n]*|\\(?:(begin|end)\s*\{([^{}]+)\}|[a-zA-Z@]+|[\s\S])|[{}]/g
  const stack: string[] = []
  let start = 0, offset = 0, body = ''
  for (const token of latex.matchAll(tokens)) {
    const [command, kind, environment] = token
    const index = token.index
    if (!stack.length) {
      if (kind !== 'begin' || !environments.has(environment)) continue
      stack.push(environment)
      start = index
      offset = start + command.length
      body = ''
      continue
    }
    if (kind === 'begin') stack.push(environment)
    else if (kind === 'end') {
      if (stack.pop() !== environment) { stack.length = 0; continue }
      if (!stack.length) {
        const cells = readCells(environment, body + latex.slice(offset, index))
        if (cells) yield { start, end: index + command.length, cells }
      }
    } else if (command === '{') stack.push('}')
    else if (command === '\\left') stack.push('\\right')
    else if (command === '\\begingroup') stack.push('\\endgroup')
    else if (command === '\\bgroup') stack.push('\\egroup')
    else if (command === '}' || command === '\\right' || command === '\\endgroup' || command === '\\egroup') {
      if (stack.pop() !== command) stack.length = 0
    } else if (command === '\\cr' && stack.length === 1) {
      body += latex.slice(offset, index) + '\\\\'
      offset = index + command.length
    }
  }
}

export function parseMatrix(latex: string): string[][] | null {
  const first = matrices(latex).next().value
  if (!first) return null
  const before = trimSpacing(latex.slice(0, first.start))
  const after = trimSpacing(latex.slice(first.end))
  if (!before && !after) return first.cells
  // Only a matching surrounding fence may accompany a standalone matrix.
  const left = /^\\left\s*(.+)$/.exec(before)?.[1]
  const right = /^\\right\s*(.+)$/.exec(after)?.[1]
  const pairs: Record<string, string> = {
    '[': ']', '(': ')', '|': '|', '.': '.', '\\{': '\\}', '\\|': '\\|',
    '\\lbrace': '\\rbrace', '\\langle': '\\rangle', '\\lbrack': '\\rbrack',
    '\\lvert': '\\rvert', '\\lVert': '\\rVert', '\\vert': '\\vert', '\\Vert': '\\Vert',
  }
  return left && right && pairs[left] === right ? first.cells : null
}

export function extractMatrices(latex: string): string[][][] {
  const found: string[][][] = []
  for (const { cells } of matrices(latex)) {
    found.push(cells)
    if (found.length === 2) break
  }
  return found
}

function checkSize(rows: number, columns: number) {
  if (!isMatrixSize(matrixSpec, { rows, columns })) throw new RangeError('Invalid matrix dimensions')
}

export function formatMatrix(cells: string[][]): string {
  const columns = cells[0]?.length ?? 0
  checkSize(cells.length, columns)
  if (cells.some(row => row.length !== columns)) throw new RangeError('Non-rectangular matrix')
  const body = cells.map((row, index) => {
    const line = row.map(cell => trimSpacing(cell) || '\\placeholder{}').join('&')
    // Without a guard TeX treats [x] after \\ as a row-spacing argument.
    return index && line.startsWith('[') ? '{}' + line : line
  }).join('\\\\')
  if (columns <= 10) return `\\begin{bmatrix}${body}\\end{bmatrix}`
  return `\\left[\\begin{array}{${'c'.repeat(columns)}}${body}\\end{array}\\right]`
}

export function resizeMatrix(cells: string[][], rows: number, columns: number): string[][] {
  checkSize(rows, columns)
  return Array.from({ length: rows }, (_, r) => Array.from({ length: columns }, (_, c) => cells[r]?.[c] ?? ''))
}
