import assert from 'node:assert/strict';
import test from 'node:test';
import { strFromU8, unzipSync } from 'fflate';
import { createLatexBundle } from './exportBundle.ts';
import { drawingFilename } from './latex.ts';
import type { DrawingAsset } from './drawing.ts';
import { getLanguage, setLanguage } from './i18n.ts';

const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6V1QAAAAASUVORK5CYII=';
const asset: DrawingAsset = {
  id: 'physics-sketch-1', dataUrl: `data:image/png;base64,${png}`,
  width: 1000, height: 600, caption: '势能图 & 注释',
  drawing: { version: 1, width: 1000, height: 600, background: 'plain', strokes: [
    { tool: 'pen', color: '#286653', width: 3, points: [{ x: 10, y: 10 }, { x: 100, y: 200 }] },
  ] },
};

test('a LaTeX bundle pairs the figure reference with its exact PNG bytes', () => {
  const zip = createLatexBundle({ type: 'doc', content: [
    { type: 'paragraph', content: [{ type: 'text', text: '观察势能曲线：' }] },
    { type: 'drawingImage', attrs: asset },
    { type: 'mathBlock', attrs: { kind: 'display', latex: 'V(x)=x^2' } },
  ] });
  const files = unzipSync(zip);
  const latex = strFromU8(files['draft.tex']);
  const filename = drawingFilename(asset.id);
  assert.ok(latex.includes(`{${filename}}`));
  assert.ok(latex.indexOf('观察势能曲线') < latex.indexOf('includegraphics'));
  assert.ok(latex.indexOf('includegraphics') < latex.indexOf('V(x)=x^2'));
  assert.ok(!latex.includes('data:image/'));
  assert.deepEqual(files[filename], Uint8Array.from(Buffer.from(png, 'base64')));
  assert.ok(strFromU8(files['README.txt']).includes('graphicx'));
});

test('a text-only bundle remains a usable fragment without phantom images', () => {
  const files = unzipSync(createLatexBundle({ type: 'doc', content: [
    { type: 'paragraph', content: [{ type: 'mathInline', attrs: { latex: 'x>0' } }] },
  ] }));
  assert.equal(strFromU8(files['draft.tex']), '$x>0$');
  assert.deepEqual(Object.keys(files).sort(), ['README.txt', 'draft.tex']);
});

test('localizing bundle instructions preserves user text and TeX', context => {
  const previous = getLanguage();
  context.after(() => setLanguage(previous, false));
  for (const [language, phrase] of [['en', 'and drawings'], ['zh', '与手绘图片'], ['de', 'und Zeichnungen']] as const) {
    setLanguage(language, false);
    const files = unzipSync(createLatexBundle({ type: 'doc', content: [
      { type: 'paragraph', content: [{ type: 'text', text: '观察 ' }, { type: 'mathInline', attrs: { latex: '\\alpha' } }] },
    ] }));
    const instructions = strFromU8(files['README.txt']);
    assert.ok(instructions.includes(phrase));
    assert.ok(instructions.includes('\\usepackage{graphicx}'));
    assert.equal(strFromU8(files['draft.tex']), '观察 $\\alpha$');
  }
});
