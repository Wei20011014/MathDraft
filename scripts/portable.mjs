import { readFile, writeFile, mkdir, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { zipSync } from 'fflate';
import { writeNotices } from './notices.mjs';
import { parseLatexDocument } from '../src/lib/latex.ts';
import { validateWorkspace } from '../src/lib/storage.ts';
import { DOCK_GROUPS, SYMBOL_TEMPLATES, templateTex } from '../src/lib/dockCatalog.ts';

let html = await readFile('dist/index.html', 'utf8');
for (const match of [...html.matchAll(/<script\b[^>]*src="([^"]+)"[^>]*><\/script>/g)]) {
  const js = await readFile(resolve('dist', match[1]), 'utf8');
  html = html.replace(match[0], () => `<script type="module">${js.replace(/<\/script/gi, '<\\/script')}</script>`);
}
for (const match of [...html.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g)]) {
  const css = await readFile(resolve('dist', match[1]), 'utf8');
  html = html.replace(match[0], () => `<style>${css.replace(/<\/style/gi, '<\\/style')}</style>`);
}
const favicon = await readFile('public/favicon.svg', 'utf8');
html = html.replace(/href="[^\"]*favicon\.svg"/, `href="data:image/svg+xml;base64,${Buffer.from(favicon).toString('base64')}"`);
await mkdir('release', { recursive: true });
await writeNotices();
await writeFile('release/MathDraft.html', html);
const entries = DOCK_GROUPS.flatMap(group => group.items);
const guide = [
  '# 墨算 · 快捷符号与 TeX 命令', '',
  `底部面板有 ${DOCK_GROUPS.length} 组、${entries.length} 个入口。相同的写法可以在不同组出现，整个符号库共 ${SYMBOL_TEMPLATES.length} 个内置模板。`, '',
  '左键插入，悬停放大。右键第一行可设置快捷键，第二行可复制这里列出的 TeX。带参数的结构会留出空位供你填写。混合指标之间的空组用于分隔指标，保留即可。', '',
  '标有「需扩展」的围道积分在 Overleaf 中需要相应的命令定义。带圈数字等 Unicode 字符需要编译器和字体支持。', '',
];
for (const group of DOCK_GROUPS) {
  guide.push(`## ${group.title}（${group.items.length}）`, '');
  if (group.id === 'matrix') guide.push('带省略号的矩阵和向量图标可选择行列数。点格子或输入尺寸，按 Tab 逐格填写。以下自定义尺寸的命令仅为示例。超过 10 列会自动使用 `array`。', '');
  for (const entry of group.items) guide.push('- ' + entry.name + (entry.matrix ? '（示例）' : '') + '　`' + templateTex(entry.latex) + '`');
  guide.push('');
}
await writeFile('release/MathDraft-快捷符号.md', guide.join('\n'));
const samplePath = 'examples/qft-derivations.tex';
const [source, metadata] = await Promise.all([readFile(samplePath, 'utf8'), stat(samplePath)]);
const draft = {
  id: 'qft-derivations',
  title: 'Quantum Field Theory Notes',
  category: 'Quantum Field Theory',
  updatedAt: Math.trunc(metadata.mtimeMs),
  equationNumbering: 'chapter',
  content: parseLatexDocument(source),
};
const sample = { version: 1, activeId: draft.id, drafts: [draft] };
if (!validateWorkspace(sample)) throw new Error('Invalid QFT sample backup');
await writeFile('release/MathDraft-QFT.json', JSON.stringify(sample, null, 2));
await writeFile('release/QFT-Overleaf.zip', zipSync({
  'main.tex': await readFile('examples/main.tex'),
  'qft-derivations.tex': Buffer.from(source),
}));
console.log(`Portable prototype: release/MathDraft.html (${Math.round(Buffer.byteLength(html) / 1024)} KB)`);
