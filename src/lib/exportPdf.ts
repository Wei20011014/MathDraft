import { t } from './i18n.ts'
import type { JSONContent } from '@tiptap/core'
import type { Draft } from './storage'
import { documentNumbering, headingPrefix } from './numbering'
import { hasAlignmentPoint, previewAlignBody, splitAlignmentColumns, splitAlignmentRows } from './alignment'
import { PdfFonts, type PdfStyle } from './pdfFonts'
import { PdfMath } from './pdfMath'
import { paginate, textTokens, wrapWords, type PdfFlowRow } from './pdfLayout'
import { PAGE_HEIGHT, PAGE_WIDTH, PdfWriter, type PdfBookmark, type PdfPage } from './pdfWriter'

const LEFT = 54, TOP = 56, BOTTOM = PAGE_HEIGHT - 59, WIDTH = PAGE_WIDTH - LEFT * 2
const BODY = 11, INK = '0.12 0.18 0.16', GREEN = '0.13 0.38 0.30', MUTED = '0.31 0.41 0.37'
const num = (v: number) => String(Math.round(v * 1000) / 1000)
type ImageRun = { id: number; width: number; height: number; baseline: number }
type Run = {
  width: number; above: number; below: number
  text?: string; size: number; color: string; style: PdfStyle
  image?: ImageRun; strike?: boolean
}
interface Row extends PdfFlowRow {
  paint: (page: PdfPage, y: number) => void
  bookmark?: Pick<PdfBookmark, 'level' | 'title'>
}

function rule(page: PdfPage, left: number, top: number, width: number, color = '0.8 0.86 0.82') {
  page.content += 'q ' + color + ' RG 0.55 w ' + num(left) + ' ' + num(PAGE_HEIGHT - top) +
    ' m ' + num(left + width) + ' ' + num(PAGE_HEIGHT - top) + ' l S Q\n'
}

function paintImage(page: PdfPage, id: number, x: number, top: number, w: number, h: number) {
  const name = 'Im' + id
  page.images[name] = id
  page.content += 'q ' + num(w) + ' 0 0 ' + num(h) + ' ' + num(x) + ' ' + num(PAGE_HEIGHT - top - h)
    + ' cm /' + name + ' Do Q\n'
}

// Use lossless images for math and drawings only. The surrounding text is
// actual PDF text and remains selectable even without the original system fonts.
function embedCanvas(writer: PdfWriter, canvas: HTMLCanvasElement, gray: boolean) {
  const { width, height } = canvas
  const pixels = canvas.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, width, height).data
  const data = new Uint8Array(width * height * (gray ? 1 : 3))
  let visible = false
  for (let i = 0, out = 0; i < pixels.length; i += 4) {
    const alpha = pixels[i + 3] / 255
    if (gray) {
      const darkness = (255 - pixels[i + 1]) * alpha
      if (darkness > 10) visible = true
      data[out++] = 255 - Math.round(darkness)
    } else {
      for (let c = 0; c < 3; c++) data[out++] = 255 - Math.round((255 - pixels[i + c]) * alpha)
    }
  }
  canvas.width = canvas.height = 1
  if (gray && !visible) throw new Error(t('公式未生成可见内容', 'The equation rendered as a blank image', 'Die Formel wurde als leeres Bild ausgegeben'))
  return writer.stream('/Type /XObject /Subtype /Image /Width ' + width + ' /Height ' + height
    + ' /ColorSpace /' + (gray ? 'DeviceGray' : 'DeviceRGB') + ' /BitsPerComponent 8', data)
}

function markStyle(node: JSONContent, bold: boolean): PdfStyle {
  const marks = node.marks?.map(mark => mark.type) ?? []
  bold ||= marks.includes('bold')
  return marks.includes('italic') ? bold ? 'bolditalic' : 'italic' : bold ? 'bold' : 'normal'
}

const nextFrame = () => new Promise<void>(resolve => setTimeout(resolve, 0))

/** Builds a portable A4 document from a snapshot. No editor DOM or editing
 * controls are copied. The same counters drive both preview and print. */
export async function createNotebookPdf(draft: Draft, progress?: (message: string) => void) {
  const writer = new PdfWriter()
  const fonts = new PdfFonts(writer)
  const math = new PdfMath()
  const formulas = new Map<string, ImageRun>()
  const figures = new Map<string, number>()
  const numbers = documentNumbering(draft.content, draft.equationNumbering)
  let headingIndex = 0, equationIndex = 0, figureIndex = 0, fallbackCount = 0, work = 0
  const title = draft.title.trim() || t('未命名草稿', 'Untitled draft', 'Unbenannter Entwurf')
  const rows: Row[] = []

  function text(page: PdfPage, value: string, x: number, y: number, size: number, style: PdfStyle, color: string) {
    page.content += color + ' rg\n' + fonts.draw(value, x, PAGE_HEIGHT - y, size, style) + '\n'
  }

  function words(value: string, size: number, style: PdfStyle = 'normal', color = INK, maxWidth = WIDTH, strike = false): Run[] {
    const result: Run[] = []
    function add(chunk: string) {
      const width = chunk === '\n' ? 0 : fonts.measure(chunk, size, style)
      if (width > maxWidth && Array.from(chunk).length > 1) {
        for (const char of chunk) add(char)
      } else result.push({ text: chunk, size, style, color, width, above: .92 * size, below: .31 * size, strike })
    }
    for (const token of textTokens(value)) add(token)
    return result
  }

  async function formula(source: string, display: boolean) {
    const key = (display ? 'D' : 'I') + source
    const saved = formulas.get(key)
    if (saved) return saved
    if (++work % 6 === 0) {
      progress?.(t('正在排版公式 · ', 'Typesetting equations · ', 'Formelsatz · ') + work)
      await nextFrame()
    }
    const { canvas, width, height, baseline } = await math.render(source, display)
    if (![width, height, baseline].every(Number.isFinite) || width <= 0 || height <= 0) throw new Error(t('公式尺寸无效', 'Invalid equation dimensions', 'Ungültige Formelgröße'))
    const image = { id: embedCanvas(writer, canvas, true), width, height, baseline }
    formulas.set(key, image)
    return image
  }

  async function inline(content: JSONContent[], size: number, maxWidth: number, bold = false): Promise<Run[]> {
    const result: Run[] = []
    for (const node of content) {
      if (node.type === 'mathInline') {
        const source = String(node.attrs?.latex ?? '').trim()
        if (!source) continue
        try {
          const image = await formula(source, false)
          const scale = Math.min(size * 1.09, (maxWidth - 4) / image.width, 500 / image.height)
          result.push({ image, width: image.width * scale + 4, size: scale, above: image.baseline * scale,
            below: (image.height - image.baseline) * scale, color: INK, style: 'normal' })
        } catch {
          fallbackCount++
          result.push(...words('$' + source + '$', size, 'normal', INK, maxWidth))
        }
      } else {
        const value = node.type === 'hardBreak' ? '\n' : node.text ?? ''
        result.push(...words(value, size, markStyle(node, bold), INK, maxWidth, node.marks?.some(m => m.type === 'strike')))
      }
    }
    return result
  }

  function lineGroup(runs: Run[], size: number, left: number, width: number, gap: number, center = false): Row[] {
    const lines = wrapWords(runs, width)
    return lines.map((line, i) => {
      const above = Math.max(.92 * size, ...line.map(run => run.above))
      const below = Math.max(.31 * size, ...line.map(run => run.below))
      const height = Math.max(size * 1.74, above + below + size * .29)
      const baseline = (height + above - below) / 2
      const start = center ? left + (width - line.reduce((n, r) => n + r.width, 0)) / 2 : left
      return {
        gap: i ? 0 : gap, height, keepNext: i === 0 && lines.length > 1 || i === lines.length - 2,
        paint(page: PdfPage, y: number) {
          let x = start
          for (let j = 0; j < line.length; j++) {
            const run = line[j]
            if (run.image) {
              const { id, width, height } = run.image
              paintImage(page, id, x + 2, y + baseline - run.above, width * run.size, height * run.size)
              x += run.width
            } else {
              // Group adjacent characters to keep text extraction and selection natural.
              let value = run.text ?? '', length = run.width
              while (j + 1 < line.length) {
                const next = line[j + 1]
                if (next.image || next.style !== run.style || next.size !== run.size
                  || next.color !== run.color || next.strike !== run.strike) break
                j++
                value += next.text
                length += next.width
              }
              text(page, value, x, y + baseline, run.size, run.style, run.color)
              if (run.strike) rule(page, x, y + baseline - size * .32, length, INK)
              x += length
            }
          }
        },
      }
    })
  }

  async function displayMath(node: JSONContent, left: number, width: number) {
    const aligned = node.attrs?.kind === 'align'
    const source = String(node.attrs?.latex ?? '')
    const label = aligned ? numbers.equations[equationIndex++]?.label ?? '' : ''
    const labelSize = Math.min(10, width * .28 / Math.max(1, fonts.measure(label, 1)))
    const labelWidth = label ? fonts.measure(label, labelSize) + 10 : 0
    const available = width - labelWidth
    const body = aligned ? previewAlignBody(source) : source
    const inputRows = aligned ? splitAlignmentRows(body) : [body]
    const cells: (ImageRun | null)[][] = []
    const columnWidths: number[] = []
    const widthOfColumn = (i: number) => i === 0 ? 0 : (i % 2 ? .27 : 1.65)
    // Set a common alignment grid across all rows, preserving nested matrices.
    try {
      for (const raw of inputRows) {
        const parts = aligned ? splitAlignmentColumns(raw) : [raw]
        const row = []
        for (const [i, part] of parts.entries()) {
          const value = part.replace(/\\tag\*?\s*\{(?:[^{}]|\{[^{}]*\})*\}/g, '').trim()
          const image = value ? await formula(value, true) : null
          columnWidths[i] = Math.max(columnWidths[i] ?? 0, image?.width ?? 0)
          row.push(image)
        }
        cells.push(row)
      }
    } catch {
      fallbackCount++
      const lines = lineGroup(words(source, 10, 'normal', INK, available), 10, left, available, 9)
      const last = lines.at(-1)!
      const paint = last.paint
      last.paint = (page, y) => {
        paint(page, y)
        if (label) text(page, label, left + available + 10, y + last.height * .7, labelSize, 'normal', MUTED)
      }
      rows.push(...lines)
      return
    }

    const gridWidth = columnWidths.reduce((n, w, i) => n + w + widthOfColumn(i), 0)
    const dimensions = cells.map(row => {
      const above = Math.max(.77, ...row.map(image => image?.baseline ?? 0))
      const below = Math.max(.25, ...row.map(image => image ? image.height - image.baseline : 0))
      return { above, below }
    })
    const scale = Math.min(12.8, available / Math.max(1, gridWidth),
      ...dimensions.map(({above, below}) => (BOTTOM - TOP - 15) / (above + below)))
    const placement = node.attrs?.alignment === 'center' ? .5 : node.attrs?.alignment === 'right' ? 1 : 0
    const plainRows = !aligned || !hasAlignmentPoint(source)
    const x0 = left + Math.max(0, available - gridWidth * scale) * placement
    for (const [r, row] of cells.entries()) {
      const { above, below } = dimensions[r]
      const last = r === cells.length - 1
      rows.push({
        gap: r === 0 ? 8 : 0, height: (above + below) * scale + 7, keepNext: !last,
        paint(page, y) {
          const baseline = y + 3.5 + above * scale
          let x = x0
          for (const [i, cell] of row.entries()) {
            x += widthOfColumn(i) * scale
            if (cell) {
              const offset = (columnWidths[i] - cell.width) * scale * (plainRows ? placement : i % 2 ? 0 : 1)
              paintImage(page, cell.id, x + offset, baseline - cell.baseline * scale, cell.width * scale, cell.height * scale)
            }
            x += columnWidths[i] * scale
          }
          if (last && label) text(page, label, left + available + 10, baseline, labelSize, 'normal', MUTED)
        },
      })
    }
  }

  async function drawing(node: JSONContent, left: number, width: number) {
    const { id, dataUrl, caption } = node.attrs!
    let resource = figures.get(id)
    if (!resource) {
      const image = new Image()
      if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/png;base64,')) throw new Error(t('草稿中有无法读取的图片', 'The draft contains an unreadable image', 'Ein Bild im Entwurf konnte nicht gelesen werden'))
      image.src = dataUrl
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.naturalWidth
      canvas.height = image.naturalHeight
      canvas.getContext('2d')!.drawImage(image, 0, 0)
      resource = embedCanvas(writer, canvas, false)
      figures.set(id, resource)
    }
    const label = numbers.figures[figureIndex++]?.label ?? ''
    const runs = [...words(label, 10, 'bold', GREEN), ...words(caption ? '   ' + caption : '', 10, 'normal', MUTED, width)]
    const captions = lineGroup(runs, 10, left, width, 6, true)
    const ratio = node.attrs!.height / node.attrs!.width
    const w = Math.min(width * .86, 320 / ratio)
    rows.push({ gap: 12, height: w * ratio, keepNext: true, paint(page, y) {
      paintImage(page, resource!, left + (width - w) / 2, y, w, w * ratio)
    } })
    rows.push(...captions)
  }

  async function visit(node: JSONContent, indent = 0, prefix = ''): Promise<void> {
    const children = node.content ?? []
    const left = LEFT + indent, width = WIDTH - indent
    switch (node.type) {
      case 'doc':
        for (const child of children) await visit(child)
        break
      case 'heading': {
        const heading = numbers.headings[headingIndex++]
        if (!heading) break
        const titlePrefix = headingPrefix(heading)
        const chapter = heading.level === 2, size = chapter ? 16.5 : 13.2
        const runs = titlePrefix ? words(titlePrefix + '  ', size * .89, 'bold', GREEN) : []
        runs.push(...(children.length ? await inline(children, size, width, true) : words(heading.title, size, 'bold')))
        const lines = lineGroup(runs, size, left, width, chapter ? 19 : 12)
        lines[0].bookmark = { level: heading.level, title: [titlePrefix, heading.title].filter(Boolean).join(' ') }
        for (const line of lines) line.keepNext = true
        rows.push(...lines)
        break
      }
      case 'paragraph': {
        const runs = [...words(prefix, BODY, 'bold', GREEN), ...await inline(children, BODY, width)]
        if (runs.length) rows.push(...lineGroup(runs, BODY, left, width, 6))
        break
      }
      case 'mathBlock':
        await displayMath(node, left, width)
        break
      case 'drawingImage':
        await drawing(node, left, width)
        break
      case 'horizontalRule':
        rows.push({ height: 6, gap: 8, paint: (page, y) => rule(page, left, y + 3, width) })
        break
      case 'orderedList':
      case 'bulletList':
        for (const [i, item] of children.entries()) {
          await visit(item, Math.min(150, indent + 13),
            node.type === 'bulletList' ? '•  ' : String((node.attrs?.start ?? 1) + i) + '.  ')
        }
        break
      default:
        for (const [i, child] of children.entries()) {
          await visit(child, Math.min(150, indent + (node.type === 'blockquote' ? 16 : 0)), i ? '' : prefix)
        }
    }
  }

  try {
    await math.prepare()
    const titleLines = lineGroup(words(title, 21, 'bold', INK), 21, LEFT, WIDTH, 0)
    rows.push(...titleLines)
    rows.push({ height: 7, gap: 5, paint: (page, y) => rule(page, LEFT, y + 3, WIDTH, '0.32 0.53 0.44') })
    await visit(draft.content)
    progress?.(t('正在生成 PDF 书签', 'Creating PDF bookmarks', 'PDF-Lesezeichen werden erstellt'))
    await nextFrame()
    const positions = paginate(rows, TOP, BOTTOM)
    const pages: PdfPage[] = []
    const bookmarks: PdfBookmark[] = []
    let lastYield = performance.now()
    for (const [index, row] of rows.entries()) {
      const { page, top } = positions[index]
      const output = pages[page] ??= { content: '', images: {} }
      if (row.bookmark) bookmarks.push({ ...row.bookmark, page, top: Math.max(0, top - 12) })
      row.paint(output, top)
      if (performance.now() - lastYield > 80) {
        await nextFrame()
        lastYield = performance.now()
      }
    }
    let short = ''
    for (const char of title) {
      if (fonts.measure(short + char, 8.5) > WIDTH - 80) { short += '…'; break }
      short += char
    }
    for (const [index, page] of pages.entries()) {
      const pageText = (index + 1) + ' / ' + pages.length
      rule(page, LEFT, PAGE_HEIGHT - 45, WIDTH)
      text(page, short, LEFT, PAGE_HEIGHT - 28, 8.5, 'normal', MUTED)
      text(page, pageText, LEFT + WIDTH - fonts.measure(pageText, 9), PAGE_HEIGHT - 28, 9, 'normal', MUTED)
    }
    const bytes = writer.finish(title, pages, bookmarks, fonts.finish())
    return { bytes, pageCount: pages.length, bookmarkCount: bookmarks.length || 1, fallbackCount }
  } finally { math.dispose() }
}

export function downloadPdf(title: string, bytes: Uint8Array) {
  const blob = new Blob([new Uint8Array(bytes).buffer], { type: 'application/pdf' })
  const link = document.createElement('a')
  link.download = (title.trim() || t('未命名草稿', 'Untitled draft', 'Unbenannter Entwurf')).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').slice(0, 110) + '.pdf'
  link.href = URL.createObjectURL(blob)
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(link.href), 60000)
}
