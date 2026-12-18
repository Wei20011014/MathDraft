import assert from 'node:assert/strict';
import test from 'node:test';
import { formatAlignBody, previewAlignBody, splitAlignmentColumns, splitAlignmentRows, splitAlignmentStructure } from './alignment.ts';

test('only the final outer row remains numbered', () => {
  const source = String.raw`f'(x) &= \lim_{h\to 0}\frac{(x+h)^2-x^2}{h} \\
  &= \lim_{h\to 0}(2x+h) \\
  &= 2x`;
  assert.equal(formatAlignBody(source), String.raw`f'(x) &= \lim_{h\to 0}\frac{(x+h)^2-x^2}{h} \nonumber \\
&= \lim_{h\to 0}(2x+h) \nonumber \\
&= 2x`);
});

test('normalizes duplicate notag/nonumber controls and is idempotent', () => {
  const source = String.raw`a \notag &= b \nonumber \notag \\ b &= c \nonumber`;
  const formatted = formatAlignBody(source);
  assert.equal(formatted, String.raw`a  &= b \nonumber \\
b &= c`);
  assert.equal(formatAlignBody(formatted), formatted);
});

test('matrix rows and braced substack rows are not outer alignment rows', () => {
  const matrix = String.raw`A &= \begin{pmatrix}a&b\\c&d\end{pmatrix}`;
  const substack = String.raw`S &= \sum_{\substack{i>0\\j>0}}a_{ij}`;
  const source = matrix + String.raw` \\ ` + substack + String.raw` \\ &= 0`;
  assert.deepEqual(splitAlignmentRows(source).map(row => row.trim()), [matrix, substack, '&= 0']);
  const formatted = formatAlignBody(source);
  assert.ok(formatted.includes(String.raw`\begin{pmatrix}a&b\\c&d\end{pmatrix}`));
  assert.ok(formatted.includes(String.raw`\substack{i>0\\j>0}`));
  assert.equal((formatted.match(/\\nonumber\b/g) ?? []).length, 2);
});

test('left/right groups and explicit TeX groups protect their internal breaks', () => {
  const source = String.raw`x &= \left( a \\ b \right) \\ y &= \begingroup c \\ d \endgroup \\ &= e`;
  assert.equal(splitAlignmentRows(source).length, 3);
  assert.ok(formatAlignBody(source).includes(String.raw`\left( a \\ b \right)`));
  assert.ok(formatAlignBody(source).includes(String.raw`\begingroup c \\ d \endgroup`));
});

test('Enter can append an empty last row without losing the new separator', () => {
  const source = String.raw`a &= b \\`;
  assert.deepEqual(splitAlignmentRows(source), ['a &= b ', '']);
  const formatted = formatAlignBody(source);
  assert.equal(formatted, String.raw`a &= b \nonumber \\` + '\n');
  assert.equal(splitAlignmentRows(formatted).length, 2);
  assert.equal(splitAlignmentRows(formatted)[1].trim(), '');
  assert.equal(formatAlignBody(formatted), formatted);
});

test('deleting the last row restores numbering to the surviving row', () => {
  const twoRows = formatAlignBody(String.raw`a &= b \\ &= c`);
  const survivingRow = splitAlignmentRows(twoRows)[0];
  assert.equal(formatAlignBody(survivingRow), 'a &= b');
});

test('empty middle and last rows survive multiple Enter operations', () => {
  const source = String.raw`a \\\\`;
  const formatted = formatAlignBody(source);
  assert.equal(splitAlignmentRows(formatted).length, 3);
  assert.equal((formatted.match(/\\nonumber\b/g) ?? []).length, 2);
  assert.equal(formatAlignBody(formatted), formatted);
});

test('preview removes only outer numbering controls', () => {
  const source = String.raw`a &= \text{\nonumber} \nonumber \\ b &= \begin{matrix}x\notag\\y\end{matrix}\notag`;
  assert.equal(previewAlignBody(source), String.raw`a &= \text{\nonumber}  \\ b &= \begin{matrix}x\notag\\y\end{matrix}`);
});

test('comments do not introduce rows or swallow an inserted nonumber', () => {
  const source = String.raw`a &= b % this \\ is a comment, as is \nonumber
\\ c &= d % final comment`;
  assert.equal(splitAlignmentRows(source).length, 2);
  const formatted = formatAlignBody(source);
  assert.equal(formatted, String.raw`a &= b % this \\ is a comment, as is \nonumber
\nonumber \\
c &= d % final comment` + '\n');
  assert.equal(formatAlignBody(formatted), formatted);
  assert.ok(previewAlignBody('x % comment').endsWith('\n'));
});

test('escaped percent and brace characters do not alter structural scanning', () => {
  const source = String.raw`a &= 10\% + \{x\} \\ b &= 2`;
  assert.equal(splitAlignmentRows(source).length, 2);
  assert.ok(formatAlignBody(source).startsWith(String.raw`a &= 10\% + \{x\} \nonumber`));
});

test('row spacing and starred breaks survive normalization', () => {
  const source = String.raw`a &= b \\*[1ex] c &= d \\[\dimexpr 2pt+1pt] &= e`;
  const formatted = formatAlignBody(source);
  assert.ok(formatted.includes(String.raw`\nonumber \\*[1ex]`));
  assert.ok(formatted.includes(String.raw`\nonumber \\[\dimexpr 2pt+1pt]`));
  assert.equal(splitAlignmentRows(formatted).length, 3);
  assert.equal(formatAlignBody(formatted), formatted);
});

test('incomplete expressions retain their content and do not invent nested row boundaries', () => {
  for (const source of [
    String.raw`\frac{x}{y \\ z`,
    String.raw`\begin{pmatrix}a&b\\c`,
    String.raw`\left( x \\ y`,
    String.raw`\begin{ma`,
    String.raw`\nonum`,
  ]) {
    assert.deepEqual(splitAlignmentRows(source), [source]);
    assert.equal(formatAlignBody(source), source);
    assert.equal(previewAlignBody(source), source);
  }
  assert.equal(formatAlignBody(String.raw`a&=b\\&=\frac{x}{`), String.raw`a&=b \nonumber \\` + '\n' + String.raw`&=\frac{x}{`);
});

test('commands sharing a numbering-command prefix are preserved', () => {
  const source = String.raw`\nonumbered{x}+\notagged{y} \\ z`;
  assert.ok(formatAlignBody(source).includes(String.raw`\nonumbered{x}+\notagged{y}`));
});

test('column splitting preserves nested matrices, braced arguments and fenced groups', () => {
  const row = String.raw`A & \begin{pmatrix}a&b\\c&d\end{pmatrix} & \text{a&b} & \left\{x&y\right.`;
  assert.deepEqual(splitAlignmentColumns(row), [
    'A ', String.raw` \begin{pmatrix}a&b\\c&d\end{pmatrix} `,
    String.raw` \text{a&b} `, String.raw` \left\{x&y\right.`,
  ]);
  assert.equal(splitAlignmentColumns(row).join('&'), row);
});

test('column splitting preserves escaped ampersands and empty outer columns', () => {
  const row = String.raw`a\&b && c &`;
  assert.deepEqual(splitAlignmentColumns(row), [String.raw`a\&b `, '', ' c ', '']);
  assert.deepEqual(splitAlignmentColumns(''), ['']);
  assert.deepEqual(splitAlignmentColumns('&&'), ['', '', '']);
});

test('comment ampersands and incomplete nested expressions are not column boundaries', () => {
  const commented = 'a % & comment\n & b';
  assert.deepEqual(splitAlignmentColumns(commented), ['a % & comment\n ', ' b']);
  for (const expression of [String.raw`\frac{x}{y&z`, String.raw`\begin{matrix}x&y`, String.raw`\left(x&y`]) {
    const row = 'a & ' + expression;
    assert.deepEqual(splitAlignmentColumns(row), ['a ', ' ' + expression]);
    assert.equal(splitAlignmentColumns(row).join('&'), row);
  }
});

test('structural row splitting preserves modifiers and untouched rows byte for byte', () => {
  const body = String.raw`a&=b \\*[1ex]
 c&=\begin{matrix}x&y\\z&w\end{matrix} \\[2pt]
 d&=e \\`;
  const { rows, separators } = splitAlignmentStructure(body);
  assert.equal(rows.length, 4);
  assert.deepEqual(separators, [String.raw`\\*[1ex]`, String.raw`\\[2pt]`, String.raw`\\`]);
  assert.equal(rows.map((row, index) => row + (separators[index] ?? '')).join(''), body);
  // Removing the first row break does not consume any later spacing parameter.
  const merged = rows[0] + rows[1] + separators[1] + rows[2] + separators[2] + rows[3];
  assert.ok(merged.includes(String.raw`\\[2pt]`));
  assert.ok(merged.includes(String.raw`\begin{matrix}x&y\\z&w\end{matrix}`));
});
