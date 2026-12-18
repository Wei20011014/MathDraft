import test from 'node:test'
import assert from 'node:assert/strict'
import { mergeAlignmentRow } from './alignment-edit.ts'
import { formatAlignBody, previewAlignBody, splitAlignmentColumns, splitAlignmentRows, splitAlignmentStructure } from './alignment.ts'

const cells = (body: string) => splitAlignmentRows(previewAlignBody(body)).map(row => splitAlignmentColumns(row).map(cell => cell.trim()))

test('a new row beginning with a commutator survives preview, export and Backspace', () => {
  const body = String.raw`[a,a^\dagger] &= 1 \\
[b,b^\dagger] &= 1`
  assert.deepEqual(splitAlignmentStructure(body).separators, [String.raw`\\`])
  const exported = formatAlignBody(body)
  assert.equal(exported, String.raw`[a,a^\dagger] &= 1 \nonumber \\
{}[b,b^\dagger] &= 1`)
  assert.equal(formatAlignBody(exported), exported)
  assert.ok(previewAlignBody(body).includes('{}[b,b^\\dagger]'))
  const joined = mergeAlignmentRow(body, 1)
  assert.ok(joined)
  assert.deepEqual(cells(joined), [[String.raw`[a,a^\dagger] {}[b,b^\dagger]`, '= 1 = 1']])
})

test('a decimal-comma row dimension remains a spacing argument before a commutator', () => {
  const input = String.raw`u&=v\\[0,5em] [x,p]&=i\hbar`
  assert.deepEqual(splitAlignmentStructure(input).separators, [String.raw`\\[0,5em]`])
  assert.ok(formatAlignBody(input).includes(String.raw`\\[0,5em]
{}[x,p]`))
})

test('Backspace removes a trailing empty alignment row without erasing any previous column', () => {
  const result = mergeAlignmentRow(String.raw`a &= b \\ &`, 1)
  assert.ok(result)
  assert.deepEqual(cells(result), [['a', '= b']])
  assert.equal(result.includes('nonumber'), false)
})

test('a nonempty row joins each column to its own previous column', () => {
  const result = mergeAlignmentRow(String.raw`a &= b & c &= d \\ x &= y & z &= w`, 1)
  assert.ok(result)
  assert.deepEqual(cells(result), [['a x', '= b = y', 'c z', '= d = w']])
})

test('nested matrix rows, nested ampersands and fractions survive a row merge', () => {
  const matrix = String.raw`\begin{pmatrix}a & b\\c & d\end{pmatrix}`
  const result = mergeAlignmentRow(String.raw`A &= ${matrix} \\ B &= \frac{x+1}{y+2}`, 1)
  assert.ok(result)
  assert.deepEqual(cells(result), [['A B', String.raw`= ${matrix} = \frac{x+1}{y+2}`]])
})

test('empty middle row deletion leaves the following equation and last-row numbering intact', () => {
  const result = mergeAlignmentRow(String.raw`a &= b \\ \\ c &= d`, 1)
  assert.ok(result)
  assert.deepEqual(cells(result), [['a', '= b'], ['c', '= d']])
  assert.equal((result.match(/\\nonumber\b/g) ?? []).length, 1)
})

test('first row, out-of-range indices and noninteger indices are safe no-ops', () => {
  for (const index of [-1, 0, 2, 0.5]) assert.equal(mergeAlignmentRow(String.raw`a &= b \\ c &= d`, index), null)
})

test('control words and trailing comments cannot swallow the appended cell', () => {
  const result = mergeAlignmentRow(String.raw`\alpha & x % keep comment
\\ b & y`, 1)
  assert.ok(result)
  assert.match(result, /\\alpha\s+b/)
  assert.match(result, /% keep comment\n\s*y/)
})

test('row spacing on boundaries other than the deleted boundary is retained', () => {
  const result = mergeAlignmentRow(String.raw`a &= b \\[1ex] c &= d \\*[2pt] e &= f`, 1)
  assert.ok(result)
  assert.match(result, /\\\\\*\[2pt\]/)
  assert.equal(result.includes('[1ex]'), false)
  assert.deepEqual(cells(result), [['a c', '= b = d'], ['e', '= f']])
})
