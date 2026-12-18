import { t } from './i18n.ts'
import { validateLatex } from 'mathlive'
import { isDrawingLatex, MAX_DRAWING_LATEX } from './drawing'
import { FormulaRenderError, PdfMath } from './pdfMath'

type FormulaImage = { canvas: HTMLCanvasElement; width: number; height: number; baseline: number }
const MAX_IMAGES = 128
const MAX_PIXELS = 12_000_000

// MathLive tolerates open groups and unfilled placeholders while typing.
// Check these before saving. Escaped braces and comments are literal.
function checkGroups(source: string) {
  let depth = 0
  for (const [token] of source.matchAll(/\\(?:[A-Za-z@]+|[\s\S])|%[^\n]*|[{}]/g)) {
    if (token === '\\placeholder') throw new Error(t('请填完公式中的占位符', 'Fill in all formula placeholders.', 'Fülle alle Platzhalter in der Formel aus.'))
    if (token === '{') depth++
    if (token === '}' && --depth < 0) break
  }
  if (depth !== 0) throw new Error(t('请检查公式中的花括号是否配对', 'Check that all braces in the formula are paired.', 'Prüfe die geschweiften Klammern in der Formel.'))
}

function colorInk(canvas: HTMLCanvasElement, color: string) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  const { width, height } = canvas
  const pixels = ctx.getImageData(0, 0, width, height).data
  let index = 3
  while (index < pixels.length && !pixels[index]) index += 4
  if (index >= pixels.length) throw new FormulaRenderError(t('请输入可见的数学公式', 'Enter a formula with visible symbols.', 'Gib eine Formel mit sichtbaren Zeichen ein.'))
  // Recolor the whole alpha mask, including fraction bars and SVG accents.
  // The drawing paper and any shapes underneath must stay visible.
  ctx.resetTransform()
  ctx.globalCompositeOperation = 'source-in'
  ctx.fillStyle = color
  ctx.fillRect(0, 0, width, height)
  ctx.globalCompositeOperation = 'source-over'
}

/** One cache per open pad. Em dimensions stay constant across zoom, drag
 * and resizing. Only the LaTeX and dimensions need to survive in a draft. */
export class DrawingMath {
  private readonly math = new PdfMath()
  private readonly images = new Map<string, FormulaImage>()
  private pixels = 0

  async prepare() {
    try { await this.math.prepare() }
    catch { throw new Error(t('数学字体加载失败，请重新打开画板', 'Math fonts failed to load. Reopen the drawing pad.', 'Die Mathematikschriften konnten nicht geladen werden. Öffne das Zeichenbrett erneut.')) }
  }

  render(latex: string, color: string, display = true): FormulaImage {
    const source = latex.trim().replace(/\r\n?/g, '\n')
    if (!source) throw new Error(t('请输入数学公式', 'Enter a formula.', 'Gib eine Formel ein.'))
    if (source.length > MAX_DRAWING_LATEX) throw new Error(t(`公式最多可输入 ${MAX_DRAWING_LATEX} 个字符`, `Formulas are limited to ${MAX_DRAWING_LATEX} characters.`, `Eine Formel darf höchstens ${MAX_DRAWING_LATEX} Zeichen enthalten.`))
    if (!isDrawingLatex(source)) throw new Error(t('公式中含有无效字符', 'The formula contains invalid characters.', 'Die Formel enthält ungültige Zeichen.'))
    if (!/^#[a-f\d]{6}$/i.test(color)) throw new Error(t('请选择有效的公式颜色', 'Choose a valid formula color.', 'Wähle eine gültige Formelfarbe.'))
    // Text-style fractions/limits and display-style ones have different metrics.
    const key = (display ? 'D' : 'I') + color.toLowerCase() + source
    const hit = this.images.get(key)
    if (hit) {
      this.images.delete(key)
      this.images.set(key, hit)
      return hit
    }

    checkGroups(source)
    let image: FormulaImage
    try {
      if (validateLatex(source).length) throw new FormulaRenderError(t('请检查公式中的 LaTeX 命令', 'Check the LaTeX commands in your formula.', 'Prüfe die LaTeX-Befehle in der Formel.'))
      image = this.math.renderPrepared(source, display)
      colorInk(image.canvas, color)
    } catch (error) {
      if (error instanceof FormulaRenderError) throw error
      throw new Error(t('无法绘制公式，请检查 LaTeX 源码', 'Cannot render this formula. Check the LaTeX source.', 'Die Formel kann nicht angezeigt werden. Prüfe den LaTeX-Code.'))
    }

    this.images.set(key, image)
    this.pixels += image.canvas.width * image.canvas.height
    while (this.images.size > MAX_IMAGES || this.pixels > MAX_PIXELS) {
      const [oldest, { canvas }] = this.images.entries().next().value!
      this.images.delete(oldest)
      this.pixels -= canvas.width * canvas.height
    }
    return image
  }

  dispose() {
    this.math.dispose()
    this.images.clear()
    this.pixels = 0
  }
}
