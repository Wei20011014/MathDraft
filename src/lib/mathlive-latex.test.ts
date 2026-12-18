import assert from 'node:assert/strict'
import test from 'node:test'
import { normalizeMathLiveLatex } from './mathlive-latex.ts'

test('newly typed colors are exported using the same TeX palette as a styled selection', () => {
  const raw = String.raw
  assert.equal(normalizeMathLiveLatex(raw`\textcolor{#D7170B}{x}+\color{#0d80f2}y`),
    raw`\textcolor{red}{x}+\color{blue}y`)
  const comment = raw`% \textcolor{#D7170B}{x}`
  assert.equal(normalizeMathLiveLatex(comment), comment)
})

test('a visual row edit preserves the Dirac slash, bra-ket delimiters, and bold loop momentum', () => {
  const edited = String.raw`\begin{align}
S_F(p)&=\frac{i(\notp+m)}{p^2-m^2+i\epsilon}\\
M&=\left\langle f\middle{|}\hat H(\bm{\ell})\middle{|}i\right\rangle
\end{align}`
  const expected = String.raw`\begin{align}
S_F(p)&=\frac{i(\not p+m)}{p^2-m^2+i\epsilon}\\
M&=\left\langle f\middle|\hat H(\boldsymbol{\ell})\middle|i\right\rangle
\end{align}`
  assert.equal(normalizeMathLiveLatex(edited), expected)
  assert.equal(normalizeMathLiveLatex(expected), expected)
})

test('only a single fused argument follows the not command', () => {
  const untouched = String.raw`x\notin S,\notni,\notag,\not\partial,\not{p},\not p,\notprocess,\notp@macro,\bmatrix,\bmExtra{x}`
  assert.equal(normalizeMathLiveLatex(untouched), untouched)
  assert.equal(normalizeMathLiveLatex(String.raw`\notP_1-\notq+\notk`), String.raw`\not P_1-\not q+\not k`)
})

test('middle delimiters cannot fuse with a following variable or absorb unknown groups', () => {
  const source = String.raw`\middle{\vert}x\middle{\Vert}\psi\middle{\|}y\middle{\}}z\middle{.}\middle{\custom}\middle{xy}`
  assert.equal(normalizeMathLiveLatex(source), String.raw`\middle\vert x\middle\Vert\psi\middle\|y\middle\}z\middle.\middle{\custom}\middle{xy}`)
})

test('escaped slashes, comments and escaped percent signs retain their TeX boundaries', () => {
  const source = String.raw`\\notp \\bm{X} \\middle{|} % \notp \bm{Y} \middle{|}
\%\notp \\\bm{\sigma}`
  assert.equal(normalizeMathLiveLatex(source), String.raw`\\notp \\bm{X} \\middle{|} % \notp \bm{Y} \middle{|}
\%\not p \\\boldsymbol{\sigma}`)
})
