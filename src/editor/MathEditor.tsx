import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef } from 'react'
import { EditorContent, useEditor } from '@tiptap/react'
import { Extension, type Editor, type JSONContent } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import Placeholder from '@tiptap/extension-placeholder'
import { EditorState, NodeSelection, TextSelection } from '@tiptap/pm/state'
import { Slice } from '@tiptap/pm/model'
import type { MathfieldElement } from 'mathlive'
import { createMathExtensions, enterAlignmentCell, isMathNode, mathKind, mathSelection, type MathKind, type MathRuntime, type MathSelection } from './MathNodes'
import { createOutlineExtension, outlineKey } from './DocumentOutline'
import type { EquationNumbering } from '../lib/numbering'
import { countMath, parseLatexDocument, serializeDocument } from '../lib/latex'
import { formatAlignBody } from '../lib/alignment'
import { createDrawingExtension, type DrawingRuntime } from './DrawingNode'
import type { DrawingAsset } from '../lib/drawing'
import { isDrawingAsset } from '../lib/storage'
import { insertDrawingTransaction, updateDrawingTransaction } from './drawingTransactions'
import { DEFAULT_SHORTCUT_PREFERENCES, matchFormulaShortcut, type ShortcutPreferences } from '../lib/shortcuts'
import { applyFormulaShortcut } from './shortcutCommands'
import { runEquationTool } from './equationTools'
import { useSymbolMenu } from '../components/SymbolMenu'
import { useLanguage } from '../components/LanguageSwitcher'
import { t } from '../lib/i18n.ts'
import { dismissMathPrompt, draftContent, isEmptyMathPrompt, mathDraftStartPlugin, startMathDraftTransaction } from './mathDraftStart'

export type { MathSelection, MathKind } from './MathNodes'

const mathDraftStart = Extension.create({
  name: 'mathDraftStart',
  addProseMirrorPlugins: () => [mathDraftStartPlugin],
})

export type MathEditorHandle = {
  getEditor: () => Editor | null
  startMathDraft: (documentId: string) => void
  insertMath: (kind: MathKind, latex?: string) => void
  updateMath: (pos: number, latex: string, kind: MathKind) => void
  insertTemplate: (latex: string) => void
  runFormulaTool: (command: string, notify: (message: string, warning?: boolean) => void) => void
  resumeText: () => void
  insertParagraph: () => void
  insertHeading: (level: 2 | 3) => void
  setParagraphStyle: (level: 2 | 3 | null) => void
  jumpToHeading: (pos: number) => void
  insertDrawing: (asset: DrawingAsset) => void
  updateDrawing: (pos: number, asset: DrawingAsset) => void
  undo: () => void
  redo: () => void
  focus: () => void
}

type MathEditorProps = {
  documentId: string
  content: JSONContent
  onChange: (doc: JSONContent) => void
  onMathSelect: (selection: MathSelection | null) => void
  onEditDrawing?: (asset: DrawingAsset, pos: number) => void
  shortcutPreferences?: ShortcutPreferences
  equationNumbering?: EquationNumbering
  readOnly?: boolean
  drawingLabel?: boolean
}

export const MathEditor = forwardRef<MathEditorHandle, MathEditorProps>(function MathEditor(
  { documentId, content, onChange, onMathSelect, onEditDrawing, shortcutPreferences = DEFAULT_SHORTCUT_PREFERENCES, equationNumbering = 'chapter', readOnly = false, drawingLabel = false }, ref,
) {
  const language = useLanguage()
  const callbacks = useRef({ onChange, onMathSelect, onEditDrawing })
  const { insertSymbol } = useSymbolMenu()
  callbacks.current = { onChange, onMathSelect, onEditDrawing }
  const shortcutsRef = useRef(shortcutPreferences)
  shortcutsRef.current = shortcutPreferences
  const loadedDocument = useRef(documentId)
  const numbering = useRef(equationNumbering)
  numbering.current = equationNumbering
  const runtime = useMemo<MathRuntime>(() => ({
    active: null,
    views: new Set(),
    readOnly,
    onSelect: (selection) => callbacks.current.onMathSelect(selection),
    onShortcut: (event, field) => {
      const action = matchFormulaShortcut(event, shortcutsRef.current, { mode: field.mode, isComposing: event.isComposing })
      if (!action) return false
      event.preventDefault()
      event.stopPropagation()
      if (event.repeat) return true
      const apply = (latex?: string) => {
        if (!field.isConnected) return
        enterAlignmentCell(field, undefined, false)
        applyFormulaShortcut(field, action.type === 'insertLatex' && latex ? { ...action, latex } : action)
      }
      if (action.type === 'insertLatex' && action.symbolId) insertSymbol({ id: action.symbolId, latex: action.latex }, apply)
      else apply()
      return true
    },
  }), [])
  runtime.readOnly = readOnly
  const drawingRuntime = useMemo<DrawingRuntime>(() => ({
    readOnly,
    views: new Set(),
    onEdit: (asset, pos) => callbacks.current.onEditDrawing?.(asset, pos),
  }), [])
  drawingRuntime.readOnly = readOnly
  const extensions = useMemo(() => [
    StarterKit.configure({
      heading: drawingLabel ? false : { levels: [2, 3] },
      ...(drawingLabel ? { blockquote: false, bulletList: false, orderedList: false, listItem: false, listKeymap: false } as const : {}),
      codeBlock: false, code: false, horizontalRule: false, link: false, underline: false,
    }),
    Placeholder.configure({ placeholder: ({ node }) => {
      if (drawingLabel) return t('输入文字，或插入行内公式和多行推导…', 'Enter text or add inline or multiline math…', 'Text, Inline-Formeln oder mehrzeilige Formeln eingeben…')
      if (node.type.name === 'heading') return node.attrs.level === 2
        ? t('输入章标题', 'Enter a chapter title', 'Kapiteltitel eingeben')
        : t('输入节标题', 'Enter a section title', 'Abschnittstitel eingeben')
      return t('写下你的思路，或插入一个公式开始推导…', 'Write down your ideas or insert a formula…', 'Notiere deine Gedanken oder füge eine Formel ein…')
    } }),
    ...createMathExtensions(runtime),
    // A label shares the notebook's math nodes but cannot contain another
    // drawing or consume a chapter / equation number in the outer notebook.
    ...(drawingLabel ? [] : [mathDraftStart, createOutlineExtension(() => numbering.current), createDrawingExtension(drawingRuntime)]),
  ], [runtime, drawingRuntime, drawingLabel])

  const editor = useEditor({
    extensions,
    content,
    editable: !readOnly,
    autofocus: drawingLabel ? 'end' : false,
    immediatelyRender: false,
    editorProps: {
      attributes: () => ({
        class: 'document-editor', spellcheck: 'false',
        'aria-label': drawingLabel ? t('图中文字标注', 'Drawing label', 'Beschriftung der Zeichnung')
          : t('数学草稿编辑区', 'Math draft editor', 'Editor für mathematische Entwürfe'),
      }),
      clipboardTextSerializer: (slice) => serializeDocument({ type: 'doc', content: slice.content.toJSON() }),
      handlePaste(view, event) {
        if (runtime.readOnly) return false
        const text = event.clipboardData?.getData('text/plain')
        const html = event.clipboardData?.getData('text/html') ?? ''
        // Preserve our own rich-text clipboard (including headings and lists).
        if (!text || html.includes('data-math-inline') || html.includes('data-math-block') || html.includes('data-drawing-image') || /<h[23]\b/i.test(html)) return false
        if (!/\$|\\(?:begin\{align\*?\}|\(|\[|(?:chapter|section|subsection)[ \t]*\{)/.test(text)) return false
        const parsed = parseLatexDocument(text)
        if (drawingLabel) {
          parsed.content = parsed.content?.map(node => node.type === 'heading'
            ? { type: 'paragraph', content: node.content } : node)
        }
        const hasHeadings = parsed.content?.some(node => node.type === 'heading')
        if (!hasHeadings && countMath(parsed) === 0) return false
        const fragment = view.state.schema.nodeFromJSON(parsed).content
        // A pasted title must remain a heading even at an empty text cursor.
        const slice = hasHeadings ? new Slice(fragment, 0, 0) : Slice.maxOpen(fragment)
        const tr = view.state.tr.replaceSelection(slice).scrollIntoView()
        event.preventDefault()
        view.dispatch(tr)
        return true
      },
      handleKeyDown(view, event) {
        if (event.isComposing || event.keyCode === 229) return false
        const { selection } = view.state
        if (selection instanceof NodeSelection && isMathNode(selection.node) && (event.key === 'Enter' || event.key === 'ArrowRight' || event.key === 'ArrowLeft')) {
          const entry = [...runtime.views].find((item) => item.getPos() === selection.from)
          if (entry) {
            event.preventDefault()
            entry.field.focus()
            entry.field.position = event.key === 'ArrowLeft' ? -1 : 0
            if (mathKind(selection.node) === 'align') enterAlignmentCell(entry.field, event.key === 'ArrowLeft' ? 'end' : 'start')
            return true
          }
        }
        if (selection.empty && (event.key === 'ArrowRight' || event.key === 'ArrowLeft')) {
          const forward = event.key === 'ArrowRight'
          const adjacent = forward ? selection.$from.nodeAfter : selection.$from.nodeBefore
          if (isMathNode(adjacent)) {
            const pos = forward ? selection.from : selection.from - adjacent.nodeSize
            const entry = [...runtime.views].find((item) => item.getPos() === pos)
            if (entry) {
              event.preventDefault()
              entry.field.focus()
              entry.field.position = forward ? 0 : -1
              if (mathKind(adjacent) === 'align') enterAlignmentCell(entry.field, forward ? 'start' : 'end')
              return true
            }
          }
        }
        return false
      },
    },
    onUpdate({ editor: current }) {
      callbacks.current.onChange(draftContent(current.state))
      // Undo can change node attributes while keeping the exact same selection.
      // Refresh the inspector even when onSelectionUpdate therefore does not fire.
      const { selection } = current.state
      if (selection instanceof NodeSelection && isMathNode(selection.node)) {
        callbacks.current.onMathSelect(mathSelection(selection.node, selection.from))
      }
    },
    onSelectionUpdate({ editor: current }) {
      const { selection } = current.state
      if (selection instanceof NodeSelection && isMathNode(selection.node)) {
        callbacks.current.onMathSelect(mathSelection(selection.node, selection.from))
      } else {
        runtime.active = null
        callbacks.current.onMathSelect(null)
      }
    },
  })

  useLayoutEffect(() => {
    if (!editor || loadedDocument.current === documentId) return
    loadedDocument.current = documentId
    runtime.active = null
    callbacks.current.onMathSelect(null)
    // Rebuild history per scratch page so undo cannot restore another page's content.
    editor.commands.setContent(content, { emitUpdate: false })
    editor.view.updateState(EditorState.create({ schema: editor.schema, doc: editor.state.doc, plugins: editor.state.plugins }))
    editor.view.dom.closest('.paper-scroller')?.scrollTo({ top: 0, behavior: 'instant' })
  }, [documentId, content, editor, runtime])

  useLayoutEffect(() => {
    if (!editor || editor.isDestroyed) return
    // Recompute decorations in place. Keep both ProseMirror history and the
    // live MathLive fields, including any selection inside a formula.
    editor.view.dispatch(editor.state.tr.setMeta('languageChanged', language).setMeta('addToHistory', false))
    for (const view of runtime.views) view.refreshLanguage()
    for (const view of drawingRuntime.views) view.refresh()
  }, [editor, language, runtime, drawingRuntime])

  useLayoutEffect(() => {
    if (!editor || !readOnly || drawingLabel) return
    const tr = dismissMathPrompt(editor.state)
    if (tr) editor.view.dispatch(tr)
  }, [editor, readOnly, drawingLabel])

  useLayoutEffect(() => {
    if (!editor || drawingLabel || outlineKey.getState(editor.state)?.mode === equationNumbering) return
    // A presentation change should never appear in the document's undo history.
    editor.view.dispatch(editor.state.tr.setMeta(outlineKey, equationNumbering).setMeta('addToHistory', false))
  }, [editor, documentId, equationNumbering, drawingLabel])

  useEffect(() => {
    if (!editor) return
    editor.setEditable(!readOnly, false)
    for (const { field } of runtime.views) field.readOnly = readOnly
    for (const view of drawingRuntime.views) view.refresh()
  }, [readOnly, editor, runtime, drawingRuntime])

  const focusMathAt = useCallback((pos: number) => {
    if (!editor) return
    const requestedDocument = loadedDocument.current
    const node = editor.state.doc.nodeAt(pos)
    const previousFocus = document.activeElement
    let attempts = 0
    const focus = () => {
      if (editor.isDestroyed || runtime.readOnly || requestedDocument !== loadedDocument.current) return
      const { selection } = editor.state
      if (!(selection instanceof NodeSelection) || selection.from !== pos || selection.node !== node) return
      // EditorContent may recreate the NodeView on mount. Resolve the live field
      // each time so focus never targets a detached MathLive instance.
      const host = editor.view.nodeDOM(pos)
      const field = host instanceof HTMLElement ? host.querySelector<MathfieldElement>('math-field') : null
      const active = document.activeElement
      if (active && active !== previousFocus && active !== document.body && active !== editor.view.dom && active !== field) return
      if (field?.isConnected && active !== field) {
        // Native host focus immediately delegates to the keyboard sink.
        // MathLive's public focus() alone can be deferred past the next key.
        HTMLElement.prototype.focus.call(field, { preventScroll: true })
        field.focus()
        if (/\\placeholder\b/.test(field.getValue('latex'))) {
          field.position = 0
          field.executeCommand('moveToNextPlaceholder')
        } else {
          field.position = -1
          enterAlignmentCell(field, String(node.attrs.latex ?? '').trim() ? 'end' : 'start')
        }
        HTMLElement.prototype.focus.call(field, { preventScroll: true })
      }
      if (++attempts < 4 && (attempts === 1 || !field || document.activeElement !== field)) requestAnimationFrame(focus)
    }
    queueMicrotask(focus)
  }, [editor, runtime])

  // The initial workspace can request math mode before useEditor has mounted.
  // Never carry that request over to a different document or a drawing label.
  const pendingMathDraft = useRef<string | null>(null)
  const startMathDraft = useCallback((id: string) => {
    pendingMathDraft.current = null
    if (readOnly || drawingLabel || loadedDocument.current !== id) return
    if (!editor) {
      pendingMathDraft.current = id
      return
    }
    if (editor.isDestroyed) return
    const tr = startMathDraftTransaction(editor.state)
    if (!tr) return
    editor.view.dispatch(tr)
    focusMathAt(0)
  }, [editor, readOnly, drawingLabel, focusMathAt])

  useLayoutEffect(() => {
    if (pendingMathDraft.current) startMathDraft(pendingMathDraft.current)
  }, [startMathDraft, documentId])

  useImperativeHandle(ref, () => {
    function dismissPrompt(focusText = false) {
      if (!editor) return false
      const tr = dismissMathPrompt(editor.state)
      if (!tr) return false
      editor.view.dispatch(tr)
      if (focusText) {
        editor.view.focus()
        // The source panel ignores selection changes until its textarea blurs.
        callbacks.current.onMathSelect(null)
      }
      return true
    }

    function insertMath(kind: MathKind, latex = '') {
      if (!editor || readOnly) return
      kind = kind === 'inline' ? 'inline' : 'align'
      if (isEmptyMathPrompt(editor.state)) {
        if (kind === 'align') {
          if (latex) updateMath(0, latex, kind)
          focusMathAt(0)
          return
        }
        dismissPrompt()
      }
      if (kind === 'align') latex = formatAlignBody(latex)
      const { state, schema } = editor
      const attrs = kind === 'inline' ? { latex } : { latex, kind }
      const node = schema.nodes[kind === 'inline' ? 'mathInline' : 'mathBlock'].create(attrs)
      const selection = state.selection
      // Toolbar insertion adds at the selection end. Existing prose, even across
      // several paragraphs, is preserved; explicit paste keeps normal replacement semantics.
      const from = selection.to
      const to = selection.to
      const $from = state.doc.resolve(from)
      let tr = state.tr
      let insertedPos = from

      if (kind === 'inline' && $from.parent.inlineContent) {
        tr = tr.replaceWith(from, to, node)
      } else if (kind === 'inline') {
        tr = tr.replaceWith(from, to, schema.nodes.paragraph.create(null, node))
        insertedPos = from + 1
      } else if (!drawingLabel && $from.parent.type.name === 'paragraph' && !$from.parent.content.size) {
        insertedPos = $from.before()
        tr = tr.replaceWith(insertedPos, $from.after(), [node, $from.parent])
      } else if ($from.parent.inlineContent) {
        // Split a text paragraph around the insertion so prose on both sides survives.
        const parentStart = $from.before()
        const before = $from.parent.copy($from.parent.content.cut(0, $from.parentOffset))
        const after = $from.parent.copy($from.parent.content.cut($from.parentOffset))
        tr = tr.replaceWith(parentStart, $from.after(), [before, node, after])
        insertedPos = parentStart + before.nodeSize
      } else {
        tr = tr.replaceWith(from, to, [node, schema.nodes.paragraph.create()])
      }
      // Find the actual inserted node in the transaction (schema fitting can move it).
      if (!isMathNode(tr.doc.nodeAt(insertedPos))) {
        let nearest = -1
        tr.doc.descendants((candidate, pos) => {
          if (isMathNode(candidate) && candidate.attrs.latex === latex && (nearest < 0 || Math.abs(pos - from) < Math.abs(nearest - from))) nearest = pos
        })
        if (nearest >= 0) insertedPos = nearest
      }
      tr = tr.setSelection(NodeSelection.create(tr.doc, insertedPos)).scrollIntoView()
      editor.view.dispatch(tr)
      focusMathAt(insertedPos)
    }

    function updateMath(pos: number, latex: string, kind: MathKind) {
      if (!editor || readOnly || pos < 0 || pos > editor.state.doc.content.size) return
      kind = kind === 'inline' ? 'inline' : 'align'
      if (kind === 'align') latex = formatAlignBody(latex)
      const existing = editor.state.doc.nodeAt(pos)
      if (!isMathNode(existing)) return
      const replacePrompt = kind === 'inline' && dismissPrompt()
      const nextNode = editor.schema.nodes[kind === 'inline' ? 'mathInline' : 'mathBlock'].create(kind === 'inline' ? { latex } : { ...existing.attrs, latex, kind })
      let tr = editor.state.tr
      let nextPos = pos
      if (replacePrompt) {
        nextPos = tr.selection.from
        tr = tr.insert(nextPos, nextNode)
      } else if (existing.type === nextNode.type) {
        tr = tr.setNodeMarkup(pos, undefined, nextNode.attrs)
      } else if (kind === 'inline') {
        tr = tr.replaceWith(pos, pos + existing.nodeSize, editor.schema.nodes.paragraph.create(null, nextNode))
        nextPos = pos + 1
      } else {
        const $pos = tr.doc.resolve(pos)
        const before = $pos.parent.copy($pos.parent.content.cut(0, $pos.parentOffset))
        const after = $pos.parent.copy($pos.parent.content.cut($pos.parentOffset + existing.nodeSize))
        tr = tr.replaceWith($pos.before(), $pos.after(), [before, nextNode, after])
        nextPos = $pos.before() + before.nodeSize
      }
      tr = tr.setSelection(NodeSelection.create(tr.doc, nextPos))
      editor.view.dispatch(tr)
      callbacks.current.onMathSelect(mathSelection(nextNode, nextPos))
    }

    return {
      getEditor: () => editor,
      startMathDraft,
      insertMath,
      updateMath,
      runFormulaTool(command, notify) {
        if (editor && !readOnly) void runEquationTool(editor, runtime, command, notify)
          .catch(() => notify(t('当前选区无法应用这个操作，请重新选择公式内容', 'This action is unavailable for the current selection. Select part of a formula.', 'Diese Aktion ist für die aktuelle Auswahl nicht verfügbar. Wähle einen Teil der Formel aus.'), true))
      },
      insertHeading(level) {
        if (!editor || readOnly) return
        dismissPrompt()
        const { state, schema } = editor
        const { $from, $to } = state.selection
        const emptyLine = state.selection.empty && $from.depth === 1 && $from.parent.type.name === 'paragraph' && !$from.parent.content.size
        // Keep existing text intact. At the start of a line insert before it,
        // otherwise follow the current block (including a selected formula).
        const pos = $from.depth && !$from.parentOffset && state.selection.empty
          ? $from.before(1) : $to.depth ? $to.after(1) : $to.pos
        const tr = emptyLine
          ? state.tr.setNodeMarkup($from.before(1), schema.nodes.heading, { level })
          : state.tr.insert(pos, schema.nodes.heading.create({ level }))
        tr.setSelection(TextSelection.create(tr.doc, pos + 1))
        runtime.active = null
        editor.view.dispatch(tr)
        editor.view.focus()
        const heading = editor.view.nodeDOM(pos)
        if (heading instanceof HTMLElement) heading.scrollIntoView({ block: 'nearest', behavior: 'instant' })
      },
      setParagraphStyle(level) {
        if (!editor || readOnly) return
        dismissPrompt()
        runtime.active = null
        const chain = editor.chain().focus()
        if (level) chain.setHeading({ level }).run()
        else chain.setParagraph().run()
      },
      jumpToHeading(pos) {
        if (!editor || editor.state.doc.nodeAt(pos)?.type.name !== 'heading') return
        const element = editor.view.nodeDOM(pos)
        if (element instanceof HTMLElement) {
          if (!readOnly) {
            editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, pos + 1)))
            editor.view.focus()
          }
          element.scrollIntoView({ block: 'start', behavior: 'instant' })
        }
      },
      insertDrawing(asset) {
        if (!editor || readOnly || !isDrawingAsset(asset)) return
        const tr = insertDrawingTransaction(editor.state, asset)
        runtime.active = null
        callbacks.current.onMathSelect(null)
        editor.view.dispatch(tr)
        queueMicrotask(() => { if (!editor.isDestroyed) editor.view.focus() })
      },
      updateDrawing(pos, asset) {
        if (!editor || readOnly || !isDrawingAsset(asset)) return
        const tr = updateDrawingTransaction(editor.state, pos, asset)
        if (tr) editor.view.dispatch(tr)
      },
      insertTemplate(latex) {
        if (readOnly) return
        const active = runtime.active
        if (active && active.getPos() !== undefined && active.field.isConnected) {
          active.field.focus()
          enterAlignmentCell(active.field, undefined, false)
          active.field.insert(latex, { insertionMode: 'replaceSelection', selectionMode: 'placeholder' })
          // MathLive versions can defer `input`; the event makes toolbar insertions deterministic.
          active.field.dispatchEvent(new Event('input', { bubbles: true }))
        } else insertMath(drawingLabel ? 'inline' : 'align', latex.replace(/#\?/g, '\\placeholder{}'))
      },
      resumeText() {
        if (readOnly || !editor) return
        if (dismissPrompt(true)) return
        const entry = runtime.active ?? [...runtime.views].find(item => item.getPos() === editor.state.selection.from
          && editor.state.selection instanceof NodeSelection)
        if (entry?.field.isConnected) entry.exit()
        else editor.view.focus()
      },
      insertParagraph() {
        if (!editor || readOnly) return
        if (dismissPrompt(true)) return
        const { selection } = editor.state
        if (selection instanceof NodeSelection && selection.node.isBlock) {
          const pos = selection.to
          const tr = editor.state.tr.insert(pos, editor.schema.nodes.paragraph.create())
          tr.setSelection(TextSelection.create(tr.doc, pos + 1))
          editor.view.dispatch(tr.scrollIntoView())
          editor.view.focus()
        } else if (selection instanceof NodeSelection) {
          editor.chain().setTextSelection(selection.to).focus().splitBlock().run()
        } else editor.chain().focus().splitBlock().run()
        runtime.active = null
        callbacks.current.onMathSelect(null)
      },
      undo() {
        if (readOnly) return
        if (runtime.active && document.activeElement === runtime.active.field) runtime.active.field.executeCommand('undo')
        else editor?.chain().focus().undo().run()
      },
      redo() {
        if (readOnly) return
        if (runtime.active && document.activeElement === runtime.active.field) runtime.active.field.executeCommand('redo')
        else editor?.chain().focus().redo().run()
      },
      focus() { editor?.commands.focus() },
    }
  }, [editor, readOnly, runtime, drawingLabel, focusMathAt, startMathDraft])

  return <EditorContent editor={editor} className="math-editor-surface" />
})

export default MathEditor
