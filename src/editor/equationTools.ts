import type { Editor } from '@tiptap/core'
import { NodeSelection } from '@tiptap/pm/state'
import type { MathfieldElement } from 'mathlive'
import { enterAlignmentCell, isMathNode, mathKind, type MathRuntime } from './MathNodes'
import { applyMathFormat } from './formulaFormat'
import { t } from '../lib/i18n.ts'
import { normalizeMathInput } from '../lib/latex'
import { normalizeMathLiveLatex } from '../lib/mathlive-latex'
import { formatAlignBody, hasAlignmentPoint, layoutAlignment, previewAlignBody, splitAlignmentColumns, splitAlignmentRows, type FormulaAlignment } from '../lib/alignment'

type Notice = (message: string, warning?: boolean) => void
const commit = (field: MathfieldElement) => field.dispatchEvent(new Event('input', { bubbles: true }))

export async function runEquationTool(editor: Editor, runtime: MathRuntime, command: string, notify: Notice) {
  const { selection, doc } = editor.state
  if (runtime.readOnly || !(selection instanceof NodeSelection)) return
  const pos = selection.from
  const node = doc.nodeAt(pos)
  if (!isMathNode(node)) return
  const view = [...runtime.views].find(item => item.getPos() === pos)
  if (!view?.field.isConnected) return
  const { field } = view
  const kind = mathKind(node)
  const source = String(node.attrs.latex ?? '')
  if (document.activeElement !== field) field.focus()

  if (command === 'undo' || command === 'redo') {
    field.executeCommand(command)
    return
  }
  if (command.startsWith('align-') && kind !== 'inline') {
    const alignment = command.slice(6) as FormulaAlignment
    const multi = kind === 'align' && splitAlignmentRows(source).some(row => splitAlignmentColumns(row).length > 2)
    if (multi && alignment === 'equals') {
      notify(t('这条推导有多组对齐点，已保留原分列。请在源码中调整 &。', 'Several alignment points were found. Columns are unchanged. Adjust & in the source.', 'Mehrere Ausrichtungspunkte gefunden. Die Spalten bleiben unverändert. Passe & im Quelltext an.'))
      return
    }
    const body = kind === 'align' || alignment === 'equals' ? layoutAlignment(source, alignment) : source
    const latex = body === source ? source : formatAlignBody(body)
    const nextKind = alignment === 'equals' ? 'align' : kind
    const previousPosition = field.position
    const tr = editor.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, kind: nextKind, alignment, latex })
    editor.view.dispatch(tr.setSelection(NodeSelection.create(tr.doc, pos)))
    if (latex !== source && field.isConnected) {
      // Reassigning the native array changes a few offsets. Stay inside its
      // current outer cells so the next typed character isn't lost.
      field.position = Math.min(previousPosition, field.lastOffset)
      enterAlignmentCell(field, undefined, false)
    }
    if (alignment === 'equals' && !hasAlignmentPoint(latex)) notify(t('在各行输入等号即可对齐', 'Enter an equals sign in each row to align them.', 'Gib in jeder Zeile ein Gleichheitszeichen ein, um die Zeilen auszurichten.'))
    return
  }
  if (command === 'clear') {
    if (!source.trim()) return
    if (kind === 'align') {
      field.insert('\\begin{align}\\end{align}', { mode: 'math', format: 'latex', insertionMode: 'replaceAll', selectionMode: 'after' })
      enterAlignmentCell(field, 'start')
    } else {
      field.executeCommand('selectAll')
      field.executeCommand('deleteBackward')
    }
    commit(field)
    return
  }
  if (command === 'copy' || command === 'cut' || command === 'paste') {
    const saved = JSON.stringify(field.selection)
    const unchanged = () => field.isConnected && !runtime.readOnly && runtime.active === view &&
      editor.state.doc.nodeAt(pos) === node && JSON.stringify(field.selection) === saved
    if (command === 'paste') {
      let text: string
      try { text = await navigator.clipboard.readText() }
      catch { notify(t('无法读取剪贴板，请在公式中按 Ctrl 或 ⌘ + V', 'Cannot read the clipboard. Press Ctrl+V or ⌘V in the formula.', 'Zwischenablage nicht lesbar. Drücke Strg+V oder ⌘V in der Formel.'), true); return }
      if (!text.trim() || !unchanged()) return
      const input = normalizeMathInput(text, kind)
      const block = input.kind === 'align' && (/^\\begin\{align/.test(text.trim()) ||
        splitAlignmentRows(input.latex).length > 1 || splitAlignmentColumns(input.latex).length > 1)
      const latex = block ? `\\begin{aligned}${previewAlignBody(input.latex)}\\end{aligned}` : input.latex
      enterAlignmentCell(field, undefined, false)
      field.insert(latex, { mode: 'math', format: 'latex', insertionMode: 'replaceSelection', selectionMode: 'placeholder' })
      commit(field)
      return
    }
    if (command === 'cut' && field.selectionIsCollapsed) {
      notify(t('请先选中要剪切的公式内容', 'Select the part of the formula to cut.', 'Wähle den auszuschneidenden Teil der Formel aus.'))
      return
    }
    const text = field.selectionIsCollapsed ? source : normalizeMathLiveLatex(field.getValue(field.selection, 'latex'))
    if (!text.trim()) { notify(t('请先输入公式', 'Enter a formula first.', 'Gib zuerst eine Formel ein.')); return }
    try { await navigator.clipboard.writeText(text) }
    catch { notify(t('无法写入剪贴板，请使用键盘快捷键', 'Cannot write to the clipboard. Use the keyboard shortcut.', 'Zugriff auf die Zwischenablage fehlgeschlagen. Verwende das Tastenkürzel.'), true); return }
    if (command === 'cut' && unchanged()) {
      field.executeCommand('deleteBackward')
      commit(field)
      notify(t('已剪切公式选区', 'Selection cut', 'Auswahl ausgeschnitten'))
    } else notify(t('已复制公式代码', 'LaTeX copied', 'LaTeX kopiert'))
    return
  }
  if (!applyMathFormat(field, command)) notify(t('请先选中要调整的数学符号', 'Select the symbols to format.', 'Wähle die zu formatierenden Symbole aus.'))
}
