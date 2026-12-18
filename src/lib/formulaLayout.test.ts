import assert from 'node:assert/strict';
import test from 'node:test';
import { formatAlignBody, hasAlignmentPoint, layoutAlignment, type FormulaAlignment } from './alignment.ts';

const raw = String.raw;
const modes: FormulaAlignment[] = ['left', 'center', 'right', 'equals'];

test('only meaningful outer alignment points count, ignoring native empty cells', () => {
  for (const body of [
    '', '&', 'x &', raw`x & \nonumber \\ y &`, raw`x & \notag % a &=b
\\ &`, raw`x\&y + \text{x&y} + \begin{bmatrix}a&b\\c&d\end{bmatrix}`,
  ]) assert.equal(hasAlignmentPoint(body), false, body);
  for (const body of ['x &=y', '&=z', raw`x & \%`, raw`x & \\ a & b`, 'a&&b']) {
    assert.equal(hasAlignmentPoint(body), true, body);
  }
});

test('equals uses only the first outer equality and preserves row modifiers and numbering', () => {
  const body = raw`a=b=c & \nonumber \\*[1ex]
 &=d \notag \\[2pt]
 \alpha&x = z`;
  const aligned = raw`a&=b=c \nonumber \\*[1ex]
 &=d \notag \\[2pt]
 \alpha x &= z`;
  assert.equal(layoutAlignment(body, 'equals'), aligned);
  assert.equal(layoutAlignment(aligned, 'equals'), aligned);
  assert.equal(layoutAlignment(formatAlignBody(body), 'equals'), formatAlignBody(aligned));
});

test('nested equality and column tokens inside math structures remain untouched', () => {
  for (const nested of [
    raw`\begin{matrix}i=1&b\\c&d\end{matrix}`,
    raw`\left(x=y\right)`, raw`\text{x=y & z}`, raw`\sum_{n=1}^{N}a_n`,
    raw`\begingroup x=y\endgroup`, raw`P(X=x)`, raw`\sqrt[n=2]{x}`,
    raw`P(\left(x=y\right)+a=b)`, raw`a\=b`, raw`a\not=b`,
    raw`a % = ignored
+b`,
  ]) {
    assert.equal(layoutAlignment(nested, 'equals'), nested);
    assert.equal(layoutAlignment(nested + '=z', 'equals'), nested + '&=z');
  }
});

test('left, center and right remove only outer pairs without merging TeX command names', () => {
  const body = raw`\alpha&x \nonumber \\[2pt] &=\begin{matrix}a&b\\c&d\end{matrix} \notag \\ \& & \beta`;
  const expected = raw`\alpha x \nonumber \\[2pt] =\begin{matrix}a&b\\c&d\end{matrix} \notag \\ \& \beta`;
  for (const mode of modes.slice(0, 3)) {
    assert.equal(layoutAlignment(body, mode), expected);
    assert.equal(layoutAlignment(expected, mode), expected);
    assert.equal(layoutAlignment(raw`x\\&[A,B]=C`, mode), raw`x\\{}[A,B]=C`);
    assert.equal(layoutAlignment(raw`a % note
&b`, mode), raw`a % note
b`);
  }
});

test('manual multi-column layouts and rows without any equality are never guessed at', () => {
  const manual = raw`x &=y & a &= b \\[5pt] z &= t`;
  for (const mode of modes) assert.equal(layoutAlignment(manual, mode), manual);
  const untouched = raw`u&\to v \\ x & \nonumber \\ \frac{y=z}{`;
  assert.equal(layoutAlignment(untouched, 'equals'), untouched);
  assert.equal(layoutAlignment(raw`x=y\\a&\to b\\`, 'equals'), raw`x&=y\\a&\to b\\`);
});
