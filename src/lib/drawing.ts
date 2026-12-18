import { t } from './i18n.ts'
import type { JSONContent } from '@tiptap/core';

const shapeTools = ['ellipse', 'rect', 'triangle', 'diamond'] as const;
const drawingTools = ['pen', 'eraser', 'line', 'arrow', 'wave', 'zigzag', 'dashed', 'axes', 'text', 'math', ...shapeTools] as const;
export type DrawingTool = typeof drawingTools[number];
export type DrawingBackground = 'plain' | 'grid' | 'dots';
export type DrawingPoint = { x: number; y: number };
export type DrawingStroke = {
  tool: DrawingTool;
  color: string;
  width: number;
  points: DrawingPoint[];
  fill?: string;
  text?: string;
  /** Editable label document. Older text and math labels only have text. */
  content?: JSONContent;
  fontSize?: number;
  /** Typeset width and height in em, independent of the current font size. */
  mathSize?: { width: number; height: number };
};
export type DrawingMathImage = (stroke: DrawingStroke) => HTMLCanvasElement | undefined;
export type DrawingData = {
  version: 1;
  width: 1000;
  height: 600;
  background: DrawingBackground;
  strokes: DrawingStroke[];
};
export type DrawingAsset = {
  id: string;
  dataUrl: string;
  width: number;
  height: number;
  drawing: DrawingData;
  caption: string;
};

export const MAX_DRAWING_STROKES = 1000;
export const MAX_DRAWING_POINTS = 25000;
export const MAX_DRAWING_LATEX = 2000;
export const MAX_DRAWING_CONTENT = 6000;
export const MAX_DRAWING_IMAGE_LENGTH = 2_000_000;
export const DRAWING_CACHE_KEY = 'mathdraft.drawing.draft.v1';

export function blankDrawing(): DrawingData {
  return { version: 1, width: 1000, height: 600, background: 'grid', strokes: [] };
}

function validColor(value: unknown): value is string {
  return typeof value === 'string' && /^#[\da-f]{6}$/i.test(value);
}

export function isDrawingLabel(tool: string): tool is 'text' | 'math' {
  return tool === 'text' || tool === 'math';
}

export function isMeasuredLabel(stroke: DrawingStroke): boolean {
  return stroke.tool === 'math' || (stroke.tool === 'text' && stroke.content !== undefined);
}

const invalidControls = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/;

/** Multi-line pasted LaTeX may contain tabs and line breaks. */
export function isDrawingLatex(value: unknown): value is string {
  return typeof value === 'string' && value.length <= MAX_DRAWING_LATEX && !!value.trim()
    && !invalidControls.test(value);
}

function onlyKeys(value: unknown, keys: string[]): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).every(key => keys.includes(key));
}

/** Match the label editor's fixed-depth schema. In particular an imported
 * label must never be able to embed another drawing or an arbitrary mark. */
export function isDrawingContent(value: unknown): value is JSONContent {
  if (!onlyKeys(value, ['type', 'content']) || value.type !== 'doc' || !Array.isArray(value.content)) return false;
  let remaining = 1024;
  let characters = 0;
  let visible = false;
  function formula(attrs: unknown, block: boolean) {
    if (!onlyKeys(attrs, block ? ['latex', 'kind'] : ['latex']) || !isDrawingLatex(attrs.latex)) return false;
    if (block && attrs.kind !== 'align' && attrs.kind !== 'display') return false;
    characters += attrs.latex.length;
    visible = true;
    return characters <= MAX_DRAWING_CONTENT;
  }
  for (const block of value.content) {
    if (--remaining < 0 || !block) return false;
    if (block.type === 'mathBlock') {
      if (!onlyKeys(block, ['type', 'attrs']) || !formula(block.attrs, true)) return false;
      continue;
    }
    if (block.type !== 'paragraph' || !onlyKeys(block, ['type', 'content'])) return false;
    if (block.content === undefined) continue;
    if (!Array.isArray(block.content)) return false;
    for (const node of block.content) {
      if (--remaining < 0 || !node) return false;
      if (node.marks !== undefined) {
        if (!Array.isArray(node.marks) || node.marks.length > 3) return false;
        const seen = new Set<string>();
        for (const mark of node.marks) {
          if (!onlyKeys(mark, ['type']) || typeof mark.type !== 'string'
            || !['bold', 'italic', 'strike'].includes(mark.type) || seen.has(mark.type)) return false;
          seen.add(mark.type);
        }
      }
      if (node.type === 'mathInline') {
        if (!onlyKeys(node, ['type', 'marks', 'attrs']) || !formula(node.attrs, false)) return false;
      } else if (node.type === 'hardBreak') {
        if (!onlyKeys(node, ['type', 'marks'])) return false;
      } else if (node.type === 'text') {
        if (!onlyKeys(node, ['type', 'marks', 'text']) || typeof node.text !== 'string' || !node.text) return false;
        characters += node.text.length;
        if (characters > MAX_DRAWING_CONTENT || invalidControls.test(node.text)) return false;
        if (node.text.trim()) visible = true;
      } else return false;
    }
  }
  return visible;
}

export function isDrawingData(value: unknown): value is DrawingData {
  if (!value || typeof value !== 'object') return false;
  const drawing = value as DrawingData;
  if (drawing.version !== 1 || drawing.width !== 1000 || drawing.height !== 600
    || !['plain', 'grid', 'dots'].includes(drawing.background)
    || !Array.isArray(drawing.strokes) || drawing.strokes.length > MAX_DRAWING_STROKES) return false;
  let pointCount = 0;
  for (const stroke of drawing.strokes) {
    if (!stroke || !drawingTools.includes(stroke.tool) || !validColor(stroke.color)
      || !Number.isFinite(stroke.width) || stroke.width < 1 || stroke.width > 60
      || !Array.isArray(stroke.points) || stroke.points.length < 1) return false;
    if (stroke.fill !== undefined && (!validColor(stroke.fill) || !shapeTools.some(tool => tool === stroke.tool))) return false;
    pointCount += stroke.points.length;
    if (pointCount > MAX_DRAWING_POINTS) return false;
    for (const point of stroke.points) {
      if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)
        || point.x < 0 || point.x > drawing.width || point.y < 0 || point.y > drawing.height) return false;
    }
    if (stroke.tool !== 'text' && stroke.content !== undefined) return false;
    if (!isMeasuredLabel(stroke) && stroke.mathSize !== undefined) return false;
    if (isDrawingLabel(stroke.tool)) {
      if (stroke.points.length !== 1 || typeof stroke.fontSize !== 'number' || !Number.isFinite(stroke.fontSize)
        || stroke.fontSize < 10 || stroke.fontSize > 96) return false;
      if (isMeasuredLabel(stroke)) {
        if (stroke.tool === 'text') {
          if (typeof stroke.text !== 'string' || stroke.text.length > MAX_DRAWING_CONTENT || !stroke.text.trim()
            || invalidControls.test(stroke.text) || !isDrawingContent(stroke.content)) return false;
        } else if (!isDrawingLatex(stroke.text)) return false;
        const size = stroke.mathSize;
        if (!size || !Number.isFinite(size.width) || size.width <= 0
          || !Number.isFinite(size.height) || size.height <= 0) return false;
        const bounds = textBounds(stroke);
        if (bounds.x + bounds.width > drawing.width + 1e-6 || bounds.y + bounds.height > drawing.height + 1e-6) return false;
      } else if (typeof stroke.text !== 'string' || !stroke.text.trim()
        || stroke.text.length > 160 || /[\r\n\u2028\u2029]/.test(stroke.text)) return false;
    } else {
      if (stroke.text !== undefined || stroke.fontSize !== undefined) return false;
      if (stroke.tool !== 'pen' && stroke.tool !== 'eraser' && stroke.points.length !== 2) return false;
    }
  }
  return true;
}

/** Use logical paper coordinates so a resize never changes stored pen strokes. */
export function drawingPoint(clientX: number, clientY: number, bounds: { left: number; top: number; width: number; height: number }): DrawingPoint {
  const clamp = (value: number, max: number) => Math.round(Math.max(0, Math.min(max, value)) * 10) / 10;
  return {
    x: clamp((clientX - bounds.left) * 1000 / Math.max(1, bounds.width), 1000),
    y: clamp((clientY - bounds.top) * 600 / Math.max(1, bounds.height), 600),
  };
}

export function arrowHead(start: DrawingPoint, tip: DrawingPoint, width: number): [DrawingPoint, DrawingPoint] {
  const angle = Math.atan2(tip.y - start.y, tip.x - start.x);
  const distance = Math.hypot(tip.x - start.x, tip.y - start.y);
  const length = Math.min(Math.max(12, width * 3.5), distance * 0.6);
  const spread = Math.PI / 7;
  return [
    { x: tip.x - length * Math.cos(angle - spread), y: tip.y - length * Math.sin(angle - spread) },
    { x: tip.x - length * Math.cos(angle + spread), y: tip.y - length * Math.sin(angle + spread) },
  ];
}

export function drawingFont(fontSize: number): string {
  return `${fontSize}px "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif`;
}

let measuringContext: CanvasRenderingContext2D | null = null;

/** Labels are anchored by the top left of their measured box, independent of zoom. */
export function textBounds(stroke: DrawingStroke) {
  const { x, y } = stroke.points[0];
  const fontSize = stroke.fontSize ?? 24;
  if (isMeasuredLabel(stroke)) {
    const { width, height } = stroke.mathSize ?? { width: 0, height: 0 };
    return { x, y, width: width * fontSize, height: height * fontSize };
  }
  const text = stroke.text ?? '';
  if (!measuringContext && typeof document !== 'undefined') {
    measuringContext = document.createElement('canvas').getContext('2d');
  }
  let width = 0;
  if (measuringContext) {
    measuringContext.font = drawingFont(fontSize);
    width = measuringContext.measureText(text).width;
  } else {
    for (const char of text) width += char.charCodeAt(0) < 128 ? fontSize * 0.6 : fontSize;
  }
  return { x, y, width, height: fontSize * 1.2 };
}

/** Sample perpendicular to the shaft. Only the two endpoints are persisted. */
export function linePath(stroke: DrawingStroke): DrawingPoint[] {
  const [a, b] = stroke.points;
  if (!b || (stroke.tool !== 'wave' && stroke.tool !== 'zigzag')) return stroke.points;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy);
  if (!length) return stroke.points;
  const cycles = Math.max(1, Math.round(length / Math.max(36, stroke.width * 6)));
  const amplitude = Math.min(length / cycles / 4, Math.max(7, stroke.width * 1.5));
  const path = [a];
  const add = (t: number, offset: number) => path.push({
    x: a.x + dx * t - offset * dy / length,
    y: a.y + dy * t + offset * dx / length,
  });
  if (stroke.tool === 'wave') {
    for (let i = 1; i < cycles * 20; i++) {
      add(i / (cycles * 20), amplitude * Math.sin(i * Math.PI / 10));
    }
  } else {
    for (let i = 1; i < cycles * 4; i += 2) {
      add(i / (cycles * 4), i % 4 === 1 ? amplitude : -amplitude);
    }
  }
  path.push(b);
  return path;
}

function drawArrow(context: CanvasRenderingContext2D, start: DrawingPoint, end: DrawingPoint) {
  const [left, right] = arrowHead(start, end, context.lineWidth);
  context.beginPath();
  context.moveTo(start.x, start.y);
  context.lineTo(end.x, end.y);
  context.stroke();
  context.beginPath();
  context.moveTo(end.x, end.y);
  context.lineTo(left.x, left.y);
  context.lineTo(right.x, right.y);
  context.closePath();
  context.fill();
}

export function axisMetrics(w: number, h: number, width: number) {
  const spacing = Math.max(24, width * 5);
  const margin = Math.max(16, width * 4);
  const tick = Math.min(Math.max(4, width * 1.5), w / 8, h / 8);
  const size = Math.min(20, Math.min(w, h) / 6);
  const showLabels = size >= 10 && size + margin / 2 < Math.min(w, h) / 2;
  return { spacing, margin, tick, size, showLabels };
}

function drawAxes(context: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  const cx = x + w / 2;
  const cy = y + h / 2;
  const width = context.lineWidth;
  const { spacing, margin, tick, size, showLabels } = axisMetrics(w, h, width);
  drawArrow(context, { x, y: cy }, { x: x + w, y: cy });
  drawArrow(context, { x: cx, y: y + h }, { x: cx, y });
  context.lineWidth = Math.max(1, width * 0.65);
  context.beginPath();
  for (const side of [-1, 1]) {
    for (let d = spacing; d <= w / 2 - margin; d += spacing) {
      context.moveTo(cx + side * d, cy - tick);
      context.lineTo(cx + side * d, cy + tick);
    }
    for (let d = spacing; d <= h / 2 - margin; d += spacing) {
      context.moveTo(cx - tick, cy + side * d);
      context.lineTo(cx + tick, cy + side * d);
    }
  }
  context.stroke();
  if (showLabels) {
    context.font = drawingFont(size);
    context.textBaseline = 'top';
    context.fillText('x', x + w - size, cy + margin / 2);
    context.fillText('y', cx + margin / 2, y);
  }
}

function drawShape(context: CanvasRenderingContext2D, stroke: DrawingStroke) {
  const [a, b] = stroke.points;
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  const w = Math.abs(b.x - a.x);
  const h = Math.abs(b.y - a.y);
  if (stroke.tool === 'axes') return drawAxes(context, x, y, w, h);
  context.beginPath();
  switch (stroke.tool) {
    case 'ellipse':
      context.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, 2 * Math.PI);
      break;
    case 'rect':
      context.rect(x, y, w, h);
      break;
    case 'triangle':
      context.moveTo(x + w / 2, y);
      context.lineTo(x + w, y + h);
      context.lineTo(x, y + h);
      break;
    case 'diamond':
      context.moveTo(x + w / 2, y);
      context.lineTo(x + w, y + h / 2);
      context.lineTo(x + w / 2, y + h);
      context.lineTo(x, y + h / 2);
      break;
  }
  context.closePath();
  if (stroke.fill) {
    context.fillStyle = stroke.fill;
    context.fill();
  }
  context.stroke();
}

function renderStroke(context: CanvasRenderingContext2D, stroke: DrawingStroke, mathImage?: DrawingMathImage) {
  const points = stroke.points;
  if (!points.length) return;
  if (isMeasuredLabel(stroke)) {
    const image = mathImage?.(stroke);
    if (image) {
      const { x, y, width, height } = textBounds(stroke);
      context.drawImage(image, x, y, width, height);
    }
    return;
  }
  context.save();
  context.globalCompositeOperation = stroke.tool === 'eraser' ? 'destination-out' : 'source-over';
  context.strokeStyle = stroke.color;
  context.fillStyle = stroke.color;
  context.lineWidth = stroke.width;
  context.lineCap = 'round';
  context.lineJoin = 'round';
  if (stroke.tool === 'text') {
    const size = stroke.fontSize ?? 24;
    context.font = drawingFont(size);
    context.textBaseline = 'middle';
    context.fillText(stroke.text ?? '', points[0].x, points[0].y + size * 0.6);
  } else if (stroke.tool === 'axes' || shapeTools.some(tool => tool === stroke.tool)) {
    drawShape(context, stroke);
  } else if (stroke.tool === 'arrow') {
    drawArrow(context, points[0], points[1]);
  } else if (stroke.tool === 'line' || stroke.tool === 'wave' || stroke.tool === 'zigzag' || stroke.tool === 'dashed') {
    if (stroke.tool === 'dashed') {
      // Distribute the gap so both endpoints are visible, even after resizing.
      const length = Math.hypot(points[1].x - points[0].x, points[1].y - points[0].y);
      const count = Math.max(1, Math.round((length / Math.max(4, stroke.width) + 2) / 5));
      const step = length / (5 * count - 2);
      if (count > 1) context.setLineDash([3 * step, 2 * step]);
    }
    const path = linePath(stroke);
    context.beginPath();
    context.moveTo(path[0].x, path[0].y);
    for (let i = 1; i < path.length; i++) context.lineTo(path[i].x, path[i].y);
    context.stroke();
  } else if (points.length === 1) {
    context.beginPath(); context.arc(points[0].x, points[0].y, stroke.width / 2, 0, Math.PI * 2); context.fill();
  } else {
    context.beginPath(); context.moveTo(points[0].x, points[0].y);
    for (let index = 1; index < points.length - 1; index += 1) {
      const next = points[index + 1]; const current = points[index];
      context.quadraticCurveTo(current.x, current.y, (current.x + next.x) / 2, (current.y + next.y) / 2);
    }
    context.lineTo(points[points.length - 1].x, points[points.length - 1].y); context.stroke();
  }
  context.restore();
}

/** Draw the grid below a transparent ink layer, so erasing never damages the paper. */
export function renderDrawing(canvas: HTMLCanvasElement, drawing: DrawingData, options: {
  pending?: DrawingStroke | null; inkCanvas?: HTMLCanvasElement; mathImage?: DrawingMathImage;
} = {}): HTMLCanvasElement {
  const context = canvas.getContext('2d');
  const ink = options.inkCanvas ?? document.createElement('canvas');
  if (ink.width !== canvas.width) ink.width = canvas.width;
  if (ink.height !== canvas.height) ink.height = canvas.height;
  const inkContext = ink.getContext('2d', { willReadFrequently: true });
  if (!context || !inkContext) throw new Error(t('此浏览器无法创建画布', 'This browser could not create the canvas.', 'Dieser Browser konnte keine Zeichenfläche erstellen.'));
  const scaleX = canvas.width / drawing.width; const scaleY = canvas.height / drawing.height;
  context.setTransform(scaleX, 0, 0, scaleY, 0, 0);
  context.fillStyle = '#ffffff'; context.fillRect(0, 0, drawing.width, drawing.height);
  if (drawing.background === 'grid') {
    context.strokeStyle = '#e6ece8'; context.lineWidth = 0.75;
    context.beginPath();
    for (let x = 24; x < drawing.width; x += 24) { context.moveTo(x, 0); context.lineTo(x, drawing.height); }
    for (let y = 24; y < drawing.height; y += 24) { context.moveTo(0, y); context.lineTo(drawing.width, y); }
    context.stroke();
  } else if (drawing.background === 'dots') {
    context.fillStyle = '#cbd8cf';
    for (let x = 24; x < drawing.width; x += 24) for (let y = 24; y < drawing.height; y += 24) {
      context.beginPath(); context.arc(x, y, 1, 0, 2 * Math.PI); context.fill();
    }
  }
  inkContext.setTransform(1, 0, 0, 1, 0, 0); inkContext.clearRect(0, 0, ink.width, ink.height);
  inkContext.setTransform(scaleX, 0, 0, scaleY, 0, 0);
  for (const stroke of drawing.strokes) renderStroke(inkContext, stroke, options.mathImage);
  if (options.pending) renderStroke(inkContext, options.pending, options.mathImage);
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.drawImage(ink, 0, 0);
  return ink;
}

export function defaultDrawingCaption() {
  return t('手绘草图', 'Sketch', 'Skizze')
}

/** Export only when the transparent ink layer still contains visible marks. */
export function exportDrawing(drawing: DrawingData, caption = defaultDrawingCaption(), mathImage?: DrawingMathImage): DrawingAsset {
  if (!isDrawingData(drawing)) throw new Error(t('草图数据超出限制，请减少笔迹后重试', 'The sketch is too large. Remove a few strokes and try again.', 'Die Skizze ist zu groß. Entferne einige Striche und versuche es erneut.'));
  if (!drawing.strokes.some(stroke => stroke.tool !== 'eraser')) throw new Error(t('先在画纸上画一些内容', 'Draw something on the canvas first.', 'Zeichne zuerst etwas auf der Zeichenfläche.'));
  const canvas = document.createElement('canvas'); canvas.width = drawing.width; canvas.height = drawing.height;
  const ink = renderDrawing(canvas, drawing, {
    mathImage(stroke) {
      const image = mathImage?.(stroke);
      if (!image?.width || !image.height) throw new Error(t('图中文字或公式尚未排版完成，请稍后重试', 'Text or formulas are still rendering. Try again in a moment.', 'Text oder Formeln werden noch gesetzt. Versuche es gleich noch einmal.'));
      return image;
    },
  });
  const pixels = ink.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, ink.width, ink.height).data;
  let visible = false;
  for (let offset = 3; offset < pixels.length; offset += 4) if (pixels[offset] !== 0) { visible = true; break; }
  if (!visible) throw new Error(t('笔迹已经全部擦除，请先画一些内容', 'All strokes have been erased. Add a new stroke first.', 'Alle Striche wurden entfernt. Zeichne zuerst etwas.'));
  const dataUrl = canvas.toDataURL('image/png');
  if (dataUrl.length > MAX_DRAWING_IMAGE_LENGTH) throw new Error(t('草图较大，请减少笔迹后再插入', 'The sketch is too large to insert. Remove a few strokes first.', 'Die Skizze ist zum Einfügen zu groß. Entferne zuerst einige Striche.'));
  return { id: crypto.randomUUID(), dataUrl, width: drawing.width, height: drawing.height, drawing: structuredClone(drawing), caption: caption.trim().slice(0, 120) || defaultDrawingCaption() };
}
