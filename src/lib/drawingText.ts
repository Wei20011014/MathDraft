import { t } from './i18n.ts'
import type { JSONContent } from '@tiptap/core'
import { previewAlignBody } from './alignment.ts'
import { drawingFont } from './drawing.ts'
import { drawingFormula } from './drawingFormula.ts'
import type { DrawingMath } from './drawingMath.ts'
import { textTokens, wrapWords } from './pdfLayout.ts'

// First measure at a fixed resolution, independent of the current canvas zoom.
// The final label is sized in em, so resizing it never reflows a paragraph.
const EM = 80
const WRAP = 30 * EM
const MAX_PIXELS = 4_000_000
type LabelImage = { canvas: HTMLCanvasElement; width: number; height: number }
type Run = {
  width: number; above: number; below: number
  text?: string; font?: string; strike?: boolean
  left?: number; right?: number
  image?: HTMLCanvasElement; inset?: number
}
type Line = { runs: Run[]; width: number; baseline: number; display: boolean }

function formulaSource(node: JSONContent) {
  let source = String(node.attrs?.latex ?? '')
  if (node.type === 'mathBlock') {
    // Keep numbering in the original document. Let MathLive lay out the
    // entire aligned array so the alignment columns span all of its rows.
    source = previewAlignBody(source.replace(/\\tag\*?\s*\{(?:[^{}]|\{[^{}]*\})*\}/g, ''))
  }
  const latex = drawingFormula(source)
  if (!latex) throw new Error(t('请填写公式，或移除空的公式框', 'Fill in or remove the empty formula.', 'Fülle das leere Formelfeld aus oder entferne es.'))
  return latex
}

function isBlank(node: JSONContent) {
  return node.type === 'paragraph' && !node.content?.some(n => n.type === 'mathInline' || n.text?.trim())
}

/** Render the same editable paragraph and math nodes used by the notebook. */
export class DrawingText {
  private readonly math: DrawingMath
  private readonly measure = document.createElement('canvas').getContext('2d')!
  private readonly images = new Map<string, LabelImage>()
  private pixels = 0

  constructor(math: DrawingMath) {
    this.math = math
  }

  render(content: JSONContent, color: string): LabelImage {
    const key = color + JSON.stringify(content)
    const cached = this.images.get(key)
    if (cached) {
      this.images.delete(key)
      this.images.set(key, cached)
      return cached
    }
    // The editor keeps empty paragraphs beside a block for caret navigation.
    // Keep intentional blank lines between nonempty paragraphs.
    const blocks = [...(content.content ?? [])]
    while (blocks.length && isBlank(blocks[0])) blocks.shift()
    while (blocks.length && isBlank(blocks.at(-1)!)) blocks.pop()
    if (!blocks.length) throw new Error(t('请输入文字或公式', 'Enter text or a formula.', 'Gib Text oder eine Formel ein.'))
    if (blocks.length === 1 && blocks[0].type === 'mathBlock') {
      // Reopening an existing formula-only label must not change its bounds.
      return this.math.render(formulaSource(blocks[0]), color)
    }

    // Wrapping a paragraph retains its formula canvases until the entire
    // label has been painted, even if DrawingMath has already evicted them.
    const sources = new Set<HTMLCanvasElement>()
    let remainingPixels = 4 * MAX_PIXELS
    const formula = (node: JSONContent) => {
      const run = this.mathRun(node, color)
      if (!sources.has(run.image)) {
        sources.add(run.image)
        remainingPixels -= run.image.width * run.image.height
        if (remainingPixels < 0) throw new Error(t('标注中的公式过多，请拆成多个文字框', 'Too many formulas in this label. Use multiple text boxes.', 'Die Beschriftung enthält zu viele Formeln. Teile sie auf mehrere Textfelder auf.'))
      }
      return run
    }

    const lines: Line[] = []
    let width = 0, bottom = 0, left = 0, right = 0
    function addLine(runs: Run[], display: boolean) {
      let above = display ? 0 : .92 * EM
      let below = display ? 0 : .28 * EM
      let length = 0
      for (const run of runs) {
        above = Math.max(above, run.above)
        below = Math.max(below, run.below)
        length += run.width
      }
      // One alphabetic baseline per line. A tall fraction increases the
      // line's extents without moving the neighboring text off this baseline.
      const previous = lines.at(-1)
      const gap = previous ? (display || previous.display ? .46 : .23) * EM : 0
      let baseline = bottom + gap + above
      if (previous && !previous.display && !display) {
        baseline = Math.max(baseline, previous.baseline + 1.75 * EM)
      }
      lines.push({ runs, width: length, baseline, display })
      bottom = baseline + below
      width = Math.max(width, length)
      left = Math.max(left, runs[0]?.left ?? 0)
      right = Math.max(right, runs.at(-1)?.right ?? 0)
      if (bottom > 60 * EM || width > 100 * EM) throw new Error(t('内容超出画纸，请拆成多个文字框', 'This label extends beyond the canvas. Use multiple text boxes.', 'Die Beschriftung ragt über die Zeichenfläche hinaus. Teile sie auf mehrere Textfelder auf.'))
    }
    for (const block of blocks) {
      if (block.type === 'mathBlock') {
        addLine([formula(block)], true)
      } else if (block.type === 'paragraph') {
        const words: Run[] = []
        for (const node of block.content ?? []) {
          if (node.type === 'mathInline') words.push(formula(node))
          else this.textRuns(node, words)
        }
        for (const line of wrapWords(words, WRAP)) addLine(line, false)
        if (words.at(-1)?.text === '\n') addLine([], false)
      } else throw new Error(t('文字框支持正文、行内公式和多行推导', 'Text boxes support text, inline math and multiline formulas.', 'Textfelder unterstützen Text, Inline-Formeln und mehrzeilige Formeln.'))
    }

    const canvas = document.createElement('canvas')
    const w = Math.ceil(width + left + right + 4), h = Math.ceil(bottom + 4)
    const scale = Math.min(1, 4096 / w, 4096 / h, Math.sqrt(MAX_PIXELS / (w * h)))
    canvas.width = Math.ceil(w * scale)
    canvas.height = Math.ceil(h * scale)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error(t('无法绘制文字框，请缩短内容后再试', 'Cannot render this text box. Shorten the label and try again.', 'Das Textfeld kann nicht angezeigt werden. Kürze die Beschriftung und versuche es erneut.'))
    ctx.scale(canvas.width / w, canvas.height / h)
    ctx.fillStyle = color
    ctx.textBaseline = 'alphabetic'
    ctx.imageSmoothingQuality = 'high'
    for (const line of lines) {
      let x = 2 + left + (line.display ? (width - line.width) / 2 : 0)
      const y = 2 + line.baseline
      for (const run of line.runs) {
        if (run.image) {
          const inset = run.inset ?? 0
          ctx.drawImage(run.image, x + inset, y - run.above, run.width - 2 * inset, run.above + run.below)
        } else if (run.text && run.font) {
          ctx.font = run.font
          ctx.fillText(run.text, x, y)
        }
        if (run.strike) ctx.fillRect(x, y - .32 * EM, run.width, .055 * EM)
        x += run.width
      }
    }

    const result = { canvas, width: w / EM, height: h / EM }
    this.images.set(key, result)
    this.pixels += canvas.width * canvas.height
    while (this.images.size > 64 || this.pixels > 2 * MAX_PIXELS) {
      const [old, image] = this.images.entries().next().value!
      this.images.delete(old)
      this.pixels -= image.canvas.width * image.canvas.height
    }
    return result
  }

  private mathRun(node: JSONContent, color: string) {
    const display = node.type === 'mathBlock'
    const image = this.math.render(formulaSource(node), color, display)
    const size = EM * (display ? 1.2 : 1.08)
    const inset = display ? 0 : EM * .18
    return {
      image: image.canvas, inset, width: image.width * size + 2 * inset,
      above: image.baseline * size, below: (image.height - image.baseline) * size,
      strike: node.marks?.some(mark => mark.type === 'strike'),
    }
  }

  private textRuns(node: JSONContent, runs: Run[]) {
    const marks = node.marks?.map(mark => mark.type) ?? []
    const font = (marks.includes('italic') ? 'italic ' : '') +
      (marks.includes('bold') ? 'bold ' : '') + drawingFont(EM)
    const strike = marks.includes('strike')
    const ctx = this.measure
    ctx.font = font
    function add(text: string) {
      const m = ctx.measureText(text)
      if (m.width > WRAP && Array.from(text).length > 1) {
        for (const ch of text) add(ch)
        return
      }
      runs.push({
        text, font, strike, width: m.width,
        above: m.actualBoundingBoxAscent, below: m.actualBoundingBoxDescent,
        left: m.actualBoundingBoxLeft, right: m.actualBoundingBoxRight - m.width,
      })
    }
    const text = node.type === 'hardBreak' ? '\n' : node.text ?? ''
    for (const word of textTokens(text)) {
      const start = !runs.length || runs.at(-1)?.text === '\n'
      add(start && /^[ \t]+$/.test(word) ? word.replace(/ /g, '\u00a0') : word)
    }
  }

  dispose() {
    this.images.clear()
    this.pixels = 0
  }
}
