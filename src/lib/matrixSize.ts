export type MatrixSpec = {
  environment: 'pmatrix' | 'bmatrix' | 'matrix'
  shape: 'matrix' | 'row' | 'column'
}
export type MatrixSize = { rows: number; columns: number }

export function defaultSize({ shape }: MatrixSpec): MatrixSize {
  if (shape === 'row') return { rows: 1, columns: 5 }
  if (shape === 'column') return { rows: 5, columns: 1 }
  return { rows: 2, columns: 3 }
}

// Bound the number of simultaneous interactive placeholders, including when
// dimensions are pasted in. A long vector can still exceed the grid width.
export const MAX_MATRIX_CELLS = 1024
export function isMatrixSize({ shape }: MatrixSpec, { rows, columns }: MatrixSize) {
  return Number.isInteger(rows) && Number.isInteger(columns) && rows > 0 && columns > 0 &&
    rows * columns <= MAX_MATRIX_CELLS && (shape !== 'row' || rows === 1) && (shape !== 'column' || columns === 1)
}

export function grid(rows: number, columns: number, cell: string) {
  const row = Array(columns).fill(cell).join('&')
  return Array(rows).fill(row).join('\\\\')
}

export function matrixLatex(spec: MatrixSpec, size: MatrixSize) {
  if (!isMatrixSize(spec, size)) throw new RangeError('无效的矩阵尺寸')
  const { rows, columns } = size
  const body = grid(rows, columns, '#?')
  const env = spec.environment
  if (columns <= 10) return `\\begin{${env}}${body}\\end{${env}}`
  // Both MathLive and amsmath wrap or reject matrices after column 10.
  // An explicit array column specification avoids a document-wide setting.
  const array = `\\begin{array}{${'c'.repeat(columns)}}${body}\\end{array}`
  if (env === 'matrix') return array
  return env === 'bmatrix' ? `\\left[${array}\\right]` : `\\left(${array}\\right)`
}
