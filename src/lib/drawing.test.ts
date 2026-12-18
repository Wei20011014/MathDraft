import assert from 'node:assert/strict';
import test from 'node:test';
import {
  arrowHead, blankDrawing, drawingFont, drawingPoint, isDrawingData, linePath, MAX_DRAWING_POINTS,
  renderDrawing, textBounds, type DrawingData, type DrawingStroke,
} from './drawing.ts';

test('drawing coordinates remain stable across viewport sizes and clamp at paper edges', () => {
  assert.deepEqual(drawingPoint(260, 170, { left: 10, top: 20, width: 500, height: 300 }), { x: 500, y: 300 });
  assert.deepEqual(drawingPoint(510, 320, { left: 10, top: 20, width: 1000, height: 600 }), { x: 500, y: 300 });
  assert.deepEqual(drawingPoint(-100, 999, { left: 10, top: 20, width: 500, height: 300 }), { x: 0, y: 600 });
});

test('arrow head points back along the shaft in either direction', () => {
  const [left, right] = arrowHead({ x: 100, y: 100 }, { x: 200, y: 100 }, 4);
  assert.ok(left.x < 200 && right.x < 200);
  assert.ok(left.y > 100 && right.y < 100);
  const reverse = arrowHead({ x: 200, y: 100 }, { x: 100, y: 100 }, 4);
  assert.ok(reverse.every(point => point.x > 100));
  const short = arrowHead({ x: 0, y: 0 }, { x: 2, y: 0 }, 10);
  assert.ok(short.every(point => point.x > 0 && point.x < 2));
});

test('stored drawings validate known tools and finite in-bounds coordinates', () => {
  const drawing: DrawingData = { ...blankDrawing(), strokes: [
    { tool: 'pen', color: '#286653', width: 3, points: [{ x: 10, y: 20 }] },
    { tool: 'arrow', color: '#000000', width: 4, points: [{ x: 20, y: 20 }, { x: 100, y: 100 }] },
    { tool: 'eraser', color: '#000000', width: 20, points: [{ x: 10, y: 20 }] },
  ] };
  assert.equal(isDrawingData(drawing), true);
  assert.equal(isDrawingData({ ...drawing, strokes: [{ ...drawing.strokes[0], points: [{ x: Infinity, y: 10 }] }] }), false);
  assert.equal(isDrawingData({ ...drawing, strokes: [{ ...drawing.strokes[0], color: 'url(javascript:bad)' }] }), false);
  assert.equal(isDrawingData({ ...drawing, strokes: [{ ...drawing.strokes[1], points: [{ x: 10, y: 20 }] }] }), false);
  assert.equal(isDrawingData({ ...drawing, width: 100000 }), false);
});

test('excessive drawings are rejected before replay or backing up', () => {
  const drawing = { ...blankDrawing(), strokes: [{ tool: 'pen', color: '#000000', width: 3, points: Array.from({ length: MAX_DRAWING_POINTS + 1 }, () => ({ x: 2, y: 2 })) }] };
  assert.equal(isDrawingData(drawing), false);
});

const shape: DrawingStroke = {
  tool: 'rect', color: '#286653', width: 3, points: [{ x: 250, y: 180 }, { x: 50, y: 60 }],
};
const label: DrawingStroke = {
  ...shape, tool: 'text', text: 'φ(x) 势能', fontSize: 24, points: [{ x: 80, y: 30 }],
};

test('editable shapes, paths and labels survive JSON round trips together', () => {
  const drawing: DrawingData = {
    ...blankDrawing(),
    strokes: [
      ...(['rect', 'ellipse', 'diamond', 'triangle'] as const).map(tool => ({ ...shape, tool, fill: '#B1cDFe' })),
      ...(['axes', 'wave', 'zigzag', 'dashed'] as const).map(tool => ({ ...shape, tool })),
      label,
    ],
  };
  const restored = JSON.parse(JSON.stringify(drawing));
  assert.equal(isDrawingData(restored), true);
  assert.deepEqual(restored, drawing);
  const invalid = [
    { ...shape, points: [shape.points[0]] }, { ...shape, fill: 'url(#bad)' },
    { ...shape, tool: 'axes', fill: '#123456' }, { ...shape, tool: 'unknown' },
    { ...shape, tool: 'wave', points: [...shape.points, ...shape.points] },
    { ...label, text: '' }, { ...label, text: 'a\nb' }, { ...label, text: 'a'.repeat(161) },
    { ...label, points: shape.points }, { ...label, fontSize: 9 }, { ...label, fontSize: 97 },
    { ...label, fontSize: NaN }, { ...label, fontSize: undefined }, { ...label, text: 10 },
  ];
  for (const stroke of invalid) assert.equal(isDrawingData({ ...drawing, strokes: [stroke] }), false);
});

test('text bounds stay anchored, scale with font size and account for CJK glyphs', () => {
  const size = textBounds(label);
  assert.equal(size.x, 80);
  assert.equal(size.y, 30);
  assert.ok(size.width > textBounds({ ...label, text: 'φ(x)' }).width);
  const enlarged = textBounds({ ...label, fontSize: 48 });
  assert.equal(enlarged.height, size.height * 2);
  assert.equal(enlarged.width, size.width * 2);
  assert.match(drawingFont(48), /^48px .+sans-serif$/);
});

test('wave and zigzag paths have exact endpoints with bounded perpendicular offsets', () => {
  const segments = [
    shape.points,
    [{ x: 20, y: 400 }, { x: 20, y: 10 }],
    [{ x: 100, y: 100 }, { x: 101, y: 100 }],
    [{ x: 0, y: 0 }, { x: 0, y: 0 }],
  ];
  for (const tool of ['wave', 'zigzag'] as const) {
    for (const points of segments) {
      const path = linePath({ ...shape, tool, points });
      const [a, b] = points;
      assert.deepEqual(path[0], a);
      assert.deepEqual(path.at(-1), b);
      const dx = b.x - a.x, dy = b.y - a.y;
      const length = Math.hypot(dx, dy);
      if (!length) {
        assert.deepEqual(path, points);
        continue;
      }
      const offsets = path.map(p => ((p.y - a.y) * dx - (p.x - a.x) * dy) / length);
      assert.ok(Math.max(...offsets) > 0 && Math.min(...offsets) < 0);
      assert.ok(offsets.every(value => Math.abs(value) <= 7.001));
      const along = path.map(p => (p.x - a.x) * dx + (p.y - a.y) * dy);
      assert.ok(along.every((value, i) => !i || value > along[i - 1]));
    }
  }
});

test('draws fills before borders, upright axes, dashes and text on the export ink layer', () => {
  const calls: unknown[][] = [];
  const context = new Proxy({} as CanvasRenderingContext2D, {
    get(target, key) {
      if (key in target) return Reflect.get(target, key);
      return (...args: unknown[]) => calls.push([key, ...args]);
    },
  });
  const canvas = { width: 1000, height: 600, getContext: () => context } as unknown as HTMLCanvasElement;
  const inkCanvas = { ...canvas };
  const drawing: DrawingData = {
    ...blankDrawing(), background: 'plain', strokes: [
      { ...shape, fill: '#abddef' }, { ...shape, tool: 'ellipse' },
      { ...shape, tool: 'axes' }, { ...shape, tool: 'dashed' }, label,
    ],
  };
  assert.equal(renderDrawing(canvas, drawing, { inkCanvas }), inkCanvas);
  const index = calls.findIndex(([name]) => name === 'rect');
  assert.deepEqual(calls.slice(index, index + 4), [['rect', 50, 60, 200, 120], ['closePath'], ['fill'], ['stroke']]);
  assert.deepEqual(calls.find(([name]) => name === 'ellipse')?.slice(1, 5), [150, 120, 100, 60]);
  const destinations = calls.filter(([name]) => name === 'lineTo');
  assert.ok(destinations.some(([, x, y]) => x === 250 && y === 120));
  assert.ok(destinations.some(([, x, y]) => x === 150 && y === 60));
  assert.ok(calls.some(([name]) => name === 'setLineDash'));
  assert.deepEqual(calls.filter(([name]) => name === 'fillText').map(([, text]) => text), ['x', 'y', label.text]);
});
