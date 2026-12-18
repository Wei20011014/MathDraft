import assert from 'node:assert/strict'
import test from 'node:test'
import { MatrixInputError, multiplyMatrices } from './matrixProduct.ts'

const value = (latex: string) => multiplyMatrices([[latex]], [['1']])[0][0]

test('rectangular products use row by column order and do not mutate inputs', () => {
  const a = [['1', '-2', '3'], ['4', '5', '6']]
  const b = [['1', '2'], ['3', '4'], ['5', '6']]
  const original = structuredClone([a, b])
  assert.deepEqual(multiplyMatrices(a, b), [['10', '12'], ['49', '64']])
  assert.deepEqual([a, b], original)
  assert.deepEqual(multiplyMatrices([['1', '2']], [['3'], ['4']]), [['11']])
})

test('decimal, scientific and fractional input stays exact', () => {
  assert.equal(value('0.1+0.2-.3'), '0')
  assert.equal(value('0{,}25'), '\\frac{1}{4}')
  assert.equal(value('-\\frac{3}{2}+\\tfrac12'), '-1')
  assert.equal(value('\\dfrac{\\frac{1}{3}}{-2}'), '-\\frac{1}{6}')
  assert.equal(value('2.5e-2\\times 10^{2}'), '\\frac{5}{2}')
  assert.equal(value('9007199254740993-9007199254740992'), '1')
  assert.equal(value('2\\left(1+\\frac12\\right)^2\\div 3'), '\\frac{3}{2}')
  assert.equal(value('2^{-3}'), '\\frac{1}{8}')
})

test('complex entries, TeX styles, implicit multiplication and Pauli matrices', () => {
  assert.equal(value('i\\cdot\\mathrm{i}'), '-1')
  assert.equal(value('2\\,\\imaginaryI-i'), 'i')
  assert.equal(value('−ⅈ'), '-i')
  assert.equal(value('i^4'), '1')
  assert.equal(value('(1-i)(1+i)'), '2')
  assert.equal(value('\\frac{1}{1+i}'), '\\frac{1}{2}-\\frac{1}{2}i')
  assert.equal(value('1/2+2i/3'), '\\frac{1}{2}+\\frac{2}{3}i')
  const x = [['0', '1'], ['1', '0']]
  const y = [['0', '-i'], ['i', '0']]
  assert.deepEqual(multiplyMatrices(x, y), [['i', '0'], ['0', '-i']])
  assert.deepEqual(multiplyMatrices(y, y), [['1', '0'], ['0', '1']])
})

test('square roots and pi render as reusable numeric LaTeX', () => {
  assert.equal(value('\\sqrt{\\frac{9}{4}}'), '\\frac{3}{2}')
  assert.equal(value('\\sqrt{-4}'), '2i')
  assert.equal(value('\\sqrt{3-4i}'), '2-i')
  assert.equal(value('\\sqrt{2}^2-2'), '0')
  assert.equal(value('\\pi-π'), '0')
  assert.ok(Math.abs(Number(value('2\\pi')) - 2 * Math.PI) < 1e-12)
  const h = [['1/\\sqrt{2}', '1/\\sqrt{2}'], ['1/\\sqrt{2}', '-1/\\sqrt{2}']]
  assert.deepEqual(multiplyMatrices(h, h), [['1', '0'], ['0', '1']])
  const result = value('\\pi\\cdot10^{-10}')
  assert.match(result, /\\times 10\^\{-10\}/)
  assert.equal(value(result + '-3.14159265359e-10'), '0')
})

test('invalid input points to the exact cell without executing unknown commands', () => {
  for (const source of ['x', '2+', '1.2.3', '1 2', '\\frac{1}{}', '()', '{1]', '\\piX', 'alert(1)', '\\input{x}', 'i^i', '\\sqrt[3]{8}']) {
    assert.throws(() => multiplyMatrices([['1', '0']], [['0', '1'], ['1', source]]),
      (error: unknown) => error instanceof MatrixInputError && error.message === 'invalid' &&
        error.matrix === 'B' && error.row === 1 && error.column === 1, source)
  }
  assert.throws(() => value(' \\; '), { message: 'empty', matrix: 'A', row: 0, column: 0 })
  for (const source of ['1/0', '\\frac{1}{i^2+1}', '0^{-1}']) {
    assert.throws(() => value(source), { message: 'zero', matrix: 'A' })
  }
})

test('shape and expression limits cover both inputs and the output', () => {
  assert.throws(() => multiplyMatrices([], [['1']]), { message: 'empty' })
  assert.throws(() => multiplyMatrices([['1'], ['2', '3']], [['1']]), { message: 'dimensions' })
  assert.throws(() => multiplyMatrices([['1']], [['1'], ['2']]), { message: 'dimensions' })
  assert.throws(() => multiplyMatrices(Array(33).fill(['1']), [Array(33).fill('1')]), { message: 'limit' })
  for (const source of ['1e1000000', '10^{999}', '(10^{100})^2', '('.repeat(500) + '1' + ')'.repeat(500)]) {
    assert.throws(() => value(source), { message: 'limit', matrix: 'A' })
  }
})
