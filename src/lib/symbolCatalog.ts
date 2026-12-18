import { fieldSymbols } from './fieldSymbols.ts';
import { mathSymbols } from './mathSymbols.ts';
import { quantumSymbols } from './quantumSymbols.ts';
import { scatteringSymbols } from './scatteringSymbols.ts';

export const SYMBOL_CATEGORIES = [
  { id: 'common', name: '常用数学' },
  { id: 'calculus', name: '微积分' },
  { id: 'linear', name: '线性代数' },
  { id: 'dirac', name: 'Dirac 记号' },
  { id: 'quantum', name: '量子力学' },
  { id: 'spin', name: '自旋与角动量' },
  { id: 'field', name: '场与时空' },
  { id: 'spinor', name: '旋量与 γ 矩阵' },
  { id: 'gauge', name: '规范场' },
  { id: 'propagator', name: '量子场与传播子' },
  { id: 'scattering', name: '散射与衰变' },
  { id: 'functional', name: '路径积分与重整化' },
  { id: 'greek', name: '希腊字母' },
  { id: 'structure', name: '分式与脚标' },
  { id: 'relation', name: '运算与关系' },
  { id: 'special', name: '特殊字符' },
  { id: 'accent', name: '重音与向量' },
  { id: 'wide', name: '上下装饰' },
  { id: 'bracket', name: '括号与定界符' },
  { id: 'integral', name: '积分' },
  { id: 'operator', name: '大型算符' },
  { id: 'matrix', name: '矩阵与分段' },
  { id: 'arrow', name: '箭头' },
  { id: 'physics', name: '物理速记' },
] as const;

export type SymbolCategory = typeof SYMBOL_CATEGORIES[number]['id'] | 'custom';
export interface SymbolTemplate {
  id: string;
  name: string;
  category: SymbolCategory;
  latex: string;
  preview: string;
  keywords: string[];
}

const item = (id: string, name: string, category: SymbolCategory, latex: string, preview: string, keywords: string): SymbolTemplate =>
  ({ id, name, category, latex, preview, keywords: keywords.split(' ') });

// Templates use MathLive placeholders; previews show representative expressions.
// Dirac templates deliberately use standard delimiters instead of package macros.
export const BASE_TEMPLATES: SymbolTemplate[] = [
  item('sum', '求和', 'common', String.raw`\sum_{#?}^{#?}#?`, String.raw`\sum_{n=1}^{N}a_n`, 'sum summation sigma 求和 求和号'),
  item('product', '连乘', 'common', String.raw`\prod_{#?}^{#?}#?`, String.raw`\prod_{n=1}^{N}a_n`, 'product prod 连乘 乘积'),
  item('fraction', '分式', 'common', String.raw`\frac{#?}{#?}`, String.raw`\frac{a}{b}`, 'fraction frac 分数 分式'),
  item('square-root', '平方根', 'common', String.raw`\sqrt{#?}`, String.raw`\sqrt{x}`, 'sqrt root 平方根 根式'),
  item('nth-root', 'n 次方根', 'common', String.raw`\sqrt[#?]{#?}`, String.raw`\sqrt[n]{x}`, 'root sqrt 次方根'),
  item('power', '幂与指数', 'common', String.raw`#?^{#?}`, String.raw`\square^{\square}`, 'power exponent 幂 上标 指数'),
  item('binomial', '二项式系数', 'common', String.raw`\binom{#?}{#?}`, String.raw`\binom{n}{k}`, 'binomial binom combination 组合数'),
  item('absolute', '绝对值', 'common', String.raw`\left|#?\right|`, String.raw`\left|x\right|`, 'absolute abs 绝对值 模'),
  item('infinity', '无穷大', 'common', String.raw`\infty`, String.raw`\infty`, 'infinity infty 无穷 无限'),
  item('approximately', '约等于', 'common', String.raw`\approx`, String.raw`\approx`, 'approximately approx 近似 约等于'),
  item('proportional', '正比于', 'common', String.raw`\propto`, String.raw`\propto`, 'proportional propto 正比 比例'),

  item('integral', '定积分', 'calculus', String.raw`\int_{#?}^{#?}#?\,\mathrm{d}#?`, String.raw`\int_a^b f(x)\,\mathrm{d}x`, 'integral int 积分 定积分'),
  item('indefinite-integral', '不定积分', 'calculus', String.raw`\int #?\,\mathrm{d}#?`, String.raw`\int f(x)\,\mathrm{d}x`, 'integral int 不定积分'),
  item('contour-integral', '闭合积分', 'calculus', String.raw`\oint_{#?}#?\,\mathrm{d}#?`, String.raw`\oint_C f(z)\,\mathrm{d}z`, 'contour oint 环路 围道 闭合积分'),
  item('double-integral', '二重积分', 'calculus', String.raw`\iint_{#?}#?\,\mathrm{d}#?`, String.raw`\iint_D f\,\mathrm{d}S`, 'iint double integral 二重积分 面积分'),
  item('limit', '极限', 'calculus', String.raw`\lim_{#?\to #?}#?`, String.raw`\lim_{x\to 0}f(x)`, 'lim limit 极限'),
  item('derivative', '导数', 'calculus', String.raw`\frac{\mathrm{d}#?}{\mathrm{d}#?}`, String.raw`\frac{\mathrm{d}f}{\mathrm{d}x}`, 'derivative differential 导数 微分'),
  item('partial-derivative', '偏导数', 'calculus', String.raw`\frac{\partial #?}{\partial #?}`, String.raw`\frac{\partial f}{\partial x}`, 'partial derivative 偏导 偏微分'),
  item('gradient', '梯度', 'calculus', String.raw`\nabla #?`, String.raw`\nabla f`, 'gradient nabla 梯度'),
  item('divergence', '散度', 'calculus', String.raw`\nabla\cdot #?`, String.raw`\nabla\cdot\mathbf{A}`, 'divergence 散度'),
  item('curl', '旋度', 'calculus', String.raw`\nabla\times #?`, String.raw`\nabla\times\mathbf{A}`, 'curl 旋度'),
  item('laplacian', '拉普拉斯算子', 'calculus', String.raw`\nabla^2 #?`, String.raw`\nabla^2\psi`, 'laplacian nabla 拉普拉斯 算子'),

  item('matrix', '二阶矩阵', 'linear', String.raw`\begin{pmatrix}#?&#?\\#?&#?\end{pmatrix}`, String.raw`\begin{pmatrix}a&b\\c&d\end{pmatrix}`, 'matrix pmatrix 矩阵'),
  item('column-vector', '列向量', 'linear', String.raw`\begin{pmatrix}#?\\#?\\#?\end{pmatrix}`, String.raw`\begin{pmatrix}x\\y\\z\end{pmatrix}`, 'vector column 列向量'),
  item('determinant', '行列式', 'linear', String.raw`\begin{vmatrix}#?&#?\\#?&#?\end{vmatrix}`, String.raw`\begin{vmatrix}a&b\\c&d\end{vmatrix}`, 'det determinant vmatrix 行列式'),
  item('trace', '迹', 'linear', String.raw`\operatorname{Tr}\left(#?\right)`, String.raw`\operatorname{Tr}(A)`, 'trace tr 迹'),
  item('transpose', '转置', 'linear', String.raw`#?^{\mathsf{T}}`, String.raw`A^{\mathsf{T}}`, 'transpose 转置'),
  item('adjoint', '厄米共轭', 'linear', String.raw`#?^{\dagger}`, String.raw`A^{\dagger}`, 'adjoint dagger hermitian 厄米 共轭 转置'),
  item('tensor-product', '张量积', 'linear', String.raw`#?\otimes #?`, String.raw`A\otimes B`, 'tensor otimes 张量积 直积'),
  item('direct-sum', '直和', 'linear', String.raw`#?\oplus #?`, String.raw`V\oplus W`, 'direct sum oplus 直和'),
  item('norm', '范数', 'linear', String.raw`\left\lVert #?\right\rVert`, String.raw`\left\lVert\mathbf{v}\right\rVert`, 'norm lVert 范数'),

  item('ket', 'Ket 右矢', 'dirac', String.raw`\left|#?\right\rangle`, String.raw`\left|\psi\right\rangle`, 'dirac ket state right vector 右矢 态矢'),
  item('bra', 'Bra 左矢', 'dirac', String.raw`\left\langle #?\right|`, String.raw`\left\langle\phi\right|`, 'dirac bra left vector 左矢'),
  item('inner-product', '内积 · Bra–Ket', 'dirac', String.raw`\left\langle #?\middle|#?\right\rangle`, String.raw`\left\langle\phi\middle|\psi\right\rangle`, 'dirac braket inner overlap 内积 重叠 振幅'),
  item('outer-product', '外积 · Ket–Bra', 'dirac', String.raw`\left|#?\right\rangle\!\left\langle #?\right|`, String.raw`\left|\psi\right\rangle\!\left\langle\phi\right|`, 'dirac ketbra outer dyad 外积 并矢'),
  item('matrix-element', '矩阵元', 'dirac', String.raw`\left\langle #?\middle|#?\middle|#?\right\rangle`, String.raw`\left\langle\phi\middle|\hat{A}\middle|\psi\right\rangle`, 'dirac bra ket matrix element operator 矩阵元 算符 跃迁'),
  item('expectation', '期望值', 'dirac', String.raw`\left\langle\psi\middle|#?\middle|\psi\right\rangle`, String.raw`\left\langle\psi\middle|\hat{A}\middle|\psi\right\rangle`, 'dirac expectation mean average 期望值 平均值'),
  item('basis-ket', '基矢', 'dirac', String.raw`\left|#?_{#?}\right\rangle`, String.raw`\left|n\right\rangle`, 'basis ket eigenstate 基矢 本征态'),
  item('completeness', '完备性关系', 'dirac', String.raw`\sum_n\left|n\right\rangle\!\left\langle n\right|=\hat{I}`, String.raw`\sum_n\left|n\right\rangle\!\left\langle n\right|=\hat{I}`, 'dirac completeness identity 完备性 单位算符'),
  item('wavefunction', '坐标表象波函数', 'dirac', String.raw`\psi(x)=\left\langle x\middle|\psi\right\rangle`, String.raw`\psi(x)=\left\langle x\middle|\psi\right\rangle`, 'wavefunction position representation 波函数 坐标 表象'),

  item('hbar', '约化普朗克常数', 'quantum', String.raw`\hbar`, String.raw`\hbar`, 'hbar planck 普朗克 约化'),
  item('operator', '算符', 'quantum', String.raw`\hat{#?}`, String.raw`\hat{A}`, 'operator hat 算符'),
  item('commutator', '对易子', 'quantum', String.raw`\left[#?,#?\right]`, String.raw`\left[\hat{A},\hat{B}\right]`, 'commutator bracket 对易子 对易关系'),
  item('anticommutator', '反对易子', 'quantum', String.raw`\left\{#?,#?\right\}`, String.raw`\left\{\hat{A},\hat{B}\right\}`, 'anticommutator 反对易子'),
  item('density-operator', '密度算符', 'quantum', String.raw`\hat{\rho}=\sum_n p_n\left|\psi_n\right\rangle\!\left\langle\psi_n\right|`, String.raw`\hat{\rho}=\sum_n p_n|\psi_n\rangle\langle\psi_n|`, 'density rho mixed state 密度 算符 混合态'),
  item('schrodinger', '薛定谔方程', 'quantum', String.raw`i\hbar\frac{\partial}{\partial t}\left|\psi\right\rangle=\hat{H}\left|\psi\right\rangle`, String.raw`i\hbar\partial_t|\psi\rangle=\hat{H}|\psi\rangle`, 'schrodinger schrödinger equation hamiltonian 薛定谔 哈密顿'),
  item('creation-annihilation', '产生与湮灭算符', 'quantum', String.raw`\hat{a}^{\dagger},\;\hat{a}`, String.raw`\hat{a}^{\dagger},\;\hat{a}`, 'creation annihilation ladder 产生 湮灭 升降'),
  item('kronecker-delta', 'Kronecker δ', 'quantum', String.raw`\delta_{#?#?}`, String.raw`\delta_{ij}`, 'kronecker delta 克罗内克 δ'),
  item('dirac-delta', 'Dirac δ 函数', 'quantum', String.raw`\delta\left(#?\right)`, String.raw`\delta(x-x')`, 'dirac delta distribution 狄拉克 δ 函数'),

  ...[
    ['alpha', 'α · Alpha', 'alpha 阿尔法'], ['beta', 'β · Beta', 'beta 贝塔'],
    ['gamma', 'γ · Gamma', 'gamma 伽马'], ['delta', 'δ · Delta', 'delta 德尔塔'],
    ['epsilon', 'ϵ · Epsilon', 'epsilon 艾普西龙'], ['varepsilon', 'ε · Epsilon 变体', 'varepsilon 艾普西龙'],
    ['zeta', 'ζ · Zeta', 'zeta 泽塔'], ['eta', 'η · Eta', 'eta 伊塔'],
    ['theta', 'θ · Theta', 'theta 西塔'], ['vartheta', 'ϑ · Theta 变体', 'vartheta 西塔'],
    ['iota', 'ι · Iota', 'iota 约塔'], ['kappa', 'κ · Kappa', 'kappa 卡帕'],
    ['lambda', 'λ · Lambda', 'lambda 拉姆达'], ['mu', 'μ · Mu', 'mu 缪'],
    ['nu', 'ν · Nu', 'nu 纽'], ['xi', 'ξ · Xi', 'xi 克西'],
    ['pi', 'π · Pi', 'pi 圆周率'], ['rho', 'ρ · Rho', 'rho 柔'],
    ['varrho', 'ϱ · Rho 变体', 'varrho 柔'], ['sigma', 'σ · Sigma', 'sigma 西格玛'],
    ['tau', 'τ · Tau', 'tau 陶'], ['upsilon', 'υ · Upsilon', 'upsilon 宇普西龙'],
    ['phi', 'ϕ · Phi', 'phi 斐'], ['varphi', 'φ · Phi 变体', 'varphi 斐'],
    ['chi', 'χ · Chi', 'chi 卡方'],
    ['psi', 'ψ · Psi', 'psi 普赛 波函数'], ['omega', 'ω · Omega', 'omega 欧米伽'],
    ['Gamma', 'Γ · Gamma', 'gamma 大写 伽马'], ['Delta', 'Δ · Delta', 'delta 大写 德尔塔'],
    ['Theta', 'Θ · Theta', 'theta 大写 西塔'], ['Lambda', 'Λ · Lambda', 'lambda 大写 拉姆达'],
    ['Xi', 'Ξ · Xi', 'xi 大写 克西'], ['Pi', 'Π · Pi', 'pi 大写'],
    ['Sigma', 'Σ · Sigma', 'sigma 大写 西格玛'], ['Upsilon', 'Υ · Upsilon', 'upsilon 大写 宇普西龙'],
    ['Phi', 'Φ · Phi', 'phi 大写 斐'], ['Psi', 'Ψ · Psi', 'psi 大写 普赛'],
    ['Omega', 'Ω · Omega', 'omega 大写 欧米伽'],
  ].map(([command, name, keywords]) => item(`greek-${command}`, name, 'greek', `\\${command}`, `\\${command}`, keywords)),
  ...quantumSymbols,
  ...fieldSymbols,
  ...scatteringSymbols,
  ...mathSymbols,
];
