import assert from 'node:assert/strict'
import test from 'node:test'
import { parseMatrix, extractMatrices, formatMatrix, resizeMatrix } from './matrixLatex.ts'
import { MAX_MATRIX_CELLS } from './matrixSize.ts'

const raw = String.raw

test('MathLive matrices preserve empty fields, row breaks and spacing', () => {
  for (const env of ['matrix', 'pmatrix', 'bmatrix', 'Bmatrix', 'vmatrix', 'Vmatrix']) {
    assert.deepEqual(parseMatrix(raw`\begin{${env}} & \placeholder{} \cr \,3\; & 4 \\[2pt] 5& \end{${env}}`),
      [['', ''], ['3', '4'], ['5', '']])
  }
  assert.deepEqual(parseMatrix(raw`\begin{matrix}\end{matrix}`), [['']])
  assert.deepEqual(parseMatrix(raw`\begin{matrix}a&b\\c\end{matrix}`), [['a', 'b'], ['c', '']])
})

test('single inputs must have no surrounding expressions or extra matrices', () => {
  const a = raw`\begin{bmatrix}1\end{bmatrix}`
  for (const source of ['', 'A+B', 'A=' + a, '-' + a, a + '^2', a + '+' + a, a + a,
    raw`\left[${a}+${a}\right]`, raw`\left[${a}\right)`, raw`\begin{matrix}1\end{pmatrix}`,
    raw`\begin{matrix}{x\end{matrix}`, raw`\begin{array}{c}1&2\end{array}`]) {
    assert.equal(parseMatrix(source), null, source)
  }
})

test('array column specs and MathLive fences are unwrapped', () => {
  const a = raw`\begin{array}{c c c}1&2&3\\4&5&{}\end{array}`
  for (const source of [a, raw`\left[${a}\right]`, raw`\left( ${a} \right)`, raw`\left\{${a}\right\}`, raw`\left\lVert ${a}\right\rVert`]) {
    assert.deepEqual(parseMatrix(source), [['1', '2', '3'], ['4', '5', '']])
  }
})

test('only outer separators count, including with another matrix in a cell', () => {
  const nested = raw`\begin{pmatrix}x&y\cr z&t\end{pmatrix}`
  const cells = [[nested, raw`\text{x\&y}`], [raw`\left(a&b\\c\right)`, raw`\frac{a&b}{c}`]]
  assert.deepEqual(parseMatrix(formatMatrix(cells)), cells)
  const source = raw`\begin{align}
    % \begin{matrix}ignored\end{matrix}
    A &= ${formatMatrix(cells)}\nonumber\\
    B &= \left[\begin{array}{cc}7&8\end{array}\right] + ${nested}
  \end{align}`
  assert.deepEqual(extractMatrices(source), [cells, [['7', '8']]])
  assert.deepEqual(extractMatrices('A+B'), [])
})

test('wide matrices survive conversion, with placeholders in blank cells', () => {
  const bracketed = [['a'], ['[b]']]
  assert.deepEqual(parseMatrix(formatMatrix(bracketed)), bracketed)
  assert.deepEqual(parseMatrix(formatMatrix([['\\ ', '\\ 2\\ ']])), [['', '2']])
  assert.equal(formatMatrix([['', 'a']]), raw`\begin{bmatrix}\placeholder{}&a\end{bmatrix}`)
  for (const columns of [1, 10, 11, 12, MAX_MATRIX_CELLS]) {
    const cells = resizeMatrix([['x']], 1, columns)
    const source = formatMatrix(cells)
    assert.equal(source.startsWith(raw`\left[\begin{array}`), columns > 10)
    assert.deepEqual(parseMatrix(source), cells)
  }
})

test('resizing preserves the intersection without mutating input and limits cell count', () => {
  const a = [['a', 'b'], ['c', 'd']]
  assert.deepEqual(resizeMatrix(a, 3, 1), [['a'], ['c'], ['']])
  assert.deepEqual(resizeMatrix(a, 1, 3), [['a', 'b', '']])
  assert.deepEqual(a, [['a', 'b'], ['c', 'd']])
  for (const n of [0, -1, 1.1, Infinity, NaN, MAX_MATRIX_CELLS + 1])
    assert.throws(() => resizeMatrix(a, n, 1), RangeError)
  assert.throws(() => formatMatrix([['a'], ['c', 'd']]), RangeError)
  assert.throws(() => formatMatrix([Array(MAX_MATRIX_CELLS + 1).fill('a')]), RangeError)
  assert.equal(parseMatrix(raw`\begin{matrix}${'&'.repeat(MAX_MATRIX_CELLS)}\end{matrix}`), null)
})
