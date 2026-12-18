import { MAX_MATRIX_CELLS } from './matrixSize.ts'

type CellError = 'empty' | 'invalid' | 'limit' | 'zero'

export class MatrixInputError extends Error {
  readonly matrix: 'A' | 'B'
  readonly row: number
  readonly column: number

  constructor(message: CellError, matrix: 'A' | 'B', row: number, column: number) {
    super(message)
    this.name = 'MatrixInputError'
    this.matrix = matrix
    this.row = row
    this.column = column
  }
}

// (re + im i) / den. Only roots and pi need approximations. Bound the size
// after reduction so a pasted expression cannot grow an arbitrary BigInt.
type Scalar = { re: bigint; im: bigint; den: bigint; approximate: boolean }
const bound = 10n ** 150n
const abs = (n: bigint) => n < 0n ? -n : n
function gcd(a: bigint, b: bigint) {
  while (b) [a, b] = [b, a % b]
  return abs(a)
}

function scalar(re: bigint, im = 0n, den = 1n, approximate = false): Scalar {
  if (!den) throw new Error('zero')
  const factor = gcd(gcd(re, im), den) * (den < 0n ? -1n : 1n)
  re /= factor
  im /= factor
  den /= factor
  if (abs(re) > bound || abs(im) > bound || den > bound) throw new Error('limit')
  return { re, im, den, approximate }
}

const one = scalar(1n)
const imaginary = scalar(0n, 1n)
const negate = (x: Scalar) => ({ ...x, re: -x.re, im: -x.im })

function decimal(token: string, approximate = false) {
  const [mantissa, exponent = '0'] = token.toLowerCase().split('e')
  const [whole, fraction = ''] = mantissa.split('.')
  const scale = fraction.length - Number(exponent)
  if (Math.abs(scale) > 160 || mantissa.length > 160) throw new Error('limit')
  return scalar(BigInt(whole + fraction) * 10n ** BigInt(Math.max(-scale, 0)), 0n,
    10n ** BigInt(Math.max(scale, 0)), approximate)
}

// Suppress cancellation noise only for inexact operands of comparable size.
function sum(a: bigint, b: bigint, approximate: boolean) {
  const result = a + b
  return approximate && abs(result) * 100000000000000n < abs(a) + abs(b) ? 0n : result
}

function add(a: Scalar, b: Scalar) {
  const approx = a.approximate || b.approximate
  return scalar(sum(a.re * b.den, b.re * a.den, approx), sum(a.im * b.den, b.im * a.den, approx),
    a.den * b.den, approx)
}

function multiply(a: Scalar, b: Scalar) {
  const approx = a.approximate || b.approximate
  return scalar(sum(a.re * b.re, -a.im * b.im, approx), sum(a.im * b.re, a.re * b.im, approx),
    a.den * b.den, approx)
}

function divide(a: Scalar, b: Scalar) {
  const approx = a.approximate || b.approximate
  return scalar(sum(a.re * b.re, a.im * b.im, approx) * b.den, sum(a.im * b.re, -a.re * b.im, approx) * b.den,
    a.den * (b.re ** 2n + b.im ** 2n), approx)
}

function power(base: Scalar, exponent: Scalar) {
  if (exponent.im || exponent.den !== 1n) throw new Error('invalid')
  if (abs(exponent.re) > 100n) throw new Error('limit')
  let result = one
  if (exponent.re < 0n) base = divide(one, base)
  for (let n = abs(exponent.re); n; n >>= 1n) {
    if (n & 1n) result = multiply(result, base)
    if (n > 1n) base = multiply(base, base)
  }
  return result
}

function integerRoot(n: bigint) {
  if (n < 2n) return n
  let root = 1n << BigInt(Math.ceil(n.toString(2).length / 2))
  while (true) {
    const next = (root + n / root) / 2n
    if (next >= root) return root
    root = next
  }
}

function sqrt(x: Scalar) {
  if (!x.im) {
    const p = integerRoot(abs(x.re)), q = integerRoot(x.den)
    const root = p * p === abs(x.re) && q * q === x.den
      ? scalar(p, 0n, q, x.approximate)
      : decimal(String(Math.sqrt(Number(abs(x.re)) / Number(x.den))), true)
    return x.re < 0n ? multiply(imaginary, root) : root
  }
  // Principal square root. Compute the larger component first to avoid cancellation.
  const a = Number(x.re) / Number(x.den), b = Number(x.im) / Number(x.den)
  const large = Math.sqrt((Math.hypot(a, b) + Math.abs(a)) / 2)
  const small = Math.abs(b) / (2 * large)
  const re = decimal(String(a < 0 ? small : large), true)
  const im = decimal(String((b < 0 ? -1 : 1) * (a < 0 ? large : small)), true)
  return add(re, multiply(imaginary, im))
}

const aliases = new Map([
  ['\\cdot', '*'], ['\\times', '*'], ['\\ast', '*'], ['×', '*'], ['·', '*'], ['⋅', '*'],
  ['\\div', '/'], ['÷', '/'], ['−', '-'], ['\\pi', 'π'], ['pi', 'π'],
  ['\\imaginaryI', 'i'], ['ⅈ', 'i'], ['\\imath', 'i'], ['\\mathrm', 'roman'],
  ['\\frac', 'frac'], ['\\dfrac', 'frac'], ['\\tfrac', 'frac'], ['\\sqrt', 'sqrt'], ['√', 'sqrt'],
])
const numberPattern = /^(?:\d|\.\d)/
function tokenize(source: string) {
  if (source.length > 1024) throw new Error('limit')
  const tokens: string[] = []
  const text = source.replace(/(\d)\{,\}(?=\d)/g, '$1.')
  const matches = text.match(/\\(?:[a-zA-Z]+|.)|(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?|pi|\S/g)
  for (const token of matches ?? []) {
    if (/^\\(?:m?left|m?right|quad|qquad|thinspace|[,;:! ])$/.test(token)) continue
    tokens.push(aliases.get(token) ?? token)
  }
  if (!tokens.length) throw new Error('empty')
  if (tokens.length > 256) throw new Error('limit')
  return tokens
}

// A deliberately small numeric grammar. No command expansion or arbitrary code.
function parse(source: string) {
  const tokens = tokenize(source)
  let index = 0
  const peek = () => tokens[index] ?? ''
  function take(token: string) {
    if (peek() !== token) return false
    index++
    return true
  }
  function expression(): Scalar {
    let result = product()
    while (peek() === '+' || peek() === '-') {
      const op = tokens[index++]
      const rhs = product()
      result = add(result, op === '-' ? negate(rhs) : rhs)
    }
    return result
  }
  function product() {
    let result = factor()
    while (true) {
      if (take('/')) result = divide(result, factor())
      else if (take('*') || ['i', 'π', '(', '[', '{', 'frac', 'sqrt', 'roman'].includes(peek()) ||
        (numberPattern.test(peek()) && !numberPattern.test(tokens[index - 1]))) {
        result = multiply(result, factor())
      } else return result
    }
  }
  function factor(): Scalar {
    if (take('-')) return negate(factor())
    if (take('+')) return factor()
    const base = atom()
    if (!take('^')) return base
    const negative = take('-')
    const exponent = atom()
    return power(base, negative ? negate(exponent) : exponent)
  }
  // In unbraced TeX arguments, \frac12 uses one digit for each argument.
  function argument() {
    if (/^\d{2,}$/.test(peek())) {
      const digit = peek()[0]
      tokens[index] = peek().slice(1)
      return decimal(digit)
    }
    return atom()
  }
  function atom(): Scalar {
    const token = tokens[index++]
    if (token === '(' || token === '[' || token === '{') {
      const result = expression()
      if (!take(token === '(' ? ')' : token === '[' ? ']' : '}')) throw new Error('invalid')
      return result
    }
    if (token === 'i') return imaginary
    if (token === 'π') return decimal(String(Math.PI), true)
    if (token === 'frac') return divide(argument(), argument())
    if (token === 'sqrt' && peek() !== '[') return sqrt(argument())
    if (token === 'roman' && take('{') && take('i') && take('}')) return imaginary
    if (numberPattern.test(token)) return decimal(token)
    throw new Error('invalid')
  }
  const value = expression()
  if (index !== tokens.length) throw new Error('invalid')
  return value
}

function latex(value: Scalar) {
  const { re, im, den, approximate } = value
  function magnitude(n: bigint) {
    if (approximate) {
      const number = Number((Number(abs(n)) / Number(den)).toPrecision(13))
      return String(number).replace(/e\+?(-?\d+)$/, '\\times 10^{$1}')
    }
    const factor = gcd(n, den)
    return den === factor ? String(abs(n) / factor) : '\\frac{' + abs(n) / factor + '}{' + den / factor + '}'
  }
  const real = re ? (re < 0n ? '-' : '') + magnitude(re) : ''
  if (!im) return real || '0'
  const coefficient = magnitude(im)
  return real + (im < 0n ? '-' : re ? '+' : '') + (coefficient === '1' ? '' : coefficient) + 'i'
}

function width(matrix: string[][]) {
  if (!matrix.length || !matrix[0].length) throw new Error('empty')
  const columns = matrix[0].length
  if (matrix.length * columns > MAX_MATRIX_CELLS) throw new Error('limit')
  if (matrix.some(row => row.length !== columns)) throw new Error('dimensions')
  return columns
}

function read(matrix: string[][], name: 'A' | 'B') {
  return matrix.map((row, i) => row.map((source, j) => {
    try {
      return parse(source)
    } catch (error) {
      const message = error instanceof Error ? error.message : ''
      throw new MatrixInputError(message === 'empty' || message === 'zero' || message === 'limit' ? message : 'invalid', name, i, j)
    }
  }))
}

export function multiplyMatrices(a: string[][], b: string[][]): string[][] {
  const inner = width(a), columns = width(b)
  if (inner !== b.length) throw new Error('dimensions')
  if (a.length * columns > MAX_MATRIX_CELLS) throw new Error('limit')
  const left = read(a, 'A'), right = read(b, 'B')
  return left.map(row => Array.from({ length: columns }, (_, j) => {
    let total = scalar(0n)
    for (let k = 0; k < inner; k++) total = add(total, multiply(row[k], right[k][j]))
    return latex(total)
  }))
}
