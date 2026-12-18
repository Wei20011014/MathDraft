import { t } from './i18n.ts';
import type { JSONContent } from '@tiptap/core';
import type { DrawingAsset } from './drawing.ts';
import { formatAlignBody } from './alignment.ts';

export type MathKind = 'inline' | 'display' | 'align';

/** Math nodes store only their body. The enclosing environment belongs to export. */
export function normalizeMathInput(
  source: string,
  fallbackKind: MathKind = 'display',
): { latex: string; kind: MathKind } {
  let latex = source.trim();
  let kind = fallbackKind;

  // Accept common pasted wrappers, including $$ + aligned, without doubling them.
  for (let pass = 0; pass < 6; pass += 1) {
    const environment = latex.match(/^\\begin\{(align\*?|aligned)\}([\s\S]*)\\end\{\1\}$/);
    if (environment) {
      kind = 'align';
      latex = environment[2].trim();
      continue;
    }
    if (latex.startsWith('$$') && latex.endsWith('$$') && latex.length >= 4 && !isEscaped(latex, latex.length - 2)) {
      kind = 'display';
      latex = latex.slice(2, -2).trim();
      continue;
    }
    if (latex.startsWith('\\[') && latex.endsWith('\\]') && !isEscaped(latex, latex.length - 2)) {
      kind = 'display';
      latex = latex.slice(2, -2).trim();
      continue;
    }
    if (latex.startsWith('\\(') && latex.endsWith('\\)') && !isEscaped(latex, latex.length - 2)) {
      kind = 'inline';
      latex = latex.slice(2, -2).trim();
      continue;
    }
    if (latex.startsWith('$') && !latex.startsWith('$$') && latex.endsWith('$') && latex.length >= 2 && !isEscaped(latex, latex.length - 1)) {
      kind = 'inline';
      latex = latex.slice(1, -1).trim();
      continue;
    }
    break;
  }
  return { latex, kind };
}

export function serializeMath(source: string, requestedKind: MathKind): string {
  const { latex, kind } = normalizeMathInput(source, requestedKind);
  if (kind === 'inline') return `$${latex}$`;
  if (kind === 'align') return `\\begin{align}\n${formatAlignBody(latex)}\n\\end{align}`;
  return `$$\n${latex}\n$$`;
}

const textEscapes: Record<string, string> = {
  '\\': '\\textbackslash{}',
  '$': '\\$',
  '%': '\\%',
  '&': '\\&',
  '#': '\\#',
  '_': '\\_',
  '{': '\\{',
  '}': '\\}',
  '~': '\\textasciitilde{}',
  '^': '\\textasciicircum{}',
};

function escapeText(text: string): string {
  return text.replace(/[\\$%&#_{}~^]/g, character => textEscapes[character]);
}

function serializeNode(node: JSONContent): string {
  const children = node.content ?? [];
  switch (node.type) {
    case 'text': {
      let text = escapeText(node.text ?? '');
      for (const mark of node.marks ?? []) {
        if (mark.type === 'bold') text = `\\textbf{${text}}`;
        if (mark.type === 'italic') text = `\\textit{${text}}`;
      }
      return text;
    }
    case 'mathInline':
      return serializeMath(String(node.attrs?.latex ?? ''), 'inline');
    case 'mathBlock':
      return serializeMath(String(node.attrs?.latex ?? ''), node.attrs?.kind === 'align' ? 'align' : 'display');
    case 'drawingImage': {
      const caption = String(node.attrs?.caption ?? '').trim();
      return `\\begin{figure}[htbp]\n\\centering\n\\includegraphics[width=0.85\\linewidth]{${drawingFilename(String(node.attrs?.id ?? ''))}}${caption ? `\n\\caption{${escapeText(caption)}}` : ''}\n\\end{figure}`;
    }
    case 'hardBreak':
      return '\\\\\n';
    case 'paragraph':
      return children.map(serializeNode).join('');
    case 'heading': {
      // The document title is outside the editor. Its two heading levels
      // export to the commands supported by both article and ctexart.
      const command = node.attrs?.level === 3 ? 'subsection' : 'section';
      return `\\${command}{${children.map(serializeNode).join('')}}`;
    }
    case 'bulletList':
    case 'orderedList': {
      const environment = node.type === 'bulletList' ? 'itemize' : 'enumerate';
      return `\\begin{${environment}}\n${children.map(serializeNode).join('\n')}\n\\end{${environment}}`;
    }
    case 'listItem':
      return `\\item ${children.map(serializeNode).join('\n\n')}`;
    case 'blockquote':
      return `\\begin{quote}\n${children.map(serializeNode).join('\n\n')}\n\\end{quote}`;
    case 'horizontalRule':
      return '\\par\\noindent\\rule{\\linewidth}{0.4pt}';
    default:
      return children.map(serializeNode).join('\n\n');
  }
}

/** Export a fragment, deliberately without a document preamble or title. */
export function serializeDocument(document: JSONContent): string {
  return serializeNode(document);
}

/** All generated paths stay within the images directory of the export bundle. */
export function drawingFilename(id: string): string {
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(id)) throw new Error(t('图片 ID 无效', 'Invalid drawing ID', 'Ungültige Bild-ID'));
  return `images/sketch-${id}.png`;
}

/** Collect in document order. Repeated references share one exported PNG file. */
export function collectDrawingAssets(document: JSONContent): DrawingAsset[] {
  const assets = new Map<string, DrawingAsset>();
  const visit = (node: JSONContent) => {
    if (node.type === 'drawingImage') {
      const asset = node.attrs as DrawingAsset;
      drawingFilename(asset.id);
      const previous = assets.get(asset.id);
      if (previous && previous.dataUrl !== asset.dataUrl) throw new Error(t('同一图片 ID 对应不同图像，请重新编辑其中一张图后再导出。', 'Different images share the same image ID. Edit one of them before exporting again.', 'Verschiedene Bilder haben dieselbe Bild-ID. Bearbeiten Sie eines davon und exportieren Sie erneut.'));
      assets.set(asset.id, asset);
    }
    node.content?.forEach(visit);
  };
  visit(document);
  return [...assets.values()];
}

function isEscaped(source: string, at: number): boolean {
  let backslashes = 0;
  for (let index = at - 1; index >= 0 && source[index] === '\\'; index -= 1) backslashes += 1;
  return backslashes % 2 === 1;
}

interface MathDelimiter {
  open: string;
  close: string;
  kind: MathKind;
}

const delimiters: MathDelimiter[] = [
  { open: '\\begin{align*}', close: '\\end{align*}', kind: 'align' },
  { open: '\\begin{align}', close: '\\end{align}', kind: 'align' },
  { open: '\\begin{aligned}', close: '\\end{aligned}', kind: 'align' },
  { open: '$$', close: '$$', kind: 'display' },
  { open: '\\[', close: '\\]', kind: 'display' },
  { open: '\\(', close: '\\)', kind: 'inline' },
  { open: '$', close: '$', kind: 'inline' },
];

function findClosing(source: string, start: number, delimiter: MathDelimiter): number {
  for (let at = source.indexOf(delimiter.close, start); at !== -1; at = source.indexOf(delimiter.close, at + 1)) {
    if (isEscaped(source, at)) continue;
    // Inside inline math, the first unescaped dollar closes it. Any following
    // dollars open the next formula and are handled by the outer parser.
    if (delimiter.kind === 'inline' && /\n\s*\n/.test(source.slice(start, at))) return -1;
    return at;
  }
  return -1;
}

function appendText(nodes: JSONContent[], text: string, marks: JSONContent['marks'] = []): void {
  if (!text) return;
  const last = nodes[nodes.length - 1];
  if (last?.type === 'text' && JSON.stringify(last.marks ?? []) === JSON.stringify(marks)) {
    last.text = (last.text ?? '') + text;
  } else {
    nodes.push({ type: 'text', text, ...(marks.length ? { marks } : {}) });
  }
}

/** Decode the text commands emitted by this module; unknown commands stay text. */
function appendPlainInline(nodes: JSONContent[], source: string, marks: JSONContent['marks'] = []): void {
  const reverseEscapes: Array<[string, string]> = [
    ['\\textbackslash{}', '\\'], ['\\textasciitilde{}', '~'], ['\\textasciicircum{}', '^'],
    ...['$', '%', '&', '#', '_', '{', '}'].map(character => [`\\${character}`, character] as [string, string]),
  ];
  let at = 0;
  while (at < source.length) {
    const escape = reverseEscapes.find(([encoded]) => source.startsWith(encoded, at));
    if (escape) {
      appendText(nodes, escape[1], marks);
      at += escape[0].length;
      continue;
    }
    const markOpen = source.startsWith('\\textbf{', at) ? '\\textbf{' : source.startsWith('\\textit{', at) ? '\\textit{' : null;
    if (markOpen) {
      const bodyStart = at + markOpen.length;
      let depth = 1;
      let end = bodyStart;
      for (; end < source.length; end += 1) {
        if (isEscaped(source, end)) continue;
        if (source[end] === '{') depth += 1;
        if (source[end] === '}') depth -= 1;
        if (depth === 0) break;
      }
      if (depth === 0) {
        appendPlainInline(nodes, source.slice(bodyStart, end), [...marks, { type: markOpen === '\\textbf{' ? 'bold' : 'italic' }]);
        at = end + 1;
        continue;
      }
    }
    if (source.startsWith('\\\\', at)) {
      nodes.push({ type: 'hardBreak' });
      at += source[at + 2] === '\n' ? 3 : 2;
      continue;
    }
    if (source[at] === '\n') {
      nodes.push({ type: 'hardBreak' });
      at += 1;
      continue;
    }
    appendText(nodes, source[at], marks);
    at += 1;
  }
}

/** Only promote a complete command on its own line. Escaped braces are text. */
function headingLine(line: string) {
  const open = /^[ \t]*\\(chapter|section|subsection)[ \t]*\{/.exec(line);
  if (!open) return null;
  let depth = 1;
  for (let at = open[0].length; at < line.length; at++) {
    if (line[at] === '\\') { at++; continue; }
    if (line[at] === '{') depth++;
    if (line[at] !== '}' || --depth !== 0) continue;
    if (line.slice(at + 1).trim()) return null;
    const title = parseBlocks(line.slice(open[0].length, at), false);
    if (title.length > 1 || (title.length && title[0].type !== 'paragraph')) return null;
    return { command: open[1], content: title[0]?.content ?? [] };
  }
  return null;
}

function parseBlocks(input: string, allowHeadings: boolean): JSONContent[] {
  const blocks: JSONContent[] = [];
  const headings: { index: number; command: string; line: string }[] = [];
  let braceDepth = 0;
  let environmentDepth = 0;
  let comment = false;
  let inline: JSONContent[] = [];
  let plain = '';

  const flushParagraph = () => {
    while (inline[0]?.type === 'hardBreak') inline.shift();
    while (inline[inline.length - 1]?.type === 'hardBreak') inline.pop();
    if (inline.length) blocks.push({ type: 'paragraph', content: inline });
    inline = [];
  };

  const flushPlain = () => {
    const pieces = plain.split(/(\n[\t ]*\n+)/);
    for (const piece of pieces) {
      if (/^\n[\t ]*\n+$/.test(piece)) flushParagraph();
      else appendPlainInline(inline, piece);
    }
    plain = '';
  };

  for (let at = 0; at < input.length;) {
    if (allowHeadings && !braceDepth && !environmentDepth && (!at || input[at - 1] === '\n')) {
      const newline = input.indexOf('\n', at);
      const end = newline < 0 ? input.length : newline;
      const line = input.slice(at, end);
      const title = headingLine(line);
      if (title) {
        flushPlain();
        flushParagraph();
        headings.push({ index: blocks.length, command: title.command, line });
        blocks.push({ type: 'heading', content: title.content });
        at = end;
        continue;
      }
    }
    const escaped = isEscaped(input, at);
    const delimiter = !escaped && delimiters.find(candidate => input.startsWith(candidate.open, at));
    if (!delimiter) {
      // Commands inside another command's argument or an unsupported
      // environment (e.g. equation) must not change the document structure.
      if (allowHeadings && !escaped) {
        if (input[at] === '\n') comment = false;
        if (input[at] === '%') comment = true;
        if (!comment) {
          if (input[at] === '{') braceDepth++;
          if (input[at] === '}') braceDepth = Math.max(0, braceDepth - 1);
          if (input.startsWith('\\begin{', at)) environmentDepth++;
          if (input.startsWith('\\end{', at)) environmentDepth = Math.max(0, environmentDepth - 1);
        }
      }
      plain += input[at];
      at += 1;
      continue;
    }
    const bodyStart = at + delimiter.open.length;
    const end = findClosing(input, bodyStart, delimiter);
    if (end === -1) {
      // An unfinished formula remains editable as its exact literal text.
      plain += input.slice(at);
      break;
    }
    flushPlain();
    const normalized = normalizeMathInput(input.slice(at, end + delimiter.close.length), delimiter.kind);
    if (normalized.kind === 'inline') {
      inline.push({ type: 'mathInline', attrs: { latex: normalized.latex } });
    } else {
      flushParagraph();
      blocks.push({ type: 'mathBlock', attrs: { latex: normalized.latex, kind: normalized.kind } });
    }
    at = end + delimiter.close.length;
  }
  flushPlain();
  flushParagraph();
  // Only an actual heading outside mathematics selects book-style input.
  const book = headings.some(({ command }) => command === 'chapter');
  for (const { index, command, line } of headings) {
    if (book && command === 'subsection') {
      // The editor has two levels. Preserve unsupported book subheadings as
      // literal commands, like other unrecognised text commands.
      blocks[index] = parseBlocks(line, false)[0];
    } else {
      blocks[index].attrs = { level: command === (book ? 'chapter' : 'section') ? 2 : 3 };
    }
  }
  return blocks;
}

/**
 * Import a text/math fragment, not a complete TeX program. Unknown mathematical
 * commands and incomplete delimiter sequences are retained, never evaluated.
 */
export function parseLatexDocument(source: string): JSONContent {
  const blocks = parseBlocks(source.replace(/\r\n?/g, '\n'), true);
  return { type: 'doc', content: blocks.length ? blocks : [{ type: 'paragraph' }] };
}

export function countMath(document: JSONContent): number {
  const current = document.type === 'mathInline' || document.type === 'mathBlock' ? 1 : 0;
  return current + (document.content ?? []).reduce((total, child) => total + countMath(child), 0);
}
