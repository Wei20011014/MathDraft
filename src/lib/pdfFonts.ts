import { t } from './i18n.ts'
import type { PdfWriter } from './pdfWriter.ts'

export type PdfStyle = 'normal' | 'bold' | 'italic' | 'bolditalic'
type Writer = Pick<PdfWriter, 'add' | 'stream'>
type Box = [number, number, number, number]
type Glyph = { text: string; width: number; program: number; image?: number }
type Subset = { name: string; glyphs: Glyph[]; box: Box }
type Encoded = { font: Subset; code: number }

// 200px per em gives integral coordinates in PDF's 1000-unit glyph space.
// The canvas renders each distinct glyph just once, at 1200 dpi for 12pt.
const EM = 200
const UNIT = 1000 / EM
const FIRST = 32
const encoder = new TextEncoder()
const segmenter = typeof Intl.Segmenter === 'function'
  ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null

function* clusters(text: string) {
  const clean = text.replace(/[\t\r\n]/g, ' ')
  if (!segmenter || !/[\p{Mark}\u200d\u{10000}-\u{10ffff}]/u.test(clean)) {
    yield* clean
    return
  }
  for (const { segment } of segmenter.segment(clean)) {
    // Keep an oversized run of combining marks out of a single CMap entry.
    if (segment.length > 64) yield* segment
    else yield segment
  }
}

const hex = (n: number) => n.toString(16).padStart(2, '0')
const pdfNumber = (n: number) => String(Math.round(n * 10000) / 10000)

/** ToUnicode destinations are UTF-16BE code units, including surrogate pairs. */
function unicodeMap(font: Subset) {
  const entries = font.glyphs.map(({ text }, i) => {
    let dest = ''
    for (let at = 0; at < text.length; at++) dest += text.charCodeAt(at).toString(16).padStart(4, '0')
    return '<' + hex(FIRST + i) + '> <' + dest + '>'
  })
  const lines = [
    '/CIDInit /ProcSet findresource begin', '12 dict begin', 'begincmap',
    '/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def',
    '/CMapName /' + font.name + '-UCS def', '/CMapType 2 def',
    '1 begincodespacerange', '<00> <ff>', 'endcodespacerange',
  ]
  for (let i = 0; i < entries.length; i += 100) {
    const chunk = entries.slice(i, i + 100)
    lines.push(chunk.length + ' beginbfchar', ...chunk, 'endbfchar')
  }
  lines.push('endcmap', 'CMapName currentdict /CMap defineresource pop', 'end', 'end', '')
  return encoder.encode(lines.join('\n'))
}

export class PdfFonts {
  private readonly writer: Writer
  private readonly ctx: CanvasRenderingContext2D
  private readonly metrics = new Map<string, TextMetrics>()
  private readonly encoded = new Map<string, Encoded>()
  private readonly subsets: Subset[] = []
  private readonly current = new Map<PdfStyle, Subset>()
  private style?: PdfStyle

  constructor(writer: Writer, canvas = document.createElement('canvas')) {
    this.writer = writer
    canvas.width = canvas.height = EM * 2
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new Error(t('浏览器无法创建导出 PDF 所需的文字画布', 'The browser could not create the text canvas needed for PDF export', 'Der Browser konnte die für den PDF-Export benötigte Textfläche nicht erstellen'))
    this.ctx = ctx
  }

  private useFont(style: PdfStyle) {
    if (this.style === style) return
    this.ctx.font = (style.includes('italic') ? 'italic ' : '') + (style.includes('bold') ? '700 ' : '400 ')
      + EM + 'px Arial, "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif'
    this.ctx.textBaseline = 'alphabetic'
    this.ctx.textAlign = 'left'
    this.ctx.direction = 'ltr'
    this.style = style
  }

  private metric(text: string, style: PdfStyle) {
    const key = style + ':' + text
    let metrics = this.metrics.get(key)
    if (!metrics) {
      this.useFont(style)
      metrics = this.ctx.measureText(text)
      this.metrics.set(key, metrics)
    }
    return metrics
  }

  private advance(text: string, style: PdfStyle) {
    return Math.round(this.metric(text, style).width * UNIT * 100) / 100
  }

  measure(text: string, size: number, style: PdfStyle = 'normal'): number {
    let width = 0
    for (const glyph of clusters(text)) width += this.advance(glyph, style)
    return width * size / 1000
  }

  private makeGlyph(text: string, style: PdfStyle, font: Subset): Glyph {
    const width = this.advance(text, style)
    const empty = () => ({
      text, width, program: this.writer.stream('', encoder.encode(width + ' 0 0 0 0 0 d1\n'), false),
    })
    if (/^\s+$/u.test(text)) return empty()
    const m = this.metric(text, style)
    // Include overhangs on both sides of the origin, e.g. italics and accents.
    const left = Math.floor(-(m.actualBoundingBoxLeft ?? EM / 4)) - 2
    const right = Math.ceil(m.actualBoundingBoxRight ?? m.width + EM / 4) + 2
    const top = Math.ceil(m.actualBoundingBoxAscent ?? EM) + 2
    const bottom = Math.floor(-(m.actualBoundingBoxDescent ?? EM / 3)) - 2
    const w = right - left, h = top - bottom
    if (w <= 0 || h <= 0) return empty()
    const ctx = this.ctx
    if (ctx.canvas.width < w || ctx.canvas.height < h) {
      ctx.canvas.width = Math.max(ctx.canvas.width, w)
      ctx.canvas.height = Math.max(ctx.canvas.height, h)
      this.style = undefined
    }
    this.useFont(style)
    ctx.clearRect(0, 0, w, h)
    ctx.fillText(text, -left, top)
    const rgba = ctx.getImageData(0, 0, w, h).data
    // PDF stencil rows are byte-aligned, most significant bit first.
    const stride = Math.ceil(w / 8)
    const mask = new Uint8Array(h * stride)
    let visible = false
    for (let y = 0, a = 3; y < h; y++) {
      for (let x = 0; x < w; x++, a += 4) {
        if (rgba[a] < 128) continue
        mask[y * stride + (x >> 3)] |= 128 >> (x & 7)
        visible = true
      }
    }
    if (!visible) return empty()

    const image = this.writer.stream('/Type /XObject /Subtype /Image /ImageMask true /BitsPerComponent 1'
      + ' /Decode [1 0] /Width ' + w + ' /Height ' + h, mask)
    const box: Box = [left * UNIT, bottom * UNIT, right * UNIT, top * UNIT]
    font.box[0] = Math.min(font.box[0], box[0])
    font.box[1] = Math.min(font.box[1], box[1])
    font.box[2] = Math.max(font.box[2], box[2])
    font.box[3] = Math.max(font.box[3], box[3])
    const commands = [
      width + ' 0 ' + box.join(' ') + ' d1',
      'q ' + (w * UNIT) + ' 0 0 ' + (h * UNIT) + ' ' + box[0] + ' ' + box[1] + ' cm',
      '/I' + image + ' Do Q', '',
    ]
    return { text, width, image, program: this.writer.stream('', encoder.encode(commands.join('\n')), false) }
  }

  private encode(text: string, style: PdfStyle): Encoded {
    const key = style + ':' + text
    const existing = this.encoded.get(key)
    if (existing) return existing
    let font = this.current.get(style)
    if (!font || FIRST + font.glyphs.length > 255) {
      font = { name: 'MD' + (this.subsets.length + 1), glyphs: [], box: [0, 0, 0, 0] }
      this.subsets.push(font)
      this.current.set(style, font)
      // Conventional code 32 helps readers infer word boundaries correctly.
      font.glyphs.push(this.makeGlyph(' ', style, font))
      this.encoded.set(style + ': ', { font, code: FIRST })
    }
    const code = text === ' ' ? FIRST : FIRST + font.glyphs.length
    if (code !== FIRST) font.glyphs.push(this.makeGlyph(text, style, font))
    const entry = { font, code }
    this.encoded.set(key, entry)
    return entry
  }

  /** Position the baseline in PDF page coordinates, preserving the caller's fill. */
  draw(text: string, x: number, baseline: number, size: number, style: PdfStyle = 'normal'): string {
    if (!text) return ''
    const lines = ['BT', '1 0 0 1 ' + pdfNumber(x) + ' ' + pdfNumber(baseline) + ' Tm']
    let active: Subset | undefined
    let codes = ''
    for (const glyph of clusters(text)) {
      const { font, code } = this.encode(glyph, style)
      if (font !== active) {
        if (codes) lines.push('<' + codes + '> Tj')
        lines.push('/' + font.name + ' ' + pdfNumber(size) + ' Tf')
        active = font
        codes = ''
      }
      codes += hex(code)
    }
    lines.push('<' + codes + '> Tj', 'ET', '')
    return lines.join('\n')
  }

  finish(): Record<string, number> {
    const fonts: Record<string, number> = {}
    for (const font of this.subsets) {
      const map = this.writer.stream('', unicodeMap(font))
      const names = font.glyphs.map((_, i) => i ? '/g' + (i + FIRST) : '/space')
      const procs = font.glyphs.map((glyph, i) => names[i] + ' ' + glyph.program + ' 0 R')
      const images = font.glyphs.filter(glyph => glyph.image).map(({ image }) => '/I' + image + ' ' + image + ' 0 R')
      const widths = font.glyphs.map(glyph => glyph.width)
      fonts[font.name] = this.writer.add([
        '<< /Type /Font /Subtype /Type3 /Name /' + font.name,
        '/FontBBox [' + font.box.join(' ') + '] /FontMatrix [0.001 0 0 0.001 0 0]',
        '/CharProcs << ' + procs.join(' ') + ' >>',
        '/Encoding << /Type /Encoding /Differences [' + FIRST + ' ' + names.join(' ') + '] >>',
        '/FirstChar ' + FIRST + ' /LastChar ' + (FIRST + widths.length - 1) + ' /Widths [' + widths.join(' ') + ']',
        '/Resources << /XObject << ' + images.join(' ') + ' >> >>',
        '/ToUnicode ' + map + ' 0 R >>',
      ].join('\n'))
    }
    return fonts
  }
}
