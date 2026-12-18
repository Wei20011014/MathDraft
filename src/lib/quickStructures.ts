import type { QuickSymbol } from './quickSymbols.ts'
import { defaultSize, grid, matrixLatex, type MatrixSpec } from './matrixSize.ts'

const tex = String.raw

function item(label: string, name: string, latex: string, preview = latex.replaceAll('#?', '\\square')): QuickSymbol {
  return { label, name, latex, preview }
}

// Pair one-sided delimiters with the invisible TeX delimiter. The result is a
// complete expression and can be nested in a fraction or alignment cell.
const fences = [
  ['(', ')', '圆括号', '(', ')'],
  ['[', ']', '方括号', '[', ']'],
  ['{', '}', '花括号', '\\{', '\\}'],
  ['⟨', '⟩', '尖括号', '\\langle', '\\rangle'],
  ['|', '|', '竖线', '|', '|'],
  ['‖', '‖', '双竖线', '\\lVert', '\\rVert'],
]

function fence(left: string, right: string) {
  const space = /[a-z]$/i.test(left) ? ' ' : ''
  return tex`\left${left}${space}#?\right${right}`
}

const brackets = [
  item('(□)', '圆括号', fence('(', ')')),
  item('[□]', '方括号', fence('[', ']')),
  item('{□}', '花括号', fence('\\{', '\\}')),
  item('⟨□⟩', '尖括号', fence('\\langle', '\\rangle')),
  item('|□|', '绝对值', fence('|', '|')),
  item('‖□‖', '范数', fence('\\lVert', '\\rVert')),
  item('⌊□⌋', '向下取整', fence('\\lfloor', '\\rfloor')),
  item('⌈□⌉', '向上取整', fence('\\lceil', '\\rceil')),
  item('⟦□⟧', '双层方括号', tex`\left[\!\left[#?\right]\!\right]`),
  item('⟨□|', 'Bra 左矢', fence('\\langle', '|')),
  item('|□⟩', 'Ket 右矢', fence('|', '\\rangle')),
  item('⟨|⟩', '内积', tex`\left\langle #?\middle|#?\right\rangle`),
  item('(□]', '左开右闭区间', tex`\left(#?,#?\right]`),
  item('[□)', '左闭右开区间', tex`\left[#?,#?\right)`),
  item('[□[', '左闭右开区间 · 方括号', tex`\left[#?,#?\right[`),
  item(']□[', '开区间 · 方括号', tex`\left]#?,#?\right[`),
  ...fences.flatMap(([l, r, name, left, right]) => [
    item(l + '□', '左' + name, fence(left, '.')),
    item('□' + r, '右' + name, fence('.', right)),
  ]),
  item('⟦□', '左双层方括号', tex`\left[\!\left[#?\right.\right.`),
  item('□⟧', '右双层方括号', tex`\left.\left.#?\right]\!\right]`),
  item('{|}', '集合描述', tex`\left\{#?\middle|#?\right\}`),
  item(']□]', '左开右闭区间 · 方括号', tex`\left]#?,#?\right]`),
]

// MathLive supports the extended contour glyphs, but ordinary amsmath
// documents need extra definitions to typeset them. Label those explicitly.
const integralSigns = [
  ['∫', '积分', '\\int'],
  ['∮', '围道积分', '\\oint'],
  ['∲', '顺时针围道积分', '\\varointclockwise'],
  ['∳', '逆时针围道积分', '\\ointctrclockwise'],
  ['∬', '二重积分', '\\iint'],
  ['∯', '闭合曲面积分', '\\oiint'],
  ['∭', '三重积分', '\\iiint'],
  ['∰', '闭合体积分', '\\oiiint'],
  ['∬∬', '四重积分', tex`\iint\!\!\!\iint`],
  ['∫⋯∫', '多重积分', tex`\int\cdots\int`],
]
const integrals = [
  ...['', '_{#?}'].flatMap(bounds => integralSigns.map(([label, name, sign]) => {
    const extended = ['∲', '∳', '∯', '∰'].includes(label)
    const title = name + (bounds ? ' · 下限' : '') + (extended ? '（需扩展）' : '')
    return item(label, title, sign + (bounds || ' ') + '#?')
  })),
  item('∫₀¹', '定积分 · 右侧上下限', tex`\int_{#?}^{#?}#?`),
  item('∫ⁿ', '定积分 · 居中上下限', tex`\int\limits_{#?}^{#?}#?`),
  item('∬ⁿ', '二重积分 · 上下限', tex`\iint_{#?}^{#?}#?`),
  item('∭ⁿ', '三重积分 · 上下限', tex`\iiint_{#?}^{#?}#?`),
]

const operatorSigns = [
  ['∑', '求和', '\\sum'], ['∏', '连乘', '\\prod'],
  ['∐', '余积', '\\coprod'], ['⋂', '大交集', '\\bigcap'],
  ['⋃', '大并集', '\\bigcup'], ['⋁', '大析取', '\\bigvee'],
  ['⋀', '大合取', '\\bigwedge'], ['⨆', '大方并', '\\bigsqcup'],
  ['⨄', '不交并', '\\biguplus'], ['⨂', '张量积', '\\bigotimes'],
  ['⨀', '大圈点', '\\bigodot'], ['⨁', '直和', '\\bigoplus'],
]
const operatorBounds = [
  ['无上下限', ' '],
  ['居中上下限', '\\limits_{#?}^{#?}'],
  ['下限', '_{#?}'],
]
const operators = [
  ...operatorBounds.flatMap(([placement, bounds]) =>
    operatorSigns.map(([label, name, sign]) => item(label, name + ' · ' + placement, sign + bounds + '#?'))),
  ...operatorSigns.filter(([label]) => ['∑', '∏', '⋂', '⋃'].includes(label)).map(([label, name, sign]) =>
    item(label, name + ' · 右侧上下限', sign + '\\nolimits_{#?}^{#?}#?')),
]

function environment(type: string, body: string) {
  return tex`\begin{${type}}${body}\end{${type}}`
}

const matrices = [
  item('⋯', '横向省略号', '\\cdots'),
  item('⋱', '右下省略号', '\\ddots'),
  item('⋮', '竖向省略号', '\\vdots'),
  item('⋰', '右上省略号', tex`\begin{smallmatrix}&&\cdot\\&\cdot&\\\cdot&&\end{smallmatrix}`),
]
const matrixTypes = [
  ['pmatrix', '圆括号', '(', ')'],
  ['bmatrix', '方括号', '[', ']'],
  ['matrix', '无括号', '', ''],
] as const
for (const n of [2, 3, 4]) {
  const shape = [
    [1, n, '行向量'],
    [n, 1, '列向量'],
    [n, n, '矩阵'],
  ] as const
  for (const [type, name, left, right] of matrixTypes) {
    for (const [rows, cols, kind] of shape) {
      const sample = environment('smallmatrix', grid(rows, cols, '\\square'))
      const preview = left ? tex`\left${left}${sample}\right${right}` : sample
      matrices.push(item(`${rows}×${cols}`, `${name}${rows}×${cols} ${kind}`, environment(type, grid(rows, cols, '#?')), preview))
    }
  }
  matrices.push(
    item(`|${n}|`, `${n} 阶行列式`, environment('vmatrix', grid(n, n, '#?')),
      tex`\left|${environment('smallmatrix', grid(n, n, '\\square'))}\right|`),
    item(`{${n}`, `${n} 行分段函数`, environment('cases', grid(n, 2, '#?')),
      tex`\left\{${environment('smallmatrix', grid(n, 2, '\\square'))}\right.`),
    item(`${n}}`, `${n} 行右花括号`, tex`\left.${environment('matrix', grid(n, 1, '#?'))}\right\}`,
      tex`\left.${environment('smallmatrix', grid(n, 1, '\\square'))}\right\}`),
  )
}

function sized(label: string, name: string, matrix: MatrixSpec, sample: string): QuickSymbol {
  const previous = environment(matrix.environment, sample)
  const preview = previous.replaceAll('#?', '\\square')
  return { ...item(label, name, matrixLatex(matrix, defaultSize(matrix)), preview), matrix, previous }
}
const schematic = tex`#?&\cdots&#?\\\vdots&\ddots&\vdots\\#?&\cdots&#?`
for (const [type, name] of matrixTypes) {
  matrices.push(sized('⋱', name + '自定义矩阵', { environment: type, shape: 'matrix' }, schematic))
}
matrices.push(
  sized('⋯', '自定义行向量', { environment: 'pmatrix', shape: 'row' }, tex`#?&\cdots&#?`),
  sized('⋮', '自定义列向量', { environment: 'pmatrix', shape: 'column' }, tex`#?\\\vdots\\#?`),
  item('{⋮', '左花括号方程组', tex`\left\{\begin{matrix}#?\\#?\end{matrix}\right.`),
  item('≡', '二行等式组', tex`\begin{aligned}#?&=#?\\#?&=#?\end{aligned}`),
  item('⋮=', '三行等式组', tex`\begin{aligned}#?&=#?\\#?&=#?\\#?&=#?\end{aligned}`),
)

export const structureGroups: { id: string; name: string; items: QuickSymbol[] }[] = [
  { id: 'bracket', name: '括号', items: brackets },
  { id: 'integral', name: '积分', items: integrals },
  { id: 'operator', name: '大型算符', items: operators },
  { id: 'matrix', name: '矩阵与分段', items: matrices },
]
