import assert from 'node:assert/strict'
import test from 'node:test'
import { PdfFonts } from './pdfFonts.ts'

// Inspect the exact, pre-compression PDF resources without a browser dependency.
function fixture() {
  const objects: string[] = []
  const masks: Uint8Array[] = []
  const writer = {
    add: (value: string) => objects.push(value),
    stream(dict: string, data: Uint8Array) {
      if (dict.includes('/ImageMask')) {
        masks.push(data)
        return objects.push(dict)
      }
      return objects.push(new TextDecoder().decode(data))
    },
  }
  const canvas = {
    getContext: (): unknown => ({
      canvas,
      measureText: (s: string) => ({
        width: s === ' ' ? 60 : 200,
        actualBoundingBoxLeft: 1, actualBoundingBoxRight: 5,
        actualBoundingBoxAscent: 6, actualBoundingBoxDescent: 2,
      }),
      clearRect() {},
      fillText() {},
      getImageData(_x: number, _y: number, w: number, h: number) {
        const data = new Uint8ClampedArray(w * h * 4)
        for (const i of [0, 7, 9, w, w + 4]) data[i * 4 + 3] = 255
        return { data }
      },
    }),
  }
  return { fonts: new PdfFonts(writer, canvas as unknown as HTMLCanvasElement), masks, objects }
}

test('one packed stencil per distinct styled glyph, with identical layout and PDF widths', () => {
  const { fonts, masks, objects } = fixture()
  assert.equal(fonts.measure('图 图', 10), 23)
  assert.equal(objects.length, 0)
  const draw = fonts.draw('图 图', 24, 710, 10)
  assert.match(draw, /1 0 0 1 24 710 Tm\n\/MD1 10 Tf\n<212021> Tj/)
  assert.equal(masks.length, 1)
  assert.deepEqual([...masks[0].slice(0, 4)], [0x81, 0x40, 0x88, 0])
  fonts.draw('图', 24, 683, 22)
  fonts.draw('图', 24, 661, 12, 'bold')
  assert.equal(masks.length, 2)
  const ids = fonts.finish()
  assert.match(objects[ids.MD1 - 1], /\/Widths \[300 1000\]/)
  assert.ok(objects.some(s => s.includes('1000 0 -15 -20 35 40 d1')))
  assert.ok(objects.some(s => s.includes('/Decode [1 0] /Width 10 /Height 12')))
})

test('ToUnicode records Chinese, combining marks, and UTF-16BE surrogate pairs', () => {
  const { fonts, objects } = fixture()
  fonts.draw('场𝛾e\u0301', 42, 680, 12, 'italic')
  fonts.finish()
  const cmap = objects.find(s => s.includes('begincmap'))!
  assert.match(cmap, /<20> <0020>\n<21> <573a>\n<22> <d835defe>\n<23> <00650301>/)
})

test('font switches keep the cursor on one baseline across long CJK alphabets', () => {
  const { fonts, objects } = fixture()
  const text = Array.from({ length: 225 }, (_, i) => String.fromCodePoint(0x4e00 + i)).join('')
  const output = fonts.draw(text + text[0], 24, 700, 10)
  assert.equal(output.match(/ Tm/g)?.length, 1)
  assert.match(output, /ff> Tj\n\/MD2 10 Tf\n<2122> Tj\n\/MD1 10 Tf\n<21> Tj/)
  const ids = fonts.finish()
  assert.equal(Object.keys(ids).length, 2)
  assert.match(objects[ids.MD1 - 1], /\/LastChar 255/)
  assert.match(objects[ids.MD2 - 1], /\/LastChar 34/)
  assert.deepEqual(objects.filter(s => s.includes('begincmap')).map(s => s.match(/\d+ beginbfchar/g)),
    [['100 beginbfchar', '100 beginbfchar', '24 beginbfchar'], ['3 beginbfchar']])
})
