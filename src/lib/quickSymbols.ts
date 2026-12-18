import { BASE_TEMPLATES as SYMBOL_TEMPLATES } from './symbolCatalog.ts'
import type { MatrixSpec } from './matrixSize.ts'

export type QuickSymbol = { label: string; name: string; latex: string; preview?: string; matrix?: MatrixSpec; previous?: string }

const tex = String.raw
const templates = new Map(SYMBOL_TEMPLATES.map(template => [template.id, template]))

function item(label: string, name: string, latex: string, preview?: string): QuickSymbol {
  return { label, name, latex, preview }
}

// Keep insertion and naming in sync with the searchable library. Only the
// small visual sample needs to differ from a full-size library card.
function shared(id: string, label: string, preview?: string, name?: string): QuickSymbol {
  const template = templates.get(id)!
  return item(label, name ?? template.name, template.latex, preview)
}

const greek = SYMBOL_TEMPLATES.filter(t => t.category === 'greek')
  .map(t => item(t.name[0], '希腊字母 ' + t.name, t.latex))
greek.push(item('ϖ', '希腊字母 π 变体', tex`\varpi`), item('ς', '希腊字母 σ 变体', tex`\varsigma`))
// Keep variants beside their base letters and reserve the last row for capitals.
const greekRows = 'αβχδϵεϕφγηικλμνπϖθϑρϱσςτυωξψζΔΦΓΛΠΘΣΩΞΨΥ'
greek.sort((a, b) => greekRows.indexOf(a.label) - greekRows.indexOf(b.label))

const matrixDots = tex`\cdot&\cdot\\\cdot&\cdot`

// Four consecutive entries form a column. Keep editable script bases and
// the two summation variants in the first two columns.
const structure = [
  shared('fraction', 'ᵃ⁄ᵦ', tex`\frac{\square}{\square}`, '分数'),
  shared('square-root', '√', tex`\sqrt{\square}`, '根式'),
  shared('power', '□ⁿ', tex`\square^{\square}`, '上标'),
  item('□ₙ', '下标', tex`#?_{#?}`, tex`\square_{\square}`),

  item('∫', '积分', tex`\int_{#?}^{#?}#?\,dx`, tex`\int_{\square}^{\square}`),
  item('∑', '求和', tex`\sum_{n=1}^{#?}#?`, tex`\sum_{\square}^{\square}`),
  item('∑ₙ', '求和 · 仅下限', tex`\sum\limits_{#?}`, tex`\sum\limits_{\square}`),
  shared('product', '∏', tex`\prod_{\square}^{\square}`),

  item('[⋮]', '矩阵', tex`\begin{pmatrix}a&b\\c&d\end{pmatrix}`, tex`\begin{pmatrix}${matrixDots}\end{pmatrix}`),
  item('{⋮', '分段', tex`\begin{cases}x&x\ge 0\\-x&x<0\end{cases}`, tex`\begin{cases}\square\\\square\end{cases}`),
  shared('nth-root', 'ⁿ√', tex`\sqrt[n]{\square}`),
  shared('binomial', '(ⁿ)', tex`\binom{\square}{\square}`),

  item('lim', '极限', tex`\lim_{x\to #?}#?`),
  item('□²', '平方', tex`#?^{2}`, tex`\square^{2}`),
  item('∛', '立方根', tex`\sqrt[3]{#?}`, tex`\sqrt[3]{\square}`),
  item('∜', '四次方根', tex`\sqrt[4]{#?}`, tex`\sqrt[4]{\square}`),

  item('xⁿᵢ', '右上下标', tex`#?^{#?}_{#?}`, tex`\square^{\square}_{\square}`),
  item('ⁿx', '左上标', tex`{}^{#?}#?`, tex`{}^{\square}\square`),
  item('ᵢx', '左下标', tex`{}_{#?}#?`, tex`{}_{\square}\square`),
  item('ⁿᵢx', '左上下标', tex`{}^{#?}_{#?}#?`, tex`{}^{\square}_{\square}\square`),

  item('ᵃxᵇ', '左右四角脚标', tex`{}^{#?}_{#?}#?^{#?}_{#?}`, tex`{}^{a}_{b}X^{c}_{d}`),
  item('Tᵃᵢ', '混合指标（先上后下）', tex`#?^{#?}{}_{#?}`, tex`T^a{}_i`),
  item('Tᵢᵃ', '混合指标（先下后上）', tex`#?_{#?}{}^{#?}`, tex`T_i{}^a`),
  item('Γμν', '三列混合指标（上下下）', tex`#?^{#?}{}_{#?}{}_{#?}`, tex`T^a{}_i{}_j`),

  item('ⁿ□', '上方堆叠', tex`\overset{#?}{#?}`, tex`\overset{\square}{\square}`),
  item('□ᵢ', '下方堆叠', tex`\underset{#?}{#?}`, tex`\underset{\square}{\square}`),
  item('ⁿ□ᵢ', '上下堆叠', tex`\overset{#?}{\underset{#?}{#?}}`, tex`\overset{a}{\underset{b}{\square}}`),
  item('|ᵇₐ', '代入上下限', tex`\left.#?\right|_{#?}^{#?}`, tex`\left.\square\right|_a^b`),

  item('□/□', '斜线分式', tex`{}^{#?}\!/\!{}_{#?}`, tex`{}^{\square}\!/\!{}_{\square}`),
  item('½', '行内小分式', tex`\tfrac{#?}{#?}`, tex`\tfrac{a}{b}`),
  item('a/b', '展示分式', tex`\dfrac{#?}{#?}`, tex`\dfrac{a}{b}`),
  item('a/ₓ', '连分式', tex`\frac{#?}{#?+\frac{#?}{#?}}`, tex`\frac{a}{b+\frac{c}{d}}`),

  item('□→□', '向右连接', tex`#?\to #?`),
  item('□←□', '向左连接', tex`#?\leftarrow #?`),
  item('ⁿ→ᵢ', '带上下标的右箭头', tex`\xrightarrow[#?]{#?}`, tex`\xrightarrow[b]{a}`),
  item('ⁿ←ᵢ', '带上下标的左箭头', tex`\xleftarrow[#?]{#?}`, tex`\xleftarrow[b]{a}`),

  item('x/y', '同行斜杠分数', tex`#?/#?`, tex`x/y`),
  item('÷', '除号分式', tex`#?\div #?`),
  item('x|ᵢ', '下限代入', tex`\left.#?\right|_{#?}`),
  item('□¦', '竖线标注', tex`#?\big|_{#?}^{#?}`),

  item('−3', '负细间距', tex`#?\!#?`),
  item('1', '一个数学单位间距', tex`#?\mkern1mu #?`),
  item('3', '细间距', tex`#?\,#?`),
  item('4', '中等间距', tex`#?\:#?`),
  item('5', '宽间距', tex`#?\;#?`),
  item('1M', '一字宽间距', tex`#?\quad #?`),
  item('2M', '两字宽间距', tex`#?\qquad #?`),
  item('xM', '半字宽间距', tex`#?\hspace{0.5em}#?`),
]

const relation = [
  item('+', '加号', '+'),
  item('−', '减号', '-'),
  shared('math-pm', '±'),
  shared('math-mp', '∓'),

  item('×', '乘号', tex`\times`),
  item('÷', '除号', tex`\div`),
  item('·', '点乘', tex`\cdot`),
  item('∗', '星号运算', tex`\ast`),

  item('=', '等于', '='),
  item('≠', '不等于', tex`\ne`),
  shared('math-equiv', '≡'),
  shared('approximately', '≈'),

  item('<', '小于', '<'),
  item('>', '大于', '>'),
  item('≤', '小于等于', tex`\le`),
  item('≥', '大于等于', tex`\ge`),

  shared('math-ll', '≪'),
  shared('math-gg', '≫'),
  item('≲', '小于或近似相等', tex`\lesssim`),
  item('≳', '大于或近似相等', tex`\gtrsim`),

  shared('math-simeq', '≃'),
  shared('math-sim', '∼'),
  item('≅', '全等', tex`\cong`),
  shared('proportional', '∝'),

  shared('math-in', '∈'),
  shared('math-notin', '∉'),
  item('∋', '包含元素', tex`\ni`),
  item('∅', '空集', tex`\emptyset`),

  item('⊂', '包含于', tex`\subset`),
  item('⊃', '包含', tex`\supset`),
  item('⊆', '子集', tex`\subseteq`),
  item('⊇', '超集', tex`\supseteq`),

  item('∩', '交集', tex`\cap`),
  item('∪', '并集', tex`\cup`),
  item('∧', '逻辑与', tex`\wedge`),
  item('∨', '逻辑或', tex`\vee`),

  item('∀', '任意', tex`\forall`),
  item('∃', '存在', tex`\exists`),
  item('∄', '不存在', tex`\nexists`),
  item('¬', '逻辑非', tex`\neg`),

  item('⊕', '圈加', tex`\oplus`),
  item('⊖', '圈减', tex`\ominus`),
  shared('math-otimes', '⊗'),
  item('⊘', '圈斜线', tex`\oslash`),

  item('⊙', '圈点', tex`\odot`),
  item('⊛', '圈星', tex`\circledast`),
  item('⊚', '双圈', tex`\circledcirc`),
  item('∘', '复合运算', tex`\circ`),

  shared('math-to', '→'),
  shared('math-Rightarrow', '⇒'),
  item('⇔', '等价双箭头', tex`\Leftrightarrow`),
  shared('math-leftrightarrow', '↔'),

  item('∠', '角', tex`\angle`),
  item('∡', '有向角', tex`\measuredangle`),
  shared('math-parallel', '∥'),
  shared('math-perp', '⊥'),

  item('◁', '左三角', tex`\triangleleft`),
  item('▷', '右三角', tex`\triangleright`),
  item('△', '三角形', tex`\triangle`),
  item('▽', '倒三角形', tex`\triangledown`),

  item('▭', '矩形', tex`\boxed{\phantom{xx}}`),
  item('□', '正方形', tex`\square`),
  item('◊', '菱形', tex`\lozenge`),
  item('○', '大圆圈', tex`\bigcirc`),

  item('…', '底部省略号', tex`\ldots`),
  item('⋯', '居中省略号', tex`\cdots`),
  item('⋮', '竖排省略号', tex`\vdots`),
  item('⋱', '斜排省略号', tex`\ddots`),

  shared('math-partial', '∂'),
  shared('math-nabla', '∇'),
  shared('hbar', 'ℏ'),
  shared('infinity', '∞'),

  item('≺', '先于', tex`\prec`),
  item('≻', '后于', tex`\succ`),
  item('≐', '点等于', tex`\doteq`),
  item('≜', '定义为', tex`\triangleq`),
  item('≙', '对应于', tex`\overset{\wedge}{=}`),
  item('≍', '渐近相等', tex`\asymp`),
  item('≖', '圆圈等于', tex`\eqcirc`),
  item('⋍', '反相似等于', tex`\backsimeq`),
  item('⊄', '不包含于', tex`\not\subset`),
  item('∌', '不包含元素', tex`\not\ni`),
  item('⊎', '不交并', tex`\uplus`),
  item('▱', '平行四边形', tex`\text{▱}`),
  item('∵', '因为', tex`\because`),
  item('∴', '所以', tex`\therefore`),
  item('≰', '不小于等于', tex`\nleq`),
  item('≱', '不大于等于', tex`\ngeq`),
]

const physics = [
  shared('ket', '|ψ⟩', tex`|\square\rangle`),
  shared('bra', '⟨φ|', tex`\langle\square|`),
  shared('inner-product', '⟨|⟩', tex`\langle i|j\rangle`),
  shared('matrix-element', '⟨A⟩', tex`\langle i|A|j\rangle`),

  shared('outer-product', '⟩⟨', tex`|i\rangle\langle j|`),
  shared('expectation', '⟨Â⟩', tex`\langle\hat{A}\rangle`),
  shared('commutator', '[,]', tex`[\square,\square]`),
  shared('anticommutator', '{,}', tex`\{\square,\square\}`),

  shared('qm-creation', 'â†', tex`\hat{a}^{\dagger}`),
  shared('qm-annihilation', 'â', tex`\hat{a}`),
  shared('qft-lorentz-matrix', 'Λμν', tex`\Lambda^\mu{}_\nu`),
  shared('qft-lagrangian', 'ℒ'),

  shared('qft-gamma', 'γμ', tex`\gamma^\mu`),
  shared('qft-dirac-adjoint', 'ψ̄', tex`\bar{\psi}`),
  shared('qft-slash-p', 'p̸', tex`\not p`),
  shared('qft-derivative', '∂μ', tex`\partial_\mu`),
]

const special = [
  item('°', '度数', tex`{}^\circ`),
  item('′', '一撇', tex`{}^\prime`),
  item('″', '双撇', tex`{}^{\prime\prime}`),
  item('‴', '三撇', tex`{}^{\prime\prime\prime}`),

  shared('math-partial', '∂'),
  shared('math-nabla', '∇'),
  shared('hbar', 'ℏ'),
  shared('math-ell', 'ℓ'),

  item('ı', '无点 i', tex`\imath`),
  item('ȷ', '无点 j', tex`\jmath`),
  item('ℵ', '阿列夫', tex`\aleph`),
  item('∅', '斜线空集', tex`\varnothing`),

  item('✓', '勾号', tex`\checkmark`),
  shared('math-dagger', '†'),
  item('‡', '双匕首号', tex`\ddagger`),
  item('√', '根号符号', tex`\surd`),

  item('ℜ', '实部符号', tex`\Re`),
  item('ℑ', '虚部符号', tex`\Im`),
  item('℘', '魏尔斯特拉斯函数', tex`\wp`),
  shared('infinity', '∞'),

  item('℧', '电导单位姆欧', tex`\mho`),
  item('ð', '小写 Eth', tex`\eth`),
  item('∁', '补集', tex`\complement`),
  item('ħ', '斜线 h', tex`\hslash`),
  item('‰', '千分号', tex`\text{‰}`),
  item('¶', '段落记号', tex`\text{¶}`),
  item('℃', '摄氏度', tex`{}^\circ\mathrm{C}`),
  item('×', '叉号', tex`\times`),
  item('⊥', '正交符号', tex`\bot`),
  item('¬', '否定符号', tex`\neg`),
  item('∝', '成比例', tex`\propto`),
  item('λ', '小写 Lambda', tex`\lambda`),

  // MathLive treats \textcircled as an unknown command. Preserve the glyph
  // as text, as for other Unicode annotations in a Chinese document.
  ...Array.from('①②③④⑤⑥⑦⑧', (label, i) => item(label, '圈号 ' + (i + 1), tex`\text{${label}}`)),

  item('ℚ', '有理数集', tex`\mathbb{Q}`),
  shared('math-complex-space', 'ℂ'),
  shared('math-real-space', 'ℝ'),
  item('ℕ', '自然数集', tex`\mathbb{N}`),
  item('ℤ', '整数集', tex`\mathbb{Z}`),
  item('𝔸', '黑板粗体字母', tex`\mathbb{#?}`, tex`\mathbb{A}`),

  ...Array.from('𝒜ℬ𝒞𝒟ℰℱ𝒢ℋℐ𝒥𝒦ℒℳ𝒩𝒪𝒫𝒬ℛ𝒮𝒯𝒰𝒱𝒲𝒳𝒴𝒵', (label, i) => {
    const letter = String.fromCharCode(65 + i)
    return item(label, '花体 ' + letter, tex`\mathcal{${letter}}`)
  }),
]

export const quickGroups: { id: string; name: string; items: QuickSymbol[] }[] = [
  { id: 'greek', name: '希腊字母', items: greek },
  { id: 'structure', name: '分式与脚标', items: structure },
  { id: 'relation', name: '运算与关系', items: relation },
  { id: 'physics', name: '物理速记', items: physics },
  { id: 'special', name: '特殊字符', items: special },
]
