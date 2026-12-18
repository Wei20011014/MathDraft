import assert from 'node:assert/strict'
import test from 'node:test'
import { convertLatexToMarkup } from 'mathlive'
import { MATRIX_CHOICES, DOCK_GROUPS, templateTex } from './dockCatalog.ts'
import { isMatrixSize, matrixLatex, MAX_MATRIX_CELLS, type MatrixSpec } from './matrixSize.ts'
import { parseLatexDocument, serializeDocument, serializeMath } from './latex.ts'

test('only the five dotted matrix and vector buttons request dimensions', () => {
  const panel = DOCK_GROUPS.find(g => g.id === 'matrix')!
  assert.equal(MATRIX_CHOICES.size, 5)
  for (const entry of panel.items) {
    const choice = MATRIX_CHOICES.get(entry.template.id)
    if (!entry.matrix) {
      assert.equal(choice, undefined)
      continue
    }
    assert.equal(choice?.spec, entry.matrix)
    assert.match(entry.preview!, /dots/)
    assert.doesNotMatch(entry.template.latex, /dots/)
  }
  for (const command of ['\\cdots', '\\vdots', '\\ddots']) {
    assert.ok(panel.items.some(entry => entry.latex === command && !entry.matrix))
  }
})

test('matrix dimensions determine exactly how many cells, rows and columns are inserted and copied', () => {
  for (const environment of ['pmatrix', 'bmatrix', 'matrix'] as const) {
    for (const [rows, columns] of [[1, 1], [3, 5], [7, 2], [4, 10], [2, 11], [1, 12]]) {
      const code = matrixLatex({ environment, shape: 'matrix' }, { rows, columns })
      assert.equal(code.split('#?').length - 1, rows * columns)
      assert.equal(code.split('&').length - 1, rows * (columns - 1))
      assert.equal(code.split('\\\\').length - 1, rows - 1)
      assert.doesNotMatch(templateTex(code), /dots|#\?|placeholder/)
      assert.equal(templateTex(code).split('{}').length - 1, rows * columns)
      if (columns > 10) assert.ok(code.includes('\\begin{array}{' + 'c'.repeat(columns) + '}'))
      else assert.ok(code.startsWith('\\begin{' + environment + '}'))
      const filled = code.replaceAll('#?', 'x')
      assert.doesNotMatch(convertLatexToMarkup(filled), /ML__error/)
      const align = serializeMath(filled, 'align')
      assert.equal(serializeDocument(parseLatexDocument(align)), align)
    }
  }
})

test('vector length is editable along one axis and oversized or invalid input is rejected', () => {
  const row: MatrixSpec = { environment: 'pmatrix', shape: 'row' }
  const column: MatrixSpec = { environment: 'pmatrix', shape: 'column' }
  assert.ok(isMatrixSize(row, { rows: 1, columns: 12 }))
  assert.ok(isMatrixSize(column, { rows: 19, columns: 1 }))
  assert.ok(!isMatrixSize(column, { rows: 2, columns: 2 }))
  assert.ok(!isMatrixSize(row, { rows: 2, columns: 2 }))
  for (const columns of [0, -2, 2.5, NaN, Infinity, MAX_MATRIX_CELLS + 1])
    assert.throws(() => matrixLatex(row, { rows: 1, columns }), RangeError)
})
