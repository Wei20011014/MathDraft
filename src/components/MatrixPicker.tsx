import { t } from '../lib/i18n'
import { symbolName } from '../lib/symbolNames'
import { useLanguage } from './LanguageSwitcher'
import { useLayoutEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { defaultSize, isMatrixSize, matrixLatex, MAX_MATRIX_CELLS, type MatrixSize, type MatrixSpec } from '../lib/matrixSize'
import './matrix-picker.css'

export type MatrixRequest = {
  name: string
  spec: MatrixSpec
  accept: (latex: string) => void
  copy?: boolean
}

export function MatrixPicker({ request, close }: { request: MatrixRequest; close: () => void }) {
  const panel = useRef<HTMLDialogElement>(null)
  useLanguage()
  const { spec, accept, copy } = request
  const name = symbolName(request.name)
  const initial = defaultSize(spec)
  const [rows, setRows] = useState(String(initial.rows))
  const [columns, setColumns] = useState(String(initial.columns))
  const [hover, setHover] = useState<MatrixSize>()
  const size = { rows: Number(rows), columns: Number(columns) }
  const valid = isMatrixSize(spec, size)
  const shown = hover ?? (valid ? size : undefined)
  const vector = spec.shape !== 'matrix'

  useLayoutEffect(() => {
    const dialog = panel.current!
    dialog.showModal()
    const first = dialog.querySelector<HTMLInputElement>('input:enabled')!
    first.focus()
    first.select()
    return () => dialog.close()
  }, [])

  function choose(value: MatrixSize) {
    if (!isMatrixSize(spec, value)) return
    const code = matrixLatex(spec, value)
    // Let the browser return focus to the previous math field or symbol
    // library before inserting. The callback may itself close that library.
    panel.current!.close()
    close()
    accept(code)
  }

  return <dialog ref={panel} className="modal matrix-picker" aria-label={name}
    onKeyDown={e => e.stopPropagation()}
    onCancel={e => { e.preventDefault(); e.stopPropagation(); close() }}>
    <div className="modal-header">
      <h2>{name}</h2>
      <button type="button" className="icon-button" aria-label={t('关闭尺寸选择', 'Close size picker', 'Größenauswahl schließen')} onClick={close}><X size={18} /></button>
    </div>
    <div className="matrix-caption">
      <span>{copy ? t('点选尺寸复制 TeX', 'Choose size to copy TeX', 'Größe zum Kopieren wählen') : t('点选尺寸直接插入', 'Choose size to insert', 'Größe zum Einfügen wählen')}</span>
      <strong>{shown ? t(`${shown.rows} 行 × ${shown.columns} 列`, `${shown.rows} × ${shown.columns}`, `${shown.rows} × ${shown.columns}`) : '—'}</strong>
    </div>
    <div className="matrix-grid" role="group" aria-label={t('快速选择尺寸', 'Quick size picker', 'Größe im Raster wählen')} onPointerLeave={() => setHover(undefined)}>
      {Array.from({ length: vector ? 10 : 80 }, (_, i) => {
        const r = spec.shape === 'row' ? 1 : spec.shape === 'column' ? i + 1 : 1 + Math.floor(i / 10)
        const c = spec.shape === 'column' ? 1 : 1 + i % 10
        const selected = shown && r <= shown.rows && c <= shown.columns
        return <button key={i} type="button" tabIndex={-1} aria-label={t(`${r} 行 ${c} 列`, `${r} by ${c}`, `${r} mal ${c}`)}
          className={selected ? 'marked' : ''} onPointerEnter={() => setHover({ rows: r, columns: c })}
          onClick={() => choose({ rows: r, columns: c })}>{vector ? i + 1 : null}</button>
      })}
    </div>
    <form onSubmit={event => { event.preventDefault(); choose(size) }}>
      <div className="matrix-dimensions" onFocus={() => setHover(undefined)}>
        <label>{t('行数', 'Rows', 'Zeilen')}<input aria-label={t('行数', 'Rows', 'Zeilen')} type="number" min="1" step="1" max={MAX_MATRIX_CELLS} required
          disabled={spec.shape === 'row'} value={rows} onChange={event => setRows(event.target.value)} onFocus={e => e.target.select()} /></label>
        <span aria-hidden="true">×</span>
        <label>{t('列数', 'Columns', 'Spalten')}<input aria-label={t('列数', 'Columns', 'Spalten')} type="number" min="1" step="1" max={MAX_MATRIX_CELLS} required
          disabled={spec.shape === 'column'} value={columns} onChange={event => setColumns(event.target.value)} onFocus={e => e.target.select()} /></label>
      </div>
      {valid ? <p>{copy ? t('复制后，在空参数中填写元素。', 'Fill in the empty cells after copying.', 'Nach dem Kopieren die leeren Felder ausfüllen.') : t('也可以手动输入尺寸。插入后按 Tab 逐格填写。', 'Or enter a size. Press Tab to move between cells.', 'Oder Größe eingeben. Mit Tab zum nächsten Feld wechseln.')}</p>
        : <p role="alert">{t(`行列数须为正整数，总格数最多为 ${MAX_MATRIX_CELLS}。`, `Use positive integers, up to ${MAX_MATRIX_CELLS} cells in total.`, `Bitte positive ganze Zahlen eingeben. Maximal ${MAX_MATRIX_CELLS} Felder insgesamt.`)}</p>}
      <div className="modal-actions">
        <button type="button" className="secondary-button" onClick={close}>{t('取消', 'Cancel', 'Abbrechen')}</button>
        <button type="submit" className="primary-button" disabled={!valid}>{copy ? t('复制 TeX', 'Copy TeX', 'TeX kopieren') : vector ? t('插入向量', 'Insert vector', 'Vektor einfügen') : t('插入矩阵', 'Insert matrix', 'Matrix einfügen')}</button>
      </div>
    </form>
  </dialog>
}
