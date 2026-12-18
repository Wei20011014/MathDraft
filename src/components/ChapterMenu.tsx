import { t } from '../lib/i18n'
import { useEffect, useRef, useState, type RefObject } from 'react'
import { Check, ChevronDown, Heading1, Heading2, ListTree } from 'lucide-react'
import type { MathEditorHandle } from '../editor/MathEditor'
import { outlineKey } from '../editor/DocumentOutline'
import type { DocumentNumbering, EquationNumbering } from '../lib/numbering'
import './chapter-menu.css'

interface Props {
  editorRef: RefObject<MathEditorHandle | null>
  mode: EquationNumbering
  onModeChange: (mode: EquationNumbering) => void
  readOnly: boolean
}

export default function ChapterMenu({ editorRef, mode, onModeChange, readOnly }: Props) {
  const modes = [
    ['chapter', t("按章", "Chapter", "Kapitel"), '(1.1)'],
    ['section', t("按节", "Section", "Abschnitt"), '(1.1.1)'],
    ['continuous', t("连续", "Continuous", "Fortlaufend"), '(1)'],
  ] as const
  const [open, setOpen] = useState(false)
  const [headings, setHeadings] = useState<DocumentNumbering['headings']>([])
  const [paragraph, setParagraph] = useState<number | null>(null)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const editor = editorRef.current?.getEditor()
    function sync() {
      if (!editor) return
      const { selection } = editor.state
      const parent = selection.$from.parent
      setParagraph(parent.type.name === 'heading' ? parent.attrs.level : parent.type.name === 'paragraph' ? 0 : null)
      setHeadings(outlineKey.getState(editor.state)?.headings ?? [])
    }
    function outside(event: Event) {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      setOpen(false)
      if (root.current?.contains(document.activeElement)) trigger.current?.focus()
    }
    sync()
    editor?.on('transaction', sync)
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    document.addEventListener('keydown', escape)
    return () => {
      editor?.off('transaction', sync)
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [open, editorRef])

  function run(action: (editor: MathEditorHandle) => void) {
    setOpen(false)
    if (editorRef.current) action(editorRef.current)
    if (readOnly) trigger.current?.focus({ preventScroll: true })
  }

  return <div ref={root} className="chapter-menu">
    <button ref={trigger} className="chapter-trigger" aria-expanded={open} aria-label={t("章节与公式编号", "Chapters and numbering", "Kapitel und Nummerierung")}
      title={t("章节与公式编号", "Chapters and numbering", "Kapitel und Nummerierung")} aria-controls={open ? 'chapter-options' : undefined}
      onMouseDown={event => event.preventDefault()} onClick={() => setOpen(!open)}>
      <ListTree size={16} />{t("章节", "Chapters", "Kapitel")}<ChevronDown size={12} />
    </button>
    {open && <div id="chapter-options" className="chapter-options" role="region" aria-label={t("章节与公式编号", "Chapters and numbering", "Kapitel und Nummerierung")}
      onMouseDown={event => { if ((event.target as Element).closest('button')) event.preventDefault() }}>
      {!readOnly && <>
        <div className="chapter-insert">
          <button onClick={() => run(editor => editor.insertHeading(2))}><Heading1 size={17} />{t("新建章", "New chapter", "Neues Kapitel")}</button>
          <button onClick={() => run(editor => editor.insertHeading(3))}><Heading2 size={17} />{t("新建节", "New section", "Neuer Abschnitt")}</button>
        </div>
        <div className="chapter-convert" role="group" aria-label={t("当前段落样式", "Paragraph style", "Absatzstil")}>
          <span>{t("当前段落", "Paragraph", "Absatz")}</span>
          {([[2, t("章标题", "Chapter", "Kapitel")], [3, t("节标题", "Section", "Abschnitt")], [0, t("正文", "Text", "Text")]] as const).map(([level, title]) =>
            <button key={title} aria-pressed={paragraph === level} disabled={paragraph === null}
              onClick={() => run(editor => editor.setParagraphStyle(level || null))}>{title}</button>)}
        </div>
      </>}
      <div className="chapter-label">{t("公式编号", "Numbering", "Nummerierung")}<small>{t("仅影响预览", "Preview only", "Nur Vorschau")}</small></div>
      <div className="chapter-modes" role="group" aria-label={t("预览公式编号方式", "Equation numbering in preview", "Formelnummerierung in der Vorschau")}>
        {modes.map(([value, name, example]) => <button key={value} aria-pressed={mode === value}
          aria-label={name + t('编号', ' numbering', 'nummerierung')} onClick={() => { if (mode !== value) onModeChange(value) }}>
          {name}<span>{example}</span>{mode === value && <Check size={11} />}</button>)}
      </div>
      <div className="chapter-label">{t("目录", "Contents", "Inhalt")}<small>{headings.length ? t("点击标题跳转", "Click to navigate", "Zum Öffnen anklicken") : t("尚无标题", "No headings", "Keine Überschriften")}</small></div>
      {headings.length ? <nav className="chapter-links" aria-label={t("章节目录", "Table of contents", "Inhaltsverzeichnis")}>
        {headings.map(({ pos, level, title, number }) =>
          <button key={pos} title={title} data-level={level} onClick={() => run(editor => editor.jumpToHeading(pos))}>
            <span>{number}</span><span>{title}</span>
          </button>)}
      </nav> : <p>{readOnly ? t("切换到编辑模式后即可添加章和节。", "Switch to edit mode to add chapters and sections.", "Wechseln Sie zum Bearbeiten, um Kapitel und Abschnitte hinzuzufügen.") : t("新建章或节，或把已有段落设为标题。", "Add a heading or convert a paragraph into one.", "Fügen Sie eine Überschrift hinzu oder wandeln Sie einen Absatz um.")}</p>}
    </div>}
  </div>
}
