import type { QuickSymbol } from './quickSymbols.ts'

const tex = String.raw

// Keep the preview independent of the editor's placeholder syntax. Each
// template uses only standard LaTeX, amsmath and amssymb commands.
function mark(label: string, name: string, latex: string): QuickSymbol {
  return { label, name, latex, preview: latex.replaceAll('#?', '\\square') }
}

function above(symbol: string, name: string, latex: string): QuickSymbol {
  return mark(symbol + '□', '上' + name, tex`\overset{${latex}}{#?}`)
}

function below(symbol: string, name: string, latex: string): QuickSymbol {
  return mark('□' + symbol, '下' + name, tex`\underset{${latex}}{#?}`)
}

// Each pair of upper marks sits above the corresponding lower pair.
const accent = [
  mark('ẋ', '上单点', tex`\dot{#?}`),
  mark('x⃛', '上三点', tex`\dddot{#?}`),
  below('•', '单点', tex`\bullet`),
  below('…', '三点', tex`\scriptscriptstyle\bullet\bullet\bullet`),

  mark('ẍ', '上双点', tex`\ddot{#?}`),
  mark('x⃜', '上四点', tex`\ddddot{#?}`),
  below('••', '双点', tex`\bullet\bullet`),
  below('‥‥', '四点', tex`\scriptscriptstyle\bullet\bullet\bullet\bullet`),

  mark('x⃗', '向量', tex`\vec{#?}`),
  above('⇀', '右半箭头', tex`\rightharpoonup`),
  below('→', '右箭头', tex`\rightarrow`),
  below('⇁', '右半箭头', tex`\rightharpoondown`),

  above('↔', '双向箭头', tex`\leftrightarrow`),
  above('⇌', '平衡箭头', tex`\rightleftharpoons`),
  below('↔', '双向箭头', tex`\leftrightarrow`),
  below('⇌', '平衡箭头', tex`\rightleftharpoons`),

  above('⇉', '双右箭头', tex`\rightrightarrows`),
  above('→', '右箭头', tex`\rightarrow`),
  below('⇉', '双右箭头', tex`\rightrightarrows`),
  below('⇀', '右上半箭头', tex`\rightharpoonup`),

  above('←', '左箭头', tex`\leftarrow`),
  above('↼', '左半箭头', tex`\leftharpoonup`),
  below('←', '左箭头', tex`\leftarrow`),
  below('↽', '左半箭头', tex`\leftharpoondown`),

  mark('x̃', '上波浪', tex`\tilde{#?}`),
  above('∼', '波浪线', tex`\sim`),
  below('∼', '波浪线', tex`\sim`),
  below('≈', '双波浪', tex`\approx`),

  mark('x̂', '上帽', tex`\hat{#?}`),
  mark('x̌', '上倒帽', tex`\check{#?}`),
  below('∧', '帽', tex`\wedge`),
  below('∨', '倒帽', tex`\vee`),

  above('∧', '尖角', tex`\wedge`),
  above('∨', '倒尖角', tex`\vee`),
  below('△', '三角', tex`\triangle`),
  below('▽', '倒三角', tex`\triangledown`),

  above('⌢', '短弧', tex`\smallfrown`),
  mark('x̆', '上短音符', tex`\breve{#?}`),
  below('⌢', '短弧', tex`\smallfrown`),
  below('⌣', '短音符', tex`\smallsmile`),

  mark('x̄', '上短横', tex`\bar{#?}`),
  mark('x̊', '上圆圈', tex`\mathring{#?}`),
  below('−', '短横', '-'),
  below('∘', '圆圈', tex`\circ`),

  mark('x̀', '上重音', tex`\grave{#?}`),
  mark('x́', '上锐音', tex`\acute{#?}`),
  below('′', '撇号', tex`\prime`),
  below('‵', '反撇号', tex`\backprime`),

  above('⊓', '方弧', tex`\sqcap`),
  above('∗', '星号', tex`\ast`),
  below('⊔', '方弧', tex`\sqcup`),
  below('∗', '星号', tex`\ast`),
]

// Use stretchable delimiters where available. Fixed arcs and square caps
// are built by stacking standard symbols instead of requiring a font package.
const wide = [
  mark('⌢', '上圆弧', tex`\overset{\frown}{#?}`),
  mark('⏞', '上花括号', tex`\overbrace{#?}`),
  mark('⏟', '下花括号', tex`\underbrace{#?}`),
  mark('⌣', '下圆弧', tex`\underset{\smile}{#?}`),

  mark('∼', '宽波浪', tex`\widetilde{#?}`),
  mark('¯', '上横线', tex`\overline{#?}`),
  mark('▁', '下横线', tex`\underline{#?}`),
  mark('⌃', '宽帽', tex`\widehat{#?}`),

  mark('⎴', '上方括号', tex`\overset{\textstyle\sqcap}{#?}`),
  mark('═', '上双横线', tex`\overline{\overline{#?}}`),
  mark('═', '下双横线', tex`\underline{\underline{#?}}`),
  mark('⎵', '下方括号', tex`\underset{\textstyle\sqcup}{#?}`),

  mark('⟶', '上长右箭头', tex`\overrightarrow{#?}`),
  mark('⟷', '上长双向箭头', tex`\overleftrightarrow{#?}`),
  mark('⟵', '上长左箭头', tex`\overleftarrow{#?}`),
  mark('⇀', '上长半箭头', tex`\overset{-\!\rightharpoonup}{#?}`),

  mark('⟶', '下长右箭头', tex`\underrightarrow{#?}`),
  mark('⟷', '下长双向箭头', tex`\underleftrightarrow{#?}`),
  mark('⟵', '下长左箭头', tex`\underleftarrow{#?}`),
  mark('⇁', '下长半箭头', tex`\underset{-\!\rightharpoondown}{#?}`),

  mark('⏞ⁿ', '上花括号注释', tex`\overbrace{#?}^{#?}`),
  mark('⏟ₙ', '下花括号注释', tex`\underbrace{#?}_{#?}`),
  mark('□ⁿ', '上方注释', tex`\overset{#?}{#?}`),
  mark('□ₙ', '下方注释', tex`\underset{#?}{#?}`),
]

function arrow(label: string, name: string, command: string): QuickSymbol {
  return { label, name, latex: '\\' + command }
}

const arrows = [
  arrow('←', '左箭头', 'leftarrow'),
  arrow('↑', '上箭头', 'uparrow'),
  arrow('→', '右箭头', 'rightarrow'),
  arrow('↓', '下箭头', 'downarrow'),

  arrow('↔', '双向箭头', 'leftrightarrow'),
  arrow('↕', '上下箭头', 'updownarrow'),
  arrow('↖', '左上箭头', 'nwarrow'),
  arrow('↗', '右上箭头', 'nearrow'),

  arrow('↘', '右下箭头', 'searrow'),
  arrow('↙', '左下箭头', 'swarrow'),
  arrow('↦', '映射到', 'mapsto'),
  arrow('⟼', '长映射', 'longmapsto'),

  arrow('↩', '左钩箭头', 'hookleftarrow'),
  arrow('↪', '右钩箭头', 'hookrightarrow'),
  arrow('↼', '向左上半箭头', 'leftharpoonup'),
  arrow('↽', '向左下半箭头', 'leftharpoondown'),

  arrow('⇀', '向右上半箭头', 'rightharpoonup'),
  arrow('⇁', '向右下半箭头', 'rightharpoondown'),
  arrow('⇌', '右左平衡箭头', 'rightleftharpoons'),
  arrow('⇋', '左右平衡箭头', 'leftrightharpoons'),

  arrow('⇐', '双线左箭头', 'Leftarrow'),
  arrow('⇑', '双线上箭头', 'Uparrow'),
  arrow('⇒', '双线右箭头', 'Rightarrow'),
  arrow('⇓', '双线下箭头', 'Downarrow'),

  arrow('⇔', '双线双向箭头', 'Leftrightarrow'),
  arrow('⇕', '双线上下箭头', 'Updownarrow'),
  arrow('⟵', '长左箭头', 'longleftarrow'),
  arrow('⟶', '长右箭头', 'longrightarrow'),

  arrow('⟷', '长双向箭头', 'longleftrightarrow'),
  arrow('⟸', '长双线左箭头', 'Longleftarrow'),
  arrow('⟹', '长双线右箭头', 'Longrightarrow'),
  arrow('⟺', '长双线双向箭头', 'Longleftrightarrow'),

  mark('⬅', '粗左箭头', tex`\boldsymbol{\leftarrow}`),
  mark('➡', '粗右箭头', tex`\boldsymbol{\rightarrow}`),
  arrow('↚', '否定左箭头', 'nleftarrow'),
  arrow('↛', '否定右箭头', 'nrightarrow'),

  arrow('↞', '向左双头箭头', 'twoheadleftarrow'),
  arrow('↠', '向右双头箭头', 'twoheadrightarrow'),
  arrow('↢', '左带尾箭头', 'leftarrowtail'),
  arrow('↣', '右带尾箭头', 'rightarrowtail'),

  arrow('↫', '左环形箭头', 'looparrowleft'),
  arrow('↬', '右环形箭头', 'looparrowright'),
  arrow('⇝', '右波浪箭头', 'rightsquigarrow'),
  arrow('↭', '双向波浪箭头', 'leftrightsquigarrow'),

  arrow('↰', '向左转折箭头', 'Lsh'),
  arrow('↱', '向右转折箭头', 'Rsh'),
  arrow('↶', '左弧形箭头', 'curvearrowleft'),
  arrow('↷', '右弧形箭头', 'curvearrowright'),

  arrow('↺', '逆时针箭头', 'circlearrowleft'),
  arrow('↻', '顺时针箭头', 'circlearrowright'),
  arrow('⇄', '右左双箭头', 'rightleftarrows'),
  arrow('⇆', '左右双箭头', 'leftrightarrows'),

  mark('□', '方框', tex`\boxed{#?}`),
  mark('↑', '自旋向上框', tex`\boxed{\uparrow}`),
  mark('↓', '自旋向下框', tex`\boxed{\downarrow}`),
  mark('↑↓', '自旋配对框', tex`\boxed{\uparrow\downarrow}`),

  mark('ⁿ=', '等号上标注', tex`\overset{#?}{=}`),
  mark('ⁿ⇌', '平衡箭头上标注', tex`\overset{#?}{\rightleftharpoons}`),
  mark('ⁿ⇋', '逆平衡箭头上标注', tex`\overset{#?}{\leftrightharpoons}`),
  mark('ⁿ∼', '相似号上标注', tex`\overset{#?}{\sim}`),

  mark('ⁿ→', '右箭头上标注', tex`\xrightarrow{#?}`),
  mark('ⁿ←', '左箭头上标注', tex`\xleftarrow{#?}`),
  mark('ⁿ↔', '双向箭头上标注', tex`\overset{#?}{\longleftrightarrow}`),
  mark('ⁿ⇒', '双线箭头上标注', tex`\overset{#?}{\Longrightarrow}`),

  arrow('↮', '否定双向箭头', 'nleftrightarrow'),
  arrow('⇍', '否定双线左箭头', 'nLeftarrow'),
  arrow('⇏', '否定双线右箭头', 'nRightarrow'),
  arrow('⇎', '否定双线双向箭头', 'nLeftrightarrow'),
]

export const markGroups: { id: string; name: string; items: QuickSymbol[] }[] = [
  { id: 'accent', name: '重音', items: accent },
  { id: 'wide', name: '长装饰', items: wide },
  { id: 'arrow', name: '箭头', items: arrows },
]
