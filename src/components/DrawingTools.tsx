import { t } from '../lib/i18n'
import { ArrowUpRight, Check, Circle, Copy, Diamond, Eraser, SendToBack, BringToFront,
  Minus, MousePointer2, Pencil, Plus, RectangleHorizontal, Redo2, RotateCcw, Sigma, Slash,
  Square, Trash2, Triangle, Type, Undo2 } from 'lucide-react'
import type { DrawingStroke } from '../lib/drawing'
import { isLine, isShape, type PadTool, type Paint } from '../lib/drawingTools'

const paths = {
  ellipse: <ellipse cx="12" cy="12" rx="10" ry="7" />,
  dashed: <path d="M2 12h20" strokeDasharray="3.2 4.7" />,
  wave: <path d="M2 12 Q4.5 2 7 12 T12 12 T17 12 T22 12" />,
  zigzag: <path d="M2 12l2.5-5 5 10 5-10 5 10 2.5-5" />,
  axes: <path d="M3 16h18m-3-3 3 3-3 3M8 21V3L5 6m3-3 3 3M14 15v2M7 10h2" />,
}
const icons = { select: MousePointer2, pen: Pencil, eraser: Eraser, line: Minus, arrow: ArrowUpRight,
  circle: Circle, square: Square, rect: RectangleHorizontal, diamond: Diamond, triangle: Triangle, text: Type, math: Sigma }
const names: Record<PadTool, [string, string, string]> = {
  select: ['选择', 'Select', 'Auswahl'], pen: ['画笔', 'Pen', 'Stift'], eraser: ['橡皮擦', 'Eraser', 'Radierer'],
  line: ['直线', 'Line', 'Linie'], arrow: ['箭头', 'Arrow', 'Pfeil'], dashed: ['虚线', 'Dashed', 'Gestrichelt'],
  wave: ['波浪线', 'Wave', 'Welle'], zigzag: ['锯齿线', 'Zigzag', 'Zickzack'], circle: ['圆形', 'Circle', 'Kreis'],
  ellipse: ['椭圆', 'Ellipse', 'Ellipse'], square: ['正方形', 'Square', 'Quadrat'], rect: ['矩形', 'Rectangle', 'Rechteck'],
  triangle: ['三角形', 'Triangle', 'Dreieck'], diamond: ['菱形', 'Diamond', 'Raute'], axes: ['坐标系', 'Axes', 'Achsen'],
  text: ['文字', 'Text', 'Text'], math: ['公式', 'Formula', 'Formel'],
}
function toolName(tool: PadTool): string {
  return t(...names[tool])
}
const groups: PadTool[][] = [
  ['select', 'pen', 'eraser'], ['line', 'arrow', 'dashed', 'wave', 'zigzag'],
  ['circle', 'ellipse', 'square', 'rect', 'triangle', 'diamond'], ['axes', 'text'],
]
function ToolIcon({ tool }: { tool: PadTool }) {
  if (tool in paths) return <svg viewBox="0 0 24 24" width="19" height="19" stroke="currentColor"
    fill="none" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round">{paths[tool as keyof typeof paths]}</svg>
  const Icon = icons[tool as keyof typeof icons]
  return <Icon size={18} />
}

export function DrawingToolbar({ tool, choose, undo, redo, clear, hasPast, hasFuture, empty }: {
  tool: PadTool; choose: (value: PadTool) => void; undo: () => void; redo: () => void; clear: () => void
  hasPast: boolean; hasFuture: boolean; empty: boolean
}) {
  return <div className="drawing-toolbar" role="toolbar" aria-label={t('画板工具', 'Drawing tools', 'Zeichenwerkzeuge')}>
    {groups.map(group => <div key={group[0]} className="drawing-tool-group">
      {group.map(value => <button key={value} aria-label={t('画板', 'Drawing · ', 'Zeichnung · ') + toolName(value)} aria-pressed={tool === value}
        onClick={() => choose(value)} title={value === 'text' ? t('添加文字、行内公式与多行推导', 'Add text, inline math and multiline formulas', 'Text, Inline-Formeln und mehrzeilige Formeln hinzufügen') : toolName(value)}>
        <ToolIcon tool={value} /><span>{toolName(value)}</span>
      </button>)}
    </div>)}
    <div className="drawing-history-buttons">
      <button aria-label={t('画板撤销', 'Undo drawing edit', 'Zeichnung rückgängig machen')} title={t('撤销 Ctrl / ⌘ Z', 'Undo Ctrl / ⌘ Z', 'Rückgängig Strg / ⌘ Z')} disabled={!hasPast} onClick={undo}><Undo2 size={17} /></button>
      <button aria-label={t('画板重做', 'Redo drawing edit', 'Zeichnung wiederholen')} title={t('重做 Ctrl / ⌘ Shift Z', 'Redo Ctrl / ⌘ Shift Z', 'Wiederholen Strg / ⌘ Umschalt Z')} disabled={!hasFuture} onClick={redo}><Redo2 size={17} /></button>
      <button aria-label={t('清空画纸', 'Clear canvas', 'Zeichenfläche leeren')} title={t('清空画纸，可撤销', 'Clear canvas (can be undone)', 'Zeichenfläche leeren (rückgängig möglich)')} disabled={empty} onClick={clear}><RotateCcw size={16} /></button>
    </div>
  </div>
}

const inkColors = ['#253d32', '#286653', '#376bb1', '#b55451', '#946cb0', '#cc7b1c']
const fillColors = ['#e1e9e5', '#bde3ce', '#c4dcff', '#ffd0ca', '#e3d3f9', '#ffe59e']
function Palette({ fill, color, change, label = fill ? t('填充颜色', 'Fill color', 'Füllfarbe') : t('画笔颜色', 'Pen color', 'Stiftfarbe') }: {
  fill?: boolean; color?: string; change: (value: string) => void; label?: string
}) {
  const values = fill ? fillColors : inkColors
  const colors = [t('墨黑', 'Ink', 'Tusche'), t('松绿', 'Pine', 'Tannengrün'), t('蓝色', 'Blue', 'Blau'),
    t('红色', 'Red', 'Rot'), t('紫色', 'Purple', 'Violett'), t('橙色', 'Orange', 'Orange')]
  const custom = t('自定义' + label, 'Custom ' + label.toLowerCase(), label + ' wählen')
  return <div className="pad-palette" role="group" aria-label={label}>
    {values.map((value, i) => <button className="pad-swatch" key={value} style={{ background: value }}
      aria-label={label + t('：', ' · ', ' · ') + colors[i]} aria-pressed={color === value}
      title={colors[i]} onClick={() => change(value)}>
      {color === value && <Check size={14} color={fill ? '#245140' : 'white'} />}
    </button>)}
    {fill && <button className="pad-swatch no-fill" title={t('无填充', 'No fill', 'Keine Füllung')} aria-label={t('无填充', 'No fill', 'Keine Füllung')}
      aria-pressed={!color} onClick={() => change('')}><Slash size={15} color="#c46862" /></button>}
    <label className="pad-swatch custom-color" style={color && !values.includes(color) ? { background: color } : {}}
      title={custom}>
      <input type="color" value={color || '#c4dcff'} aria-label={custom} onChange={event => change(event.target.value)} />
      <Plus size={14} />
    </label>
  </div>
}

function hint(tool: PadTool, selected: boolean) {
  if (selected) {
    if (tool === 'text' || tool === 'math') return t('双击' + toolName(tool) + '编辑内容，拖动右下角调整字号。', 'Double-click to edit. Drag the lower-right corner to resize the text.', 'Doppelklick zum Bearbeiten. Ziehe die rechte untere Ecke, um die Schriftgröße zu ändern.')
    if (isLine(tool)) return t('拖动线身移动，拖动端点改变方向和长度。', 'Drag the line to move it. Drag an endpoint to change its direction and length.', 'Ziehe die Linie zum Verschieben oder die Endpunkte zum Ändern von Richtung und Länge.')
    return t('拖动主体移动，拖动控制点变形。按住 Shift 等比缩放。', 'Drag to move. Drag a handle to resize. Hold Shift to keep proportions.', 'Ziehe zum Verschieben oder nutze die Griffe zum Skalieren. Halte die Umschalttaste für gleiche Proportionen.')
  }
  if (tool === 'select') return t('点选对象后拖动调整。双击文字或公式可再次编辑。', 'Select an object and drag to adjust it. Double-click text or formulas to edit.', 'Ziehe ein ausgewähltes Objekt zum Anpassen. Doppelklicke auf Text oder Formeln zum Bearbeiten.')
  if (tool === 'pen') return t('按住画笔书写。用「选择」可移动或拉伸笔迹。', 'Drag to draw. Use Select to move or stretch strokes.', 'Ziehe zum Zeichnen. Mit „Auswahl“ kannst du Striche verschieben oder strecken.')
  if (tool === 'eraser') return t('拖动擦除笔迹。删除整个图形请使用「选择」。', 'Drag to erase strokes. Use Select to delete whole objects.', 'Ziehe zum Radieren. Mit „Auswahl“ kannst du ganze Objekte löschen.')
  if (tool === 'text') return t('点击画纸添加文字框。可在文字之间插入行内公式或多行推导。', 'Click to add a text box. Mix text with inline math or multiline formulas.', 'Klicke für ein Textfeld. Ergänze den Text mit Inline-Formeln oder mehrzeiligen Formeln.')
  if (tool === 'math') return t('点击画纸放置公式。可以直接编辑数学符号，也可以输入 LaTeX。', 'Click to place a formula. Edit symbols directly or type LaTeX.', 'Klicke zum Einfügen einer Formel. Bearbeite Symbole direkt oder gib LaTeX ein.')
  if (isLine(tool)) return t('拖出一条线，按住 Shift 可吸附到 45° 的倍角。', 'Drag to draw a line. Hold Shift to snap to 45° increments.', 'Ziehe eine Linie. Halte die Umschalttaste, um in 45°-Schritten einzurasten.')
  if (tool === 'axes') return t('拖出坐标系范围。原点位于中心，刻度自动排列。', 'Drag to size the axes. The origin is centered and ticks are automatic.', 'Ziehe das Koordinatensystem auf. Der Ursprung liegt mittig, die Skala wird automatisch gesetzt.')
  return t('单击放置或拖出图形。画好后可继续拖动控制点。', 'Click to place a shape or drag to draw it. Use the handles to adjust it.', 'Klicke oder ziehe zum Zeichnen. Passe die Form anschließend mit den Griffen an.')
}

function shapeName(selected: DrawingStroke): PadTool {
  const kind = selected.tool
  if (kind === 'rect' || kind === 'ellipse') {
    const [a, b] = selected.points
    if (Math.abs(Math.abs(b.x - a.x) - Math.abs(b.y - a.y)) < 0.1) return kind === 'rect' ? 'square' : 'circle'
  }
  return kind
}

export function DrawingInspector({ tool, selected, paint, change, editText, duplicate, remove, order, atFront, atBack,
  strokes, select, editing }: {
  tool: PadTool; selected?: DrawingStroke; paint: Paint; change: (patch: Partial<Paint>) => void
  strokes: DrawingStroke[]; select: (index: number) => void; editing: boolean
  editText: () => void; duplicate: () => void; remove: () => void
  order: (front: boolean) => void; atFront: boolean; atBack: boolean
}) {
  const kind = selected ? shapeName(selected) : tool
  const label = kind === 'text' || kind === 'math'
  const widths = [1, 2, 3, 4, 6, 8, 10, ...(kind === 'eraser' ? [] : [14])]
  const sizes = [12, 16, 20, 24, 28, 32, 36, 44, 56, 72, 96]
  const options = label ? sizes : widths
  const value = label ? paint.fontSize : paint.width
  const hasStyle = kind !== 'select'
  return <aside className="pad-inspector" aria-label={t('图形属性', 'Object properties', 'Objekteigenschaften')}>
    <div className="pad-tool-name"><ToolIcon tool={kind} /><strong>{label ? t(toolName(kind) + '标注', toolName(kind) + ' label', toolName(kind)) : toolName(kind)}</strong>
      {editing ? <small>{t('输入中', 'Editing', 'Bearbeitung')}</small> : selected && <button className="back-to-layers" onClick={() => select(-1)}>{t('全部对象', 'All objects', 'Alle Objekte')}</button>}</div>
    {!hasStyle && strokes.length > 0 && <div className="pad-layers" role="group" aria-label={t('画板对象', 'Drawing objects', 'Zeichenobjekte')}>
      {strokes.map((stroke, i) => {
        if (stroke.tool === 'eraser') return null
        const type = shapeName(stroke)
        const name = type === 'math' ? t('公式 ', 'Formula ', 'Formel ') + stroke.text : stroke.text || toolName(type)
        return <button key={i} title={name} onClick={() => select(i)}>
          <span style={{color: stroke.color}}><ToolIcon tool={type} /></span>
          <span>{name}</span><small>{i + 1}</small>
        </button>
      }).reverse()}
    </div>}
    {hasStyle && <label className="pad-property">{label ? t('字号', 'Font size', 'Schriftgröße') : kind === 'eraser' ? t('橡皮大小', 'Eraser size', 'Radierer') : t('粗细', 'Width', 'Stärke')}
      <select aria-label={kind === 'math' ? t('公式字号', 'Formula font size', 'Schriftgröße der Formel') : label ? t('标注字号', 'Label font size', 'Schriftgröße der Beschriftung') : t('画笔粗细', 'Stroke width', 'Strichstärke')} value={value}
        onChange={e => change(label ? { fontSize: Number(e.target.value) } : { width: Number(e.target.value) })}>
        {Array.from(new Set([...options, value])).sort((a,b) => a-b).map(n =>
          <option key={n} value={n}>{kind === 'eraser' ? Math.min(n * 6, 60) : n} px</option>)}
      </select>
    </label>}
    {hasStyle && kind !== 'eraser' && <div className="pad-color-set">
      <span>{label ? t(toolName(kind) + '颜色', toolName(kind) + ' color', toolName(kind) + 'farbe') : isShape(kind) ? t('描边', 'Stroke', 'Kontur') : t('线条颜色', 'Line color', 'Linienfarbe')}</span>
      <Palette label={kind === 'math' ? t('公式颜色', 'Formula color', 'Formelfarbe') : undefined} color={paint.color} change={color => change({ color })} />
    </div>}
    {isShape(kind) && <div className="pad-color-set"><span>{t('填充', 'Fill', 'Füllung')}</span>
      <Palette fill color={paint.fill} change={fill => change({ fill: fill || undefined })} />
    </div>}
    {selected && !editing && <div className="pad-object-actions">
      {label && <button className="edit-label" onClick={editText}><Pencil size={14} />{t('编辑' + toolName(kind), 'Edit label', 'Bearbeiten')}</button>}
      <button onClick={() => order(true)} disabled={atFront}><BringToFront size={14} />{t('置顶', 'To front', 'Nach vorn')}</button>
      <button onClick={() => order(false)} disabled={atBack}><SendToBack size={14} />{t('置底', 'To back', 'Nach hinten')}</button>
      <button onClick={duplicate} title={t('复制所选对象', 'Duplicate selected object', 'Ausgewähltes Objekt duplizieren')}><Copy size={14} />{t('复制', 'Duplicate', 'Duplizieren')}</button>
      <button onClick={remove} title={t('删除所选对象', 'Delete selected object', 'Ausgewähltes Objekt löschen')} aria-label={t('删除所选对象', 'Delete selected object', 'Ausgewähltes Objekt löschen')}><Trash2 size={14} />{t('删除', 'Delete', 'Löschen')}</button>
    </div>}
    <p>{editing ? t('Enter 换行。公式内按 Esc 返回文字。点「完成」保存整个文字框。', 'Press Enter for a new line. Esc returns to text. Choose Done to save the label.', 'Enter fügt eine neue Zeile ein. Esc führt zum Text zurück. „Fertig“ speichert die Beschriftung.') : hint(kind, !!selected)}</p>
  </aside>
}
