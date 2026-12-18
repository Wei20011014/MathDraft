import assert from 'node:assert/strict';
import test from 'node:test';
import type { JSONContent } from '@tiptap/core';
import { collectDrawingAssets, countMath, drawingFilename, normalizeMathInput, parseLatexDocument, serializeDocument, serializeMath } from './latex.ts';
import type { DrawingAsset } from './drawing.ts';
import { getLanguage, setLanguage } from './i18n.ts';

const text = (value: string): JSONContent => ({ type: 'text', text: value });
const paragraph = (...content: JSONContent[]): JSONContent => ({ type: 'paragraph', content });
const doc = (...content: JSONContent[]): JSONContent => ({ type: 'doc', content });

test('exports a Chinese mathematical argument in the agreed Overleaf formats', () => {
  const document = doc(
    paragraph(text('设函数 '), { type: 'mathInline', attrs: { latex: 'f(x)=x^2' } }, text('。由导数定义，')),
    { type: 'mathBlock', attrs: { kind: 'display', latex: String.raw`f'(x)=\lim_{h\to 0}\frac{(x+h)^2-x^2}{h}` } },
    paragraph(text('展开并化简：')),
    { type: 'mathBlock', attrs: { kind: 'align', latex: String.raw`(a+b)^2 &= (a+b)(a+b) \\
        &= a^2+2ab+b^2` } },
  );
  const exported = serializeDocument(document);
  assert.equal(exported, String.raw`设函数 $f(x)=x^2$。由导数定义，

$$
f'(x)=\lim_{h\to 0}\frac{(x+h)^2-x^2}{h}
$$

展开并化简：

\begin{align}
(a+b)^2 &= (a+b)(a+b) \nonumber \\
&= a^2+2ab+b^2
\end{align}`);
  assert.equal(countMath(parseLatexDocument(exported)), 3);
  assert.equal(serializeDocument(parseLatexDocument(exported)), exported);
});

test('imports text surrounding inline math into the same paragraph', () => {
  const imported = parseLatexDocument('如果 $x>0$，则 $x^2>0$。');
  assert.deepEqual(imported, doc(paragraph(
    text('如果 '), { type: 'mathInline', attrs: { latex: 'x>0' } },
    text('，则 '), { type: 'mathInline', attrs: { latex: 'x^2>0' } }, text('。'),
  )));
});

test('adjacent momenta remain separate editable inline formulas across export and import', () => {
  const source = '动量 $p_1$$p_2$。';
  const imported = parseLatexDocument(source);
  assert.deepEqual(imported, doc(paragraph(
    text('动量 '), { type: 'mathInline', attrs: { latex: 'p_1' } },
    { type: 'mathInline', attrs: { latex: 'p_2' } }, text('。'),
  )));
  assert.equal(serializeDocument(imported), source);
});

test('double dollars open a display even when it touches inline formulas on both sides', () => {
  const display = { type: 'mathBlock', attrs: { latex: 'p^2=m^2', kind: 'display' } };
  assert.deepEqual(parseLatexDocument('$$p^2=m^2$$'), doc(display));
  assert.deepEqual(parseLatexDocument('$p_1$$$p^2=m^2$$$p_2$'), doc(
    paragraph({ type: 'mathInline', attrs: { latex: 'p_1' } }),
    display,
    paragraph({ type: 'mathInline', attrs: { latex: 'p_2' } }),
  ));
});

test('an unfinished adjacent formula stays literal and does not absorb its completed neighbor', () => {
  for (const tail of ['$p_2', '$$p_2']) {
    assert.deepEqual(parseLatexDocument('$p_1$' + tail), doc(paragraph(
      { type: 'mathInline', attrs: { latex: 'p_1' } }, text(tail),
    )));
  }
});

test('normalizes pasted wrappers and never wraps align in dollars', () => {
  assert.deepEqual(normalizeMathInput(String.raw`\(x+1\)`, 'display'), { latex: 'x+1', kind: 'inline' });
  assert.deepEqual(normalizeMathInput(String.raw`\[x+1\]`, 'inline'), { latex: 'x+1', kind: 'display' });
  assert.equal(serializeMath('$$x+1$$', 'display'), '$$\nx+1\n$$');
  assert.equal(serializeMath(String.raw`\begin{align*}x &= y \\ y &= z\end{align*}`, 'align'), String.raw`\begin{align}
x &= y \nonumber \\
y &= z
\end{align}`);
  assert.deepEqual(normalizeMathInput(String.raw`$$\begin{aligned}x&=1\\y&=2\end{aligned}$$`, 'display'), {
    latex: String.raw`x&=1\\y&=2`, kind: 'align',
  });
});

test('accepts alternate input delimiters but exports the agreed dollar/align convention', () => {
  const source = String.raw`假设 \(a>0\)。

\[a^2>0\]

\begin{align*}
a+a &= 2a \\
2a &> 0
\end{align*}`;
  const exported = serializeDocument(parseLatexDocument(source));
  assert.ok(exported.includes('$a>0$'));
  assert.ok(exported.includes('$$\na^2>0\n$$'));
  assert.ok(exported.includes('\\begin{align}\n'));
  assert.ok(!exported.includes('align*'));
  assert.equal(countMath(parseLatexDocument(source)), 3);
});

test('escapes special characters in prose without touching mathematical syntax', () => {
  const prose = String.raw`成本 $5 & 10% #1_2 {a} ~ ^ \ 路径`;
  const document = doc(paragraph(text(prose), { type: 'mathInline', attrs: { latex: String.raw`\myMacro{x_1}+\frac{a}{b}` } }));
  const exported = serializeDocument(document);
  assert.equal(exported, String.raw`成本 \$5 \& 10\% \#1\_2 \{a\} \textasciitilde{} \textasciicircum{} \textbackslash{} 路径$\myMacro{x_1}+\frac{a}{b}$`);
  assert.deepEqual(parseLatexDocument(exported), document);
});

test('an escaped dollar is text and an escaped dollar within math is not its closing delimiter', () => {
  const source = String.raw`价格 \$5。$\text{cost}=\$5$ 后文。`;
  const document = parseLatexDocument(source);
  assert.equal(countMath(document), 1);
  assert.equal(document.content?.[0].content?.[1].attrs?.latex, String.raw`\text{cost}=\$5`);
  assert.equal(serializeDocument(document), source);
});

test('unfinished formulas remain available as literal editable text', () => {
  for (const source of [String.raw`草稿 $\frac{a}`, String.raw`$$x+1`, String.raw`\begin{align}x&=1`, String.raw`\[x+1`]) {
    const document = parseLatexDocument(source);
    assert.equal(countMath(document), 0);
    assert.equal(document.content?.[0].content?.map(node => node.text ?? '').join(''), source);
  }
});

test('unknown mathematical commands are preserved without interpretation', () => {
  const source = String.raw`$\myResearchOperator{\customSymbol}+\unknown[a]{b}$`;
  assert.equal(serializeDocument(parseLatexDocument(source)), source);
});

test('exports emphasis, headings, lists and line breaks as valid text structures', () => {
  const document = doc(
    { type: 'heading', attrs: { level: 2 }, content: [text('推导 & 结论')] },
    paragraph({ type: 'text', text: '关键步骤', marks: [{ type: 'bold' }] }, { type: 'hardBreak' }, { type: 'text', text: '备注', marks: [{ type: 'italic' }] }),
    { type: 'bulletList', content: [{ type: 'listItem', content: [paragraph(text('第一条'))] }] },
    { type: 'orderedList', content: [{ type: 'listItem', content: [paragraph(text('第二条'))] }] },
  );
  assert.equal(serializeDocument(document), String.raw`\section{推导 \& 结论}

\textbf{关键步骤}\\
\textit{备注}

\begin{itemize}
\item 第一条
\end{itemize}

\begin{enumerate}
\item 第二条
\end{enumerate}`);
});

test('article headings retain escaped punctuation, styled text, inline math and no preview counters', () => {
  const fragment = String.raw`\section{自由场 \& \textit{旋量} $\psi_{\alpha}(x)$}
正文
  \subsection{守恒流 \{流密度\} 与 $\frac{a}{b}$}
\begin{align}
j^0 &= \rho \nonumber \\
\partial_\mu j^\mu &= 0
\end{align}`;
  const parsed = parseLatexDocument(fragment);
  assert.deepEqual(parsed.content?.map(node => [node.type, node.attrs?.level]), [
    ['heading', 2], ['paragraph', undefined], ['heading', 3], ['mathBlock', undefined],
  ]);
  assert.deepEqual(parsed.content?.[0].content, [
    text('自由场 & '), { type: 'text', text: '旋量', marks: [{ type: 'italic' }] },
    text(' '), { type: 'mathInline', attrs: { latex: String.raw`\psi_{\alpha}(x)` } },
  ]);
  assert.equal(parsed.content?.[2].content?.[0].text, '守恒流 {流密度} 与 ');
  const exported = serializeDocument(parsed);
  assert.equal(exported, fragment.replace('\n正文\n  ', '\n\n正文\n\n').replace('\n\\begin', '\n\n\\begin'));
  assert.deepEqual(parseLatexDocument(exported), parsed);
});

test('book chapters and sections map to the two editable levels, retaining deeper commands as text', () => {
  const parsed = parseLatexDocument(String.raw`\chapter{量子化}
\section{单粒子态}
\subsection{归一化}
\chapter{散射}`);
  assert.deepEqual(parsed.content?.map(node => node.attrs?.level), [2, 3, undefined, 2]);
  assert.deepEqual(parsed.content?.[2], paragraph(text(String.raw`\subsection{归一化}`)));
  assert.ok(serializeDocument(parsed).startsWith('\\section{量子化}\n\n\\subsection{单粒子态}'));
});

test('commands in math and ordinary text cannot create a chapter or change the heading hierarchy', () => {
  const parsed = parseLatexDocument(String.raw`正文示例 \chapter{请勿分章}
\textbf{01　这是一行粗体}
\begin{align}
\chapter{数学环境中的命令}
\end{align}
\begin{equation}
\chapter{未支持的环境}
\end{equation}
\textit{
\chapter{分组内}
}
\section{唯一的章}
\section{后面还有文字} 后续
\section*{不编号}
\section{未闭合`);
  const headings = parsed.content?.filter(node => node.type === 'heading');
  assert.deepEqual(headings, [{ type: 'heading', attrs: { level: 2 }, content: [text('唯一的章')] }]);
  assert.equal(parsed.content?.find(node => node.type === 'mathBlock')?.attrs?.latex, '\\chapter{数学环境中的命令}');
});

test('counts formulas nested in list items and returns a usable empty document', () => {
  assert.equal(countMath(doc({ type: 'bulletList', content: [{ type: 'listItem', content: [paragraph({ type: 'mathInline', attrs: { latex: 'x' } })] }] })), 1);
  assert.deepEqual(parseLatexDocument(''), { type: 'doc', content: [{ type: 'paragraph' }] });
  assert.equal(serializeDocument(parseLatexDocument('')), '');
});

const sketch: DrawingAsset = {
  id: 'physics-sketch-1',
  dataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',
  width: 1000, height: 600, caption: '势阱 & 能级_1',
  drawing: { version: 1, width: 1000, height: 600, background: 'plain', strokes: [] },
};

test('exports a drawing between prose and math as an image reference with an escaped caption', () => {
  const document = doc(paragraph(text('观察下图：')), { type: 'drawingImage', attrs: sketch },
    paragraph(text('对应能量为 '), { type: 'mathInline', attrs: { latex: 'E_n' } }, text('。')));
  const exported = serializeDocument(document);
  assert.equal(exported, String.raw`观察下图：

\begin{figure}[htbp]
\centering
\includegraphics[width=0.85\linewidth]{images/sketch-physics-sketch-1.png}
\caption{势阱 \& 能级\_1}
\end{figure}

对应能量为 $E_n$。`);
  assert.ok(!exported.includes('base64'));
  assert.equal(countMath(document), 1);
  assert.deepEqual(collectDrawingAssets(document), [sketch]);
});

test('image paths cannot escape the image directory or inject LaTeX commands', () => {
  assert.equal(drawingFilename('01a2-test_ID'), 'images/sketch-01a2-test_ID.png');
  for (const id of ['../secret', 'a/b', '\\input{secret}', '', '.hidden', 'a b', 'x'.repeat(81)]) {
    assert.throws(() => drawingFilename(id), /Invalid drawing ID/);
  }
});

test('repeated drawing references share one asset, while conflicting image IDs fail explicitly', context => {
  const previous = getLanguage();
  context.after(() => setLanguage(previous, false));
  setLanguage('zh', false);
  const repeated = doc({ type: 'drawingImage', attrs: sketch }, { type: 'drawingImage', attrs: { ...sketch, caption: '再引用' } });
  assert.equal(collectDrawingAssets(repeated).length, 1);
  assert.throws(() => collectDrawingAssets(doc({ type: 'drawingImage', attrs: sketch },
    { type: 'drawingImage', attrs: { ...sketch, dataUrl: `${sketch.dataUrl}other` } })), /图片 ID/);
});
