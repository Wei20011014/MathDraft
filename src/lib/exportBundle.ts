import { t } from './i18n.ts';
import type { JSONContent } from '@tiptap/core';
import { strToU8, zipSync } from 'fflate';
import { collectDrawingAssets, drawingFilename, serializeDocument } from './latex.ts';

/** A portable Overleaf fragment and every PNG it references. No browser APIs. */
export function createLatexBundle(document: JSONContent): Uint8Array {
  const files: Record<string, Uint8Array> = { 'draft.tex': strToU8(serializeDocument(document)) };
  for (const asset of collectDrawingAssets(document)) {
    const base64 = asset.dataUrl.slice('data:image/png;base64,'.length);
    const binary = atob(base64);
    files[drawingFilename(asset.id)] = Uint8Array.from(binary, char => char.charCodeAt(0));
  }
  files['README.txt'] = strToU8(t(
    '墨算 MathDraft — LaTeX 与手绘图片\n\n' +
    'draft.tex 是可粘贴进论文的内容片段，不包含导言区。\n' +
    '将 images 文件夹一并上传到 Overleaf，保留文件名和目录结构。\n' +
    '建议在项目导言区加载 \\usepackage{amsmath,amssymb}。图片需要 \\usepackage{graphicx}。中文说明需要项目已配置中文支持。\n' +
    '原始笔迹、图形、文字和公式保存在 MathDraft 草稿备份（JSON）中，可以在软件里再次编辑。\n',
    'MathDraft — LaTeX and drawings\n\n' +
    'draft.tex contains a fragment you can paste into your paper. It has no preamble.\n' +
    'Upload the images folder to Overleaf as well. Keep the filenames and folder structure unchanged.\n' +
    'We recommend \\usepackage{amsmath,amssymb} in your preamble. Images require \\usepackage{graphicx}. Enable Chinese support in the project for any Chinese text.\n' +
    'The MathDraft backup (JSON) preserves the original strokes, shapes, text and equations for further editing in the app.\n',
    'MathDraft — LaTeX und Zeichnungen\n\n' +
    'draft.tex enthält einen Ausschnitt ohne Präambel, den Sie in Ihre Arbeit einfügen können.\n' +
    'Laden Sie auch den Ordner images in Overleaf hoch. Behalten Sie Dateinamen und Ordnerstruktur bei.\n' +
    'Wir empfehlen \\usepackage{amsmath,amssymb} in der Präambel. Bilder erfordern \\usepackage{graphicx}. Aktivieren Sie im Projekt bei Bedarf die Unterstützung für chinesischen Text.\n' +
    'Die MathDraft-Sicherung (JSON) enthält die ursprünglichen Stiftstriche, Formen, Texte und Formeln zur weiteren Bearbeitung in der App.\n',
  ));
  // PNGs are already compressed; storing them avoids a long blocking deflate.
  return zipSync(files, { level: 0 });
}

export function downloadLatexBundle(filename: string, document: JSONContent): void {
  const bytes = createLatexBundle(document);
  const buffer = new Uint8Array(bytes).buffer;
  const url = URL.createObjectURL(new Blob([buffer], { type: 'application/zip' }));
  const link = window.document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
