import { Node as TiptapNode, mergeAttributes, type Editor } from '@tiptap/core'
import { NodeSelection, TextSelection } from '@tiptap/pm/state'
import { isEmptyMathPrompt } from './mathDraftStart'
import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import type { Decoration, NodeView } from '@tiptap/pm/view'
import { MathfieldElement } from 'mathlive'
import { formatAlignBody, previewAlignBody, splitAlignmentColumns, splitAlignmentRows, hasAlignmentPoint, layoutAlignment, type FormulaAlignment } from '../lib/alignment'
import { mergeAlignmentRow } from '../lib/alignment-edit'
import { normalizeMathLiveLatex } from '../lib/mathlive-latex'
import { configureMathField } from './shortcutCommands'
import { t } from '../lib/i18n.ts'
import './commandCandidates.css'

export type MathKind = 'inline' | 'display' | 'align'
export type MathSelection = { pos: number; latex: string; kind: MathKind; alignment?: FormulaAlignment }

function formulaAlignment(node: ProseMirrorNode): FormulaAlignment {
  const alignment = node.attrs.alignment
  if (alignment === 'center' || alignment === 'right' || alignment === 'left' || alignment === 'equals') return alignment
  return mathKind(node) === 'align' && hasAlignmentPoint(node.attrs.latex ?? '') ? 'equals' : 'left'
}

// MathLive's root align array normally right-justifies its first column.
// Override only this outer column for free-standing lines; leave nested
// matrices, explicit & pairs and the formula model untouched.
function installEquationLayout(field: MathfieldElement) {
  const root = field.shadowRoot
  if (!root || root.querySelector('style[data-equation-layout]')) return
  const style = document.createElement('style')
  style.setAttribute('data-equation-layout', '')
  style.textContent = `
    :host([data-equation-layout]) .ML__latex:has(.ML__align_environment) {
      text-align: var(--equation-align, left);
    }
    :host([data-plain-rows]) .ML__latex > .ML__align_environment > .col-align-r > .ML__vlist-t,
    :host([data-plain-rows]) .ML__latex > .ML__base > .ML__align_environment > .col-align-r > .ML__vlist-t {
      text-align: var(--equation-align, left);
    }
  `
  root.appendChild(style)
}

export interface MathViewRegistration {
  field: MathfieldElement
  refreshLanguage: () => void
  getPos: () => number | undefined
  select: () => void
  exit: () => void
}

export interface MathRuntime {
  active: MathViewRegistration | null
  views: Set<MathViewRegistration>
  readOnly: boolean
  onSelect: (selection: MathSelection | null) => void
  onShortcut?: (event: KeyboardEvent, field: MathfieldElement) => boolean
}

export function mathKind(node: ProseMirrorNode): MathKind {
  return node.type.name === 'mathInline' ? 'inline' : node.attrs.kind === 'align' ? 'align' : 'display'
}

export function mathSelection(node: ProseMirrorNode, pos: number): MathSelection {
  const kind = mathKind(node)
  const source = String(node.attrs.latex ?? '')
  return { pos, kind, latex: kind === 'align' ? formatAlignBody(source) : source, alignment: formulaAlignment(node) }
}

export function isMathNode(node: ProseMirrorNode | null | undefined): node is ProseMirrorNode {
  return node?.type.name === 'mathInline' || node?.type.name === 'mathBlock'
}

function displayLatex(latex: string, kind: MathKind): string {
  return kind === 'align' ? `\\begin{align}${previewAlignBody(latex)}\\end{align}` : latex
}

function storedLatex(latex: string, kind: MathKind): string {
  latex = normalizeMathLiveLatex(latex)
  if (kind !== 'align') return latex
  const body = latex.replace(/^\s*\\begin\{(?:aligned|align\*?)\}/, '').replace(/\\end\{(?:aligned|align\*?)\}\s*$/, '')
  // A native align model always serializes two columns. Discard its empty
  // padding cell in plain lines, without touching any nested separators.
  return formatAlignBody(hasAlignmentPoint(body) ? body : layoutAlignment(body, 'left'))
}

/**
 * Use only public MathLive offsets/depth and navigation commands to stay inside
 * the outer alignment cell. A position after the final array atom is outside it.
 */
export function enterAlignmentCell(field: MathfieldElement, edge?: 'start' | 'end', exitNested = true): boolean {
  const environment = field.getValue('latex').match(/^\s*\\begin\{(align\*?|aligned)\}/)?.[1]
  if (!environment) return false
  const outer = field.getElementInfo(field.lastOffset)
  // Native align is the model root, so its cell atoms are depth 0 and the
  // root itself is not in the offset list. Legacy aligned is a nested array.
  const cellDepth = environment === 'align' ? 0 : (outer?.depth ?? 0) + 1
  if (edge) field.position = edge === 'start' ? 0 : field.lastOffset
  let depth = field.getElementInfo(field.position)?.depth
  if (!exitNested && !edge && depth !== undefined && depth >= cellDepth) return true
  if (depth !== undefined && depth < cellDepth) {
    const forward = edge === 'start' || field.position === 0
    for (let offset = forward ? 0 : field.lastOffset - 1; forward ? offset < field.lastOffset : offset >= 0; offset += forward ? 1 : -1) {
      if (field.getElementInfo(offset)?.depth === cellDepth) {
        field.position = offset
        return true
      }
    }
    return false
  }
  // Exit nested fractions/matrices without stepping past the outer aligned row.
  for (let count = 0; count < 64 && depth !== undefined && depth > cellDepth; count++) {
    const previous = field.position
    if (!field.executeCommand('moveAfterParent') || field.position === previous) break
    depth = field.getElementInfo(field.position)?.depth
  }
  return depth === cellDepth
}

/** Atom node view: ProseMirror owns the document; MathLive owns the formula caret. */
class MathView implements NodeView {
  dom: HTMLElement
  private field: MathfieldElement
  private node: ProseMirrorNode
  private registration: MathViewRegistration
  private abort = new AbortController()
  private previewValue: string
  private visualValue = ''
  private committingInput = false
  private badge: HTMLElement | null = null
  private numbers: HTMLElement | null = null
  private composing = false

  constructor(node: ProseMirrorNode, private editor: Editor, private getPos: () => number | undefined, private runtime: MathRuntime, decorations: readonly Decoration[]) {
    this.node = node
    const inline = node.type.name === 'mathInline'
    this.dom = document.createElement(inline ? 'span' : 'div')
    this.dom.contentEditable = 'false'
    this.dom.dataset.testid = inline ? 'inline-math' : 'block-math'
    this.field = new MathfieldElement()
    configureMathField(this.field)
    this.field.setAttribute('data-testid', 'mathfield')
    this.field.readOnly = runtime.readOnly
    this.field.onExport = (_field, latex) => {
      const kind = mathKind(this.node)
      const body = storedLatex(latex, kind)
      if (kind === 'inline') return `$${body}$`
      if (kind === 'align') return `\\begin{align}\n${body}\n\\end{align}`
      return `$$\n${body}\n$$`
    }
    this.previewValue = displayLatex(String(node.attrs.latex ?? ''), mathKind(node))
    this.field.value = this.previewValue
    this.visualValue = this.field.getValue('latex')
    this.dom.appendChild(this.field)

    if (!inline) {
      this.badge = document.createElement('span')
      this.badge.className = 'math-node-kind'
      this.badge.setAttribute('aria-hidden', 'true')
      this.dom.appendChild(this.badge)
      this.numbers = document.createElement('span')
      this.numbers.className = 'math-equation-numbers'
      this.dom.appendChild(this.numbers)
    }
    this.refreshLanguage()
    this.refreshAttributes()

    this.updateNumbers(decorations)
    this.registration = {
      field: this.field, getPos, select: () => this.reportSelection(), exit: () => this.leaveFormula('forward'),
      refreshLanguage: () => this.refreshLanguage(),
    }
    runtime.views.add(this.registration)

    const options = { signal: this.abort.signal }
    this.field.addEventListener('mount', () => {
      if (!inline) installEquationLayout(this.field)
      this.field.readOnly = this.runtime.readOnly
      this.visualValue = this.field.getValue('latex')
    }, options)
    this.field.addEventListener('focus', () => {
      runtime.active = this.registration
      // Focusing a parsed preview must not write its normalized form over source.
      this.visualValue = this.field.getValue('latex')
      this.dom.classList.add('math-node-focused')
      const pos = this.getPos()
      if (pos !== undefined && !(editor.state.selection instanceof NodeSelection && editor.state.selection.from === pos)) {
        editor.view.dispatch(editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, pos)))
      }
      this.reportSelection()
    }, options)
    this.field.addEventListener('blur', () => this.dom.classList.remove('math-node-focused'), options)
    this.field.addEventListener('input', () => this.commitInput(), options)
    this.field.addEventListener('undo-state-change', (event) => {
      const type = (event as CustomEvent<{ type: string }>).detail?.type
      if (type === 'undo' || type === 'redo') this.commitInput()
    }, options)
    this.field.addEventListener('selection-change', () => {
      if (document.activeElement === this.field) this.reportSelection()
    }, options)
    this.field.addEventListener('compositionstart', () => { this.composing = true }, options)
    this.field.addEventListener('compositionend', () => { this.composing = false }, options)
    this.field.addEventListener('keydown', (event) => {
      // Enter/Space used to confirm an IME candidate must never add a math row.
      if (this.composing || event.isComposing || event.keyCode === 229) return
      if (!this.runtime.readOnly && this.runtime.onShortcut?.(event, this.field)) return
      if (event.key === '=' && this.node.attrs.alignment === 'equals' && this.field.mode === 'math' &&
          !this.runtime.readOnly && this.field.selectionIsCollapsed && !event.ctrlKey && !event.metaKey && !event.altKey) {
        const grid = this.alignmentGrid(previewAlignBody(storedLatex(this.field.getValue('latex'), 'align')))
        const target = grid?.starts.indexOf(this.field.position + 1) ?? -1
        if (grid && grid.columns === 2 && target > 0 && target % 2 === 1) {
          const cells = splitAlignmentColumns(grid.rows[Math.floor(target / 2)])
          if (!cells[1]?.trim()) this.field.position = grid.starts[target]
        }
      }
      if (event.key === 'Backspace' && !event.ctrlKey && !event.metaKey && !event.altKey && this.backspaceDerivationRow()) {
        event.preventDefault()
        event.stopPropagation()
        return
      }
      if (event.key === 'Enter' && this.node.isBlock && this.field.mode === 'math' && !this.runtime.readOnly && !event.ctrlKey && !event.metaKey && !event.altKey) {
        event.preventDefault()
        event.stopPropagation()
        this.addDerivationRow()
        return
      }
      if (mathKind(this.node) === 'align' && this.field.mode === 'math' && this.field.selectionIsCollapsed && event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
        // Home/End can place the caret beside the outer array. Keep ordinary
        // typing inside its cells while preserving nested selections/carets.
        enterAlignmentCell(this.field, undefined, false)
      }
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        this.leaveFormula('forward')
      }
    }, { ...options, capture: true })
    const leave = (event: Event) => {
      const direction = (event as CustomEvent<{ direction: string }>).detail?.direction
      event.preventDefault()
      this.leaveFormula(direction === 'backward' || direction === 'upward' ? 'backward' : 'forward')
    }
    this.field.addEventListener('move-out', leave, options)
    this.field.addEventListener('focus-out', leave, options)

    this.dom.addEventListener('mousedown', (event) => {
      if (event.target === this.dom || event.target === this.badge) {
        event.preventDefault()
        this.field.focus()
      }
    }, options)
  }

  private reportSelection() {
    const pos = this.getPos()
    if (pos !== undefined) this.runtime.onSelect(mathSelection(this.node, pos))
  }

  private addDerivationRow() {
    const pos = this.getPos()
    if (pos === undefined || this.runtime.readOnly) return
    if (mathKind(this.node) === 'display') {
      // Legacy $$ formulas remain readable; their first Enter starts a derivation.
      this.editor.view.dispatch(this.editor.state.tr.setNodeMarkup(pos, undefined, {
        ...this.node.attrs, kind: 'align', latex: formatAlignBody(String(this.node.attrs.latex ?? '')),
      }))
      enterAlignmentCell(this.field, 'end')
    } else enterAlignmentCell(this.field)
    // insert('\\\\') uses the same public row operation and records the post-edit
    // snapshot. executeCommand('addRowAfter') alone only snapshots the old state.
    this.field.insert('\\\\', { mode: 'math', format: 'latex' })
    // Native multiline insertion places the caret at this cell's start. The
    // navigation command ends undo coalescing so consecutive Enter presses undo
    // separately, before we move to the first cell of the new row.
    this.field.executeCommand('moveToGroupStart')
    // Enter after an alignment mark can inherit the right-hand cell of the
    // previous line. New lines must begin in the first cell of their own row.
    const grid = this.alignmentGrid(previewAlignBody(storedLatex(this.field.getValue('latex'), 'align')))
    if (grid) {
      const index = grid.starts.indexOf(this.field.position)
      if (index >= 0) this.field.position = grid.starts[index - index % grid.columns]
    }
    this.commitInput()
    HTMLElement.prototype.focus.call(this.field, { preventScroll: true })
    this.field.focus()
  }

  private alignmentGrid(body: string) {
    const rows = splitAlignmentRows(body)
    const columns = Math.max(2, ...rows.map(row => splitAlignmentColumns(row).length))
    const starts: number[] = []
    // Every native align cell has a depth-0 empty first sentinel. Nested
    // matrices/fractions are deeper and never become row/column boundaries.
    for (let offset = 0; offset <= this.field.lastOffset; offset++) {
      const info = this.field.getElementInfo(offset)
      if (info?.depth === 0 && info.latex === '') starts.push(offset)
    }
    // Be conservative for unsupported structures rather than guessing a row.
    if (starts.length !== rows.length * columns) return null
    return { rows, columns, starts }
  }

  private backspaceDerivationRow(): boolean {
    if (this.runtime.readOnly || mathKind(this.node) !== 'align' || this.field.mode !== 'math' || !this.field.selectionIsCollapsed) return false
    const offset = this.field.position
    if (this.field.getElementInfo(offset)?.depth !== 0) return false
    const source = this.field.getValue('latex')
    if (!/^\s*\\begin\{align\}/.test(source)) return false
    const body = previewAlignBody(storedLatex(source, 'align'))
    const grid = this.alignmentGrid(body)
    if (!grid) return false
    let cell = -1
    for (let index = 0; index < grid.starts.length; index++) {
      if (grid.starts[index] <= offset) cell = index
      else break
    }
    if (cell < 0) return false
    const row = Math.floor(cell / grid.columns)
    const column = cell % grid.columns
    const rowColumns = splitAlignmentColumns(grid.rows[row])
    const emptyRow = rowColumns.every(value => !value.trim())
    if (offset !== grid.starts[cell] && !emptyRow) return false
    if (rowColumns.slice(0, column).some(value => value.trim())) {
      // A column boundary (e.g. immediately before '=') is not a logical row
      // start when an earlier column has content. Cross that boundary first.
      this.field.position = grid.starts[cell] - 1
      this.field.executeCommand('moveAfterParent')
      HTMLElement.prototype.focus.call(this.field, { preventScroll: true })
      this.field.focus()
      return true
    }
    // The first row has no predecessor; keep the formula intact at its boundary.
    if (row === 0) return true

    const previousCell = (row - 1) * grid.columns + column
    const previousStart = grid.starts[previousCell]
    const previousEnd = (grid.starts[previousCell + 1] ?? this.field.lastOffset + 1) - 1
    const previousLength = previousEnd - previousStart
    const merged = mergeAlignmentRow(body, row)
    if (merged === null) return false

    // Native deleteRow rejects any align row with >1 cell. Rebuild only this
    // row boundary, keeping every column, using public insert for a post-edit
    // history snapshot; removeRow/deleteRange would discard other columns.
    this.field.executeCommand('moveToGroupStart')
    this.field.insert(displayLatex(merged, 'align'), {
      mode: 'math', format: 'latex', insertionMode: 'replaceAll', selectionMode: 'after',
    })
    const nextGrid = this.alignmentGrid(previewAlignBody(storedLatex(this.field.getValue('latex'), 'align')))
    if (nextGrid) {
      const nextCell = (row - 1) * nextGrid.columns + Math.min(column, nextGrid.columns - 1)
      const nextStart = nextGrid.starts[nextCell]
      const nextEnd = (nextGrid.starts[nextCell + 1] ?? this.field.lastOffset + 1) - 1
      if (nextStart !== undefined) {
        let target = Math.min(nextStart + previousLength, nextEnd)
        while (target > nextStart && this.field.getElementInfo(target)?.depth !== 0) target--
        this.field.position = target
        // At root-cell depth this command cannot leave the root. It records
        // the restored caret in the snapshot and ends history coalescing.
        this.field.executeCommand('moveAfterParent')
      }
    }
    this.commitInput()
    HTMLElement.prototype.focus.call(this.field, { preventScroll: true })
    this.field.focus()
    return true
  }

  private commitInput() {
    const pos = this.getPos()
    if (pos === undefined || this.runtime.readOnly) return
    const visualValue = this.field.getValue('latex')
    if (visualValue === this.visualValue) return
    this.visualValue = visualValue
    const latex = storedLatex(visualValue, mathKind(this.node))
    this.previewValue = visualValue
    if (latex !== this.node.attrs.latex) {
      // Updating an aligned wrapper must not reassign the MathLive value mid-keypress.
      this.committingInput = true
      try {
        const { state } = this.editor
        const tr = state.tr.setNodeMarkup(pos, undefined, { ...this.node.attrs, latex })
        if (state.selection instanceof NodeSelection && state.selection.from === pos) {
          tr.setSelection(NodeSelection.create(tr.doc, pos))
        }
        this.editor.view.dispatch(tr)
      } finally {
        this.committingInput = false
      }
    }
    this.reportSelection()
  }

  private refreshLanguage() {
    const inline = mathKind(this.node) === 'inline'
    this.field.setAttribute('aria-label', inline
      ? t('行内公式，按 Escape 返回文字', 'Inline formula. Press Escape to return to text.', 'Inline-Formel. Mit Escape zurück zum Text.')
      : t('数学公式，按 Escape 返回文字', 'Formula. Press Escape to return to text.', 'Formel. Mit Escape zurück zum Text.'))
    this.field.setAttribute('placeholder', inline ? t('公式', 'Formula', 'Formel')
      : t('点击输入公式，或粘贴 LaTeX', 'Click to enter a formula or paste LaTeX', 'Zum Eingeben einer Formel klicken oder LaTeX einfügen'))
    this.numbers?.setAttribute('aria-label', t('公式编号', 'Equation number', 'Gleichungsnummer'))
  }

  private refreshAttributes() {
    const kind = mathKind(this.node)
    this.dom.classList.add('math-node')
    this.dom.classList.toggle('math-node-inline', kind === 'inline')
    this.dom.classList.toggle('math-node-display', kind === 'display')
    this.dom.classList.toggle('math-node-align', kind === 'align')
    this.dom.dataset.kind = kind
    this.dom.dataset.latex = String(this.node.attrs.latex ?? '')
    if (kind !== 'inline') {
      const alignment = formulaAlignment(this.node)
      const layout = alignment === 'equals' ? 'left' : alignment
      this.dom.dataset.alignment = alignment
      this.field.dataset.equationLayout = layout
      this.field.style.setProperty('--equation-align', layout)
      this.field.toggleAttribute('data-plain-rows', kind === 'align' && !hasAlignmentPoint(this.dom.dataset.latex))
    }
    if (this.badge) this.badge.textContent = kind === 'align' ? 'align' : '$$'
  }

  private updateNumbers(decorations: readonly Decoration[]) {
    if (!this.numbers) return
    const label = decorations.find(item => item.spec.equationLabel !== undefined)?.spec.equationLabel
    this.numbers.hidden = !label
    if (!label) {
      this.numbers.replaceChildren()
      return
    }
    const total = splitAlignmentRows(String(this.node.attrs.latex ?? '')).length
    if (this.numbers.childElementCount === total && this.numbers.lastElementChild?.textContent === label) return
    this.numbers.replaceChildren()
    for (let i = 0; i < total; i++) {
      const line = document.createElement('span')
      line.textContent = i === total - 1 ? label : '\u00a0'
      this.numbers.appendChild(line)
    }
  }

  private leaveFormula(direction: 'forward' | 'backward') {
    const pos = this.getPos()
    if (pos === undefined) return
    if (this.runtime.readOnly) {
      this.field.blur()
      return
    }
    const forward = direction === 'forward' || isEmptyMathPrompt(this.editor.state)
    let tr = this.editor.state.tr
    const boundary = forward ? pos + this.node.nodeSize : pos

    // At block boundaries create a paragraph if there is nowhere to type.
    // Inline atoms already have a valid text position on either side.
    if (this.node.isBlock) {
      const neighbor = forward ? tr.doc.nodeAt(boundary) : tr.doc.resolve(boundary).nodeBefore
      if (!neighbor?.isTextblock) {
        tr = tr.insert(boundary, this.editor.schema.nodes.paragraph.create())
        tr = tr.setSelection(TextSelection.create(tr.doc, boundary + 1))
      } else {
        tr = tr.setSelection(TextSelection.near(tr.doc.resolve(boundary), forward ? 1 : -1))
      }
    } else {
      tr = tr.setSelection(TextSelection.create(tr.doc, boundary))
    }
    this.runtime.active = null
    this.field.blur()
    this.editor.view.dispatch(tr.scrollIntoView())
    this.editor.view.focus()
    this.runtime.onSelect(null)
  }

  update(node: ProseMirrorNode, decorations: readonly Decoration[]) {
    if (node.type !== this.node.type) return false
    const previousKind = mathKind(this.node)
    const sourceChanged = node.attrs.latex !== this.node.attrs.latex || mathKind(node) !== previousKind
    this.node = node
    this.refreshAttributes()
    this.updateNumbers(decorations)
    if (!sourceChanged) return true
    const kind = mathKind(node)
    const source = String(node.attrs.latex ?? '')
    const next = displayLatex(source, kind)
    const currentBody = storedLatex(this.field.getValue('latex'), kind)
    const nextBody = kind === 'align' ? formatAlignBody(source) : source
    if (!this.committingInput && (kind !== previousKind || currentBody !== nextBody)) {
      this.field.setValue(next, { silenceNotifications: true })
    }
    this.previewValue = next
    this.visualValue = this.field.getValue('latex')
    this.field.readOnly = this.runtime.readOnly
    return true
  }

  selectNode() { this.dom.classList.add('math-node-selected') }
  deselectNode() { this.dom.classList.remove('math-node-selected') }
  stopEvent(event: Event) { return this.dom.contains(event.target as globalThis.Node) }
  ignoreMutation() { return true }
  destroy() {
    this.abort.abort()
    this.runtime.views.delete(this.registration)
    if (this.runtime.active === this.registration) this.runtime.active = null
  }
}

export function createMathExtensions(runtime: MathRuntime) {
  const InlineMath = TiptapNode.create({
    name: 'mathInline',
    group: 'inline',
    inline: true,
    atom: true,
    selectable: true,
    addAttributes: () => ({ latex: { default: '' } }),
    parseHTML: () => [{ tag: 'span[data-math-inline]' }],
    renderHTML: ({ HTMLAttributes }) => ['span', mergeAttributes(HTMLAttributes, { 'data-math-inline': '' }), HTMLAttributes.latex ?? ''],
    addNodeView() {
      return ({ node, editor, getPos, decorations }) => new MathView(node, editor, getPos, runtime, decorations)
    },
  })
  const BlockMath = TiptapNode.create({
    name: 'mathBlock',
    group: 'block',
    atom: true,
    selectable: true,
    addAttributes: () => ({ latex: { default: '' }, kind: { default: 'display' }, alignment: { default: null } }),
    parseHTML: () => [{ tag: 'div[data-math-block]' }],
    renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-math-block': '' }), HTMLAttributes.latex ?? ''],
    addNodeView() {
      return ({ node, editor, getPos, decorations }) => new MathView(node, editor, getPos, runtime, decorations)
    },
  })
  return [InlineMath, BlockMath]
}
