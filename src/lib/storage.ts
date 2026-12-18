import type { JSONContent } from '@tiptap/core';
import type { EquationNumbering } from './numbering.ts';
import { isDrawingData, type DrawingAsset } from './drawing.ts';
import { browserStorage } from './browserStorage.ts';
import { t, type Language } from './i18n.ts';

export interface Draft {
  id: string;
  title: string;
  category: string;
  updatedAt: number;
  content: JSONContent;
  equationNumbering?: EquationNumbering;
}
export interface Workspace { version: 1; activeId: string; drafts: Draft[] }
export const WORKSPACE_STORAGE_KEY = 'mathdraft.workspace.v1';
export type WorkspaceSaveResult =
  | { status: 'saved'; snapshot: string }
  | { status: 'conflict' }
  | { status: 'error' };

const inline = (latex: string): JSONContent => ({ type: 'mathInline', attrs: { latex } });
const paragraph = (...content: JSONContent[]): JSONContent => ({ type: 'paragraph', content });
const formula = (latex: string, kind = 'align'): JSONContent => ({ type: 'mathBlock', attrs: { latex, kind } });

// The editable examples are English by default, independently of the UI.
// Retain earlier translations only to identify pristine older examples.
export function initialWorkspace(language: Language = 'en'): Workspace {
  const sample = (zh: string, en: string, de: string) => language === 'zh' ? zh : language === 'de' ? de : en;
  const text = (zh: string, en: string, de: string): JSONContent => ({ type: 'text', text: sample(zh, en, de) });
  const now = Date.now();
  return {
    version: 1, activeId: 'welcome-calculus', drafts: [
      {
        id: 'welcome-calculus', title: sample('从定义出发，推导导数', 'Finding a derivative from its definition', 'Die Ableitung aus der Definition herleiten'),
        category: sample('微积分', 'Calculus', 'Analysis'), updatedAt: now,
        content: { type: 'doc', content: [
          paragraph(text('把一个问题慢慢想清楚。在这里写下思路，直接点击公式就能修改。',
            'Work through a problem at your own pace. Write down your ideas here and click any formula to edit it.',
            'Gehen Sie die Aufgabe in Ruhe durch. Notieren Sie hier Ihre Gedanken und klicken Sie zum Bearbeiten auf eine Formel.')),
          { type: 'heading', attrs: { level: 2 }, content: [text('从一个简单的函数开始', 'Start with a simple function', 'Mit einer einfachen Funktion beginnen')] },
          paragraph(text('设函数 ', 'Consider the function ', 'Wir betrachten die Funktion '), inline('f(x)=x^2'),
            text('。我们想知道它在任意一点的瞬时变化率。根据导数的定义：',
              '. To find its instantaneous rate of change at any point, we use the definition of the derivative.',
              '. Um die momentane Änderungsrate an einer beliebigen Stelle zu bestimmen, nutzen wir die Definition der Ableitung.')),
          formula("f'(x)=\\lim_{h\\to 0}\\frac{f(x+h)-f(x)}{h}"),
          { type: 'heading', attrs: { level: 2 }, content: [text('展开，再化简', 'Expand and simplify', 'Ausmultiplizieren und vereinfachen')] },
          paragraph(text('代入函数表达式，逐步展开分子，并约去公共因子：',
            'Substitute the function, expand the numerator and cancel the common factor.',
            'Wir setzen den Funktionsterm ein, multiplizieren den Zähler aus und kürzen den gemeinsamen Faktor.')),
          formula("f'(x) &= \\lim_{h\\to 0}\\frac{(x+h)^2-x^2}{h} \\\\ &= \\lim_{h\\to 0}(2x+h) \\\\ &= 2x", 'align'),
          paragraph(text('因此，当 ', 'For ', 'Für '), inline('x>0'),
            text(' 时，导数为正，函数单调递增。', ', the derivative is positive, so the function is increasing.',
              ' ist die Ableitung positiv. Die Funktion ist dort also streng monoton steigend.')),
          paragraph(text('接下来试试：如果把函数换成 ', 'What happens if you use ', 'Was passiert, wenn Sie stattdessen '),
            inline('f(x)=x^3'), text('，结果会怎样？', ' instead?', ' einsetzen?')),
        ] },
      },
      {
        id: 'welcome-algebra', title: sample('矩阵与线性变换', 'Matrices and linear transformations', 'Matrizen und lineare Abbildungen'),
        category: sample('线性代数', 'Linear algebra', 'Lineare Algebra'), updatedAt: now - 86400000,
        content: { type: 'doc', content: [
          paragraph(text('从二维空间中的旋转开始，观察矩阵如何作用于一个向量。',
            'A rotation in the plane shows how a matrix transforms a vector.',
            'Eine Drehung in der Ebene zeigt, wie eine Matrix auf einen Vektor wirkt.')),
          { type: 'heading', attrs: { level: 2 }, content: [text('旋转矩阵', 'Rotation matrix', 'Drehmatrix')] },
          formula('R(\\theta)=\\begin{pmatrix}\\cos\\theta&-\\sin\\theta\\\\\\sin\\theta&\\cos\\theta\\end{pmatrix}'),
          paragraph(text('当旋转角度为 ', 'A rotation through ', 'Eine Drehung um '), inline('\\theta=\\frac{\\pi}{2}'),
            text(' 时，单位向量发生如下变化：', ' takes the first unit vector to the second.',
              ' bildet den ersten Einheitsvektor auf den zweiten ab.')),
          formula('R(\\pi/2)\\begin{pmatrix}1\\\\0\\end{pmatrix}=\\begin{pmatrix}0\\\\1\\end{pmatrix}'),
          paragraph(text('写下你的观察，或者插入一个新的矩阵继续推导。',
            'Write down what you notice or insert another matrix to continue.',
            'Notieren Sie Ihre Beobachtungen oder fügen Sie eine weitere Matrix ein.')),
        ] },
      },
    ],
  };
}

function upgradeExamples(workspace: Workspace) {
  const english = initialWorkspace().drafts;
  for (const language of ['zh', 'de'] as const) {
    for (const original of initialWorkspace(language).drafts) {
      const saved = workspace.drafts.find(draft => draft.id === original.id);
      if (!saved || saved.title !== original.title || saved.category !== original.category) continue;
      // Older editors sometimes emitted a null alignment on untouched equations.
      // Any other change to the text, math, marks or layout protects the draft.
      const content = JSON.stringify(saved.content, (key, value) =>
        key === 'alignment' && value === null ? undefined : value);
      if (content !== JSON.stringify(original.content)) continue;
      const replacement = english.find(draft => draft.id === saved.id)!;
      saved.title = replacement.title;
      saved.category = replacement.category;
      saved.content = replacement.content;
    }
  }
}

export function isDrawingAsset(value: unknown): value is DrawingAsset {
  if (!value || typeof value !== 'object') return false;
  const asset = value as DrawingAsset;
  return typeof asset.id === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(asset.id)
    && typeof asset.dataUrl === 'string' && asset.dataUrl.length <= 3 * 1024 * 1024
    && /^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/.test(asset.dataUrl)
    && Number.isFinite(asset.width) && asset.width > 0 && asset.width <= 8192
    && Number.isFinite(asset.height) && asset.height > 0 && asset.height <= 8192
    && typeof asset.caption === 'string' && asset.caption.length <= 1000
    && isDrawingData(asset.drawing);
}

function validNode(node: unknown, depth = 0, imageContents = new Map<string, string>()): node is JSONContent {
  if (!node || typeof node !== 'object' || depth > 64) return false;
  const value = node as JSONContent;
  const allowed = ['doc', 'paragraph', 'text', 'heading', 'mathInline', 'mathBlock', 'drawingImage', 'bulletList', 'orderedList', 'listItem', 'hardBreak', 'blockquote', 'horizontalRule'];
  if (!value.type || !allowed.includes(value.type)) return false;
  if (value.type === 'text' && typeof value.text !== 'string') return false;
  if (value.type === 'drawingImage') {
    const asset = value.attrs;
    if (!isDrawingAsset(asset)) return false;
    const previous = imageContents.get(asset.id);
    if (previous !== undefined && previous !== asset.dataUrl) return false;
    imageContents.set(asset.id, asset.dataUrl);
  }
  if (value.type === 'mathInline' || value.type === 'mathBlock') {
    if (typeof value.attrs?.latex !== 'string') return false;
    if (value.type === 'mathBlock' && !['display', 'align'].includes(value.attrs?.kind)) return false;
    if (value.type === 'mathBlock' && value.attrs.alignment != null && !['left', 'center', 'right', 'equals'].includes(value.attrs.alignment)) return false;
  }
  return !value.content || (Array.isArray(value.content) && value.content.every(child => validNode(child, depth + 1, imageContents)));
}

export function validateWorkspace(value: unknown): value is Workspace {
  if (!value || typeof value !== 'object') return false;
  const workspace = value as Workspace;
  return workspace.version === 1 && typeof workspace.activeId === 'string'
    && Array.isArray(workspace.drafts) && workspace.drafts.length > 0 && workspace.drafts.length <= 1000
    && new Set(workspace.drafts.map(draft => draft?.id)).size === workspace.drafts.length
    && workspace.drafts.every(draft => draft && typeof draft.id === 'string'
      && typeof draft.title === 'string' && typeof draft.category === 'string'
      && (draft.equationNumbering === undefined || ['chapter', 'section', 'continuous'].includes(draft.equationNumbering))
      && Number.isFinite(draft.updatedAt) && draft.content?.type === 'doc' && validNode(draft.content));
}

export function loadWorkspace(): { workspace: Workspace; snapshot: string | null | undefined; warning?: string } {
  let snapshot: string | null | undefined;
  try {
    snapshot = browserStorage.getItem(WORKSPACE_STORAGE_KEY);
    if (snapshot === null) return { workspace: initialWorkspace(), snapshot };
    const parsed: unknown = JSON.parse(snapshot);
    if (!validateWorkspace(parsed)) throw new Error('Invalid workspace');
    upgradeExamples(parsed);
    if (!parsed.drafts.some(draft => draft.id === parsed.activeId)) parsed.activeId = parsed.drafts[0].id;
    return { workspace: parsed, snapshot };
  } catch {
    return { workspace: initialWorkspace(), snapshot, warning: t(
      '无法读取本地草稿，已暂停保存。原数据未被覆盖；可恢复备份到当前窗口，再选择如何保存。',
      'Saving is paused because the local drafts could not be read. The original data remains unchanged. Restore a backup in this window, then choose how to save it.',
      'Das Speichern wurde angehalten, weil die lokalen Entwürfe nicht gelesen werden konnten. Die ursprünglichen Daten bleiben unverändert. Stellen Sie in diesem Fenster eine Sicherung wieder her und wählen Sie dann, wie Sie sie speichern möchten.',
    ) };
  }
}

/**
 * Detect stale windows before writing. `overwrite` is reserved for an explicit
 * recovery action; autosave and pagehide must always supply their last snapshot.
 * This is a conservative conflict guard, not a multi-window collaboration lock.
 */
export function saveWorkspace(
  workspace: Workspace,
  expectedSnapshot: string | null | undefined,
  options: { overwrite?: boolean } = {},
): WorkspaceSaveResult {
  try {
    if (!validateWorkspace(workspace)) return { status: 'error' };
    if (!options.overwrite && (expectedSnapshot === undefined || browserStorage.getItem(WORKSPACE_STORAGE_KEY) !== expectedSnapshot)) {
      return { status: 'conflict' };
    }
    const snapshot = JSON.stringify(workspace);
    browserStorage.setItem(WORKSPACE_STORAGE_KEY, snapshot);
    return { status: 'saved', snapshot };
  } catch { return { status: 'error' }; }
}

export function createDraft(title = t('未命名草稿', 'Untitled draft', 'Unbenannter Entwurf'), content?: JSONContent): Draft {
  return { id: crypto.randomUUID(), title, category: t('我的草稿', 'My drafts', 'Meine Entwürfe'), updatedAt: Date.now(),
    content: content ?? { type: 'doc', content: [{ type: 'paragraph' }] } };
}

export function downloadFile(name: string, content: string, type = 'text/plain;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url; link.download = name; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
