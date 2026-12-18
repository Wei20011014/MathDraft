import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeftRight, Clipboard, CornerDownLeft, RotateCcw } from 'lucide-react'
import { MathfieldElement } from 'mathlive'
import { applyFormulaShortcut, configureMathField } from '../editor/shortcutCommands'
import { t } from '../lib/i18n'
import { extractMatrices, formatMatrix, parseMatrix, resizeMatrix } from '../lib/matrixLatex'
import { MatrixInputError, multiplyMatrices } from '../lib/matrixProduct'
import { MAX_MATRIX_CELLS } from '../lib/matrixSize'
import { matchFormulaShortcut, type ShortcutPreferences } from '../lib/shortcuts'
import './matrix-calculator.css'

type Props = {
  onInsert: (latex: string) => void
  onCopy: (latex: string) => void
  current?: string
  shortcuts: ShortcutPreferences
}
type Table = string[][]
type Pair = [string, string]
const empty = (rows = 2, cols = 2) => formatMatrix(Array.from({ length: rows }, () => Array(cols).fill('')))
function initialPair(current: string): Pair {
  const [a, b] = extractMatrices(current)
  return [a ? formatMatrix(a) : empty(), b ? formatMatrix(b) : empty(a?.[0].length || 2, (a?.[0].length ?? 0) > MAX_MATRIX_CELLS / 2 ? 1 : 2)]
}

// The same editor as the draft. Only external changes (resize, swap, etc.)
// should replace the field's value, otherwise editing would reset the caret.
function MatrixField({ label, value, onInput, shortcuts }: {
  label: string; value: string; onInput?: (value: string) => void; shortcuts?: ShortcutPreferences
}) {
  const host = useRef<HTMLDivElement>(null)
  const field = useRef<MathfieldElement | null>(null)
  const change = useRef(onInput)
  change.current = onInput
  useLayoutEffect(() => {
    const math = new MathfieldElement()
    field.current = math
    math.setAttribute('aria-label', label)
    math.mathVirtualKeyboardPolicy = 'manual'
    if (shortcuts) {
      configureMathField(math)
      math.addEventListener('keydown', event => {
        if (event.isComposing || event.keyCode === 229) return
        const action = matchFormulaShortcut(event, shortcuts, { mode: math.mode })
        if (!action) return
        event.preventDefault()
        event.stopPropagation()
        if (!event.repeat) applyFormulaShortcut(math, action)
      }, { capture: true })
      const sync = () => change.current?.(math.getValue('latex'))
      math.addEventListener('input', sync)
      math.addEventListener('undo-state-change', event => {
        if (['undo', 'redo'].includes(event.detail.type)) sync()
      })
      // Pasting a whole matrix into one placeholder replaces the operand.
      math.addEventListener('paste', event => {
        const text = event.clipboardData?.getData('text/plain')?.trim()
        if (!text) return
        const cells = parseMatrix(text.replace(/^\${1,2}|\${1,2}$/g, '').trim())
        if (!cells) return
        event.preventDefault()
        event.stopImmediatePropagation()
        math.insert(formatMatrix(cells), { format: 'latex', insertionMode: 'replaceAll', selectionMode: 'placeholder' })
        sync()
      }, { capture: true })
    } else {
      math.readOnly = true
      math.tabIndex = -1
    }
    host.current?.append(math)
    return () => { math.remove(); field.current = null }
  }, [label, shortcuts])
  useLayoutEffect(() => {
    const math = field.current
    if (!math || math.getValue('latex') === value) return
    math.setValue(value, { silenceNotifications: true })
    if (shortcuts) {
      math.position = 0
      if (value.includes('\\placeholder')) math.executeCommand('moveToNextPlaceholder')
    }
  }, [value, label, shortcuts])
  return <div ref={host} className="matrix-input" />
}

function Dimension({ label, count, max, update }: {
  label: string; count: number; max: number; update: (count: number) => void
}) {
  // Commit on blur so typing 12 never truncates the matrix to one row.
  return <input key={count} type="number" min={1} max={max} step={1} defaultValue={count} aria-label={label}
    title={label + ' (1–' + max + ')'} onBlur={event => {
      const input = event.currentTarget
      if (input.value && input.validity.valid) update(input.valueAsNumber)
      else input.value = String(count)
    }} onKeyDown={event => {
      if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur() }
    }} />
}

function Operand({ name, value, cells, update, shortcuts }: {
  name: string; value: string; cells: Table | null; update: (value: string) => void; shortcuts: ShortcutPreferences
}) {
  const rows = cells?.length || 2
  const cols = cells?.[0].length || 2
  function resize(m: number, n: number) {
    if (cells && (m !== rows || n !== cols)) update(formatMatrix(resizeMatrix(cells, m, n)))
  }
  return <div className="calculator-operand" data-matrix={name}>
    <div className="matrix-head">
      <strong>{name}</strong>
      {cells && <>
        <Dimension label={name + t(' 行数', ' rows', ' Zeilen')} count={rows} max={Math.floor(MAX_MATRIX_CELLS / cols)} update={m => resize(m, cols)} />
        ×
        <Dimension label={name + t(' 列数', ' columns', ' Spalten')} count={cols} max={Math.floor(MAX_MATRIX_CELLS / rows)} update={n => resize(rows, n)} />
      </>}
      <button className="icon-button" aria-label={t('清空矩阵 ', 'Clear matrix ', 'Matrix leeren ') + name}
        title={t('清空矩阵 ', 'Clear matrix ', 'Matrix leeren ') + name} onClick={() => update(empty(rows, cols))}><RotateCcw size={15} /></button>
    </div>
    <MatrixField label={t('矩阵 ', 'Matrix ', 'Matrix ') + name} value={value} onInput={update} shortcuts={shortcuts} />
  </div>
}

function evaluate(a: Table | null, b: Table | null) {
  if (!a || !b) return { error: t('每个输入区只放一个矩阵。点击重置可恢复空矩阵。', 'Use one matrix per input. Reset to restore an empty matrix.', 'Je Feld eine Matrix eingeben. Zurücksetzen stellt eine leere Matrix wieder her.') }
  if (a[0].length !== b.length) return { error: t(
    `A 的列数（${a[0].length}）必须等于 B 的行数（${b.length}）。`,
    `Columns of A (${a[0].length}) must match rows of B (${b.length}).`,
    `Spaltenzahl von A (${a[0].length}) und Zeilenzahl von B (${b.length}) müssen übereinstimmen.`) }
  try {
    return { latex: formatMatrix(multiplyMatrices(a, b)) }
  } catch (error) {
    const prefix = error instanceof MatrixInputError ? `${error.matrix}[${error.row + 1}, ${error.column + 1}] · ` : ''
    switch (error instanceof Error && error.message) {
      case 'empty': return { hint: t('填完所有格子后自动显示乘积', 'Fill all cells to see the product', 'Nach Eingabe aller Werte erscheint das Produkt') }
      case 'limit': return { error: prefix + t('矩阵最多 1024 格，请检查尺寸和数字大小。', 'Check the number size and the 1,024-cell limit.', 'Zahlengröße und Grenze von 1.024 Zellen prüfen.') }
      case 'zero': return { error: prefix + t('分母不能为零', 'Division by zero', 'Division durch null') }
      default: return { error: prefix + t('请输入有效的实数或复数', 'Enter a real or complex number', 'Eine reelle oder komplexe Zahl eingeben') }
    }
  }
}

export function MatrixCalculator({ current, onInsert, onCopy, shortcuts }: Props) {
  const [[left, right], setPair] = useState<Pair>(() => initialPair(current ?? ''))
  const a = useMemo(() => parseMatrix(left), [left])
  const b = useMemo(() => parseMatrix(right), [right])
  const result = useMemo(() => evaluate(a, b), [a, b])
  const title = t('乘积', 'Product', 'Produkt')
  const swap = t('交换 A 和 B', 'Swap A and B', 'A und B vertauschen')
  return <section className="matrix-calculator">
    <div className="calculator-toolbar">
      <p>{t('逐格输入，例如 ', 'Enter values such as ', 'Werte eingeben, z. B. ')}<code>−2</code>, <code>1/3</code>, <code>1+2i</code>{t('。Tab 跳到下一个空格。', '. Tab moves to the next empty cell.', '. Tab springt zur nächsten freien Zelle.')}</p>
      <button onClick={() => setPair([formatMatrix([['0', '1'], ['1', '0']]), formatMatrix([['0', '-i'], ['i', '0']])])}>{t('泡利矩阵示例', 'Pauli example', 'Pauli-Beispiel')}</button>
      {current && extractMatrices(current).length > 0 && <button onClick={() => setPair(initialPair(current))}>{t('从公式重读', 'Reload from draft', 'Aus Entwurf laden')}</button>}
    </div>
    <div className="calculator-factors">
      <Operand name="A" value={left} cells={a} update={latex => setPair(([, b]) => [latex, b])} shortcuts={shortcuts} />
      <div className="calculator-operation"><span>×</span>
        <button className="icon-button" title={swap} aria-label={swap} onClick={() => setPair([right, left])}><ArrowLeftRight size={17} /></button>
      </div>
      <Operand name="B" value={right} cells={b} update={latex => setPair(([a]) => [a, latex])} shortcuts={shortcuts} />
    </div>
    <div className="calculator-result" role="status" aria-live="polite">
      <div className="matrix-head"><strong>A × B</strong>{a && b && a[0].length === b.length && <span>{a.length} × {b[0].length}</span>}</div>
      {result.latex ? <MatrixField label={title} value={result.latex} /> :
        <p className={result.error ? 'calculator-error' : ''}>{result.error || result.hint}</p>}
    </div>
    <div className="modal-actions">
      <span>{t('分数精确计算，π 和无理根取近似值。', 'Exact fractions. π and irrational roots are approximate.', 'Exakte Brüche. π und irrationale Wurzeln sind Näherungswerte.')}</span>
      <button className="secondary-button calculator-copy" disabled={!result.latex} onClick={() => result.latex && onCopy(result.latex)}><Clipboard size={14} />{t('复制 LaTeX', 'Copy LaTeX', 'LaTeX kopieren')}</button>
      <button className="secondary-button calculator-equation" disabled={!result.latex} onClick={() => {
        if (result.latex && a && b) onInsert(formatMatrix(a) + '\\times ' + formatMatrix(b) + '=' + result.latex)
      }}>{t('插入完整算式', 'Insert equation', 'Gleichung einfügen')}</button>
      <button className="primary-button calculator-insert" disabled={!result.latex} onClick={() => result.latex && onInsert(result.latex)}><CornerDownLeft size={15} />{t('插入乘积', 'Insert product', 'Produkt einfügen')}</button>
    </div>
  </section>
}
