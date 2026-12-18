import { Node as TiptapNode, type Editor } from '@tiptap/core'
import { NodeSelection } from '@tiptap/pm/state'
import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import type { Decoration, NodeView } from '@tiptap/pm/view'
import { defaultDrawingCaption, type DrawingAsset } from '../lib/drawing'
import { t } from '../lib/i18n.ts'
import { isDrawingAsset } from '../lib/storage'
import { drawingFilename } from '../lib/latex'

export type DrawingRuntime = {
  readOnly: boolean
  views: Set<{ refresh: () => void }>
  onEdit: (asset: DrawingAsset, pos: number) => void
}

class DrawingView implements NodeView {
  dom: HTMLElement
  private image: HTMLImageElement
  private caption: HTMLElement
  private figureNumber: HTMLElement
  private captionText: Text
  private editButton: HTMLButtonElement
  private downloadButton: HTMLButtonElement
  private abort = new AbortController()
  private registration: { refresh: () => void }

  constructor(private node: ProseMirrorNode, private editor: Editor, private getPos: () => number | undefined, private runtime: DrawingRuntime, decorations: readonly Decoration[]) {
    this.dom = document.createElement('figure')
    this.dom.className = 'drawing-node'
    this.dom.contentEditable = 'false'
    this.dom.dataset.testid = 'drawing-image'
    this.image = document.createElement('img')
    this.image.className = 'drawing-image'
    this.image.draggable = false
    this.caption = document.createElement('figcaption')
    this.caption.className = 'drawing-caption'
    this.figureNumber = document.createElement('span')
    this.figureNumber.className = 'drawing-number'
    this.captionText = document.createTextNode('')
    this.caption.append(this.figureNumber, this.captionText)
    const actions = document.createElement('div')
    actions.className = 'drawing-actions'
    this.editButton = document.createElement('button')
    this.editButton.type = 'button'
    this.downloadButton = document.createElement('button')
    this.downloadButton.type = 'button'
    actions.append(this.editButton, this.downloadButton)
    this.dom.append(this.image, this.caption, actions)
    this.registration = { refresh: () => this.refresh() }
    runtime.views.add(this.registration)
    this.refresh(decorations)

    const options = { signal: this.abort.signal }
    this.dom.addEventListener('mousedown', event => {
      event.preventDefault()
      const pos = this.getPos()
      if (pos === undefined) return
      this.editor.view.dispatch(this.editor.state.tr.setSelection(NodeSelection.create(this.editor.state.doc, pos)))
      if (!(event.target instanceof Element && event.target.closest('button'))) this.editor.view.focus()
    }, options)
    this.editButton.addEventListener('click', event => {
      event.preventDefault()
      const pos = this.getPos()
      if (pos !== undefined && !runtime.readOnly) runtime.onEdit(this.node.attrs as DrawingAsset, pos)
    }, options)
    this.image.addEventListener('dblclick', event => {
      event.preventDefault()
      const pos = this.getPos()
      if (pos !== undefined && !runtime.readOnly) runtime.onEdit(this.node.attrs as DrawingAsset, pos)
    }, options)
    this.downloadButton.addEventListener('click', event => {
      event.preventDefault()
      const asset = this.node.attrs as DrawingAsset
      const link = document.createElement('a')
      link.href = asset.dataUrl
      link.download = drawingFilename(asset.id).split('/').pop()!
      link.click()
    }, options)
  }

  private refresh(decorations?: readonly Decoration[]) {
    const asset = this.node.attrs as DrawingAsset
    // Read-only mode changes call refresh without changing the current decorations.
    if (decorations) {
      const label = decorations.find(item => item.spec.figureLabel !== undefined)?.spec.figureLabel
      this.figureNumber.textContent = label ?? ''
      this.figureNumber.hidden = !label
    }
    if (this.image.getAttribute('src') !== asset.dataUrl) this.image.src = asset.dataUrl
    this.image.alt = asset.caption || defaultDrawingCaption()
    this.figureNumber.setAttribute('aria-label', t('图号', 'Figure number', 'Abbildungsnummer'))
    this.editButton.textContent = t('编辑画图', 'Edit drawing', 'Bearbeiten')
    this.editButton.setAttribute('aria-label', t('编辑这张手绘图', 'Edit this drawing', 'Diese Zeichnung bearbeiten'))
    this.downloadButton.textContent = t('下载 PNG', 'Download PNG', 'PNG herunterladen')
    this.downloadButton.setAttribute('aria-label', t('下载这张手绘图 PNG', 'Download this drawing as PNG', 'Diese Zeichnung als PNG herunterladen'))
    this.image.width = asset.width
    this.image.height = asset.height
    this.captionText.data = (!this.figureNumber.hidden && asset.caption ? '  ' : '') + asset.caption
    this.caption.hidden = this.figureNumber.hidden && !asset.caption
    this.editButton.hidden = this.runtime.readOnly
    this.dom.dataset.drawingId = asset.id
  }
  update(node: ProseMirrorNode, decorations: readonly Decoration[]) {
    if (node.type !== this.node.type) return false
    this.node = node
    this.refresh(decorations)
    return true
  }
  selectNode() { this.dom.classList.add('drawing-node-selected') }
  deselectNode() { this.dom.classList.remove('drawing-node-selected') }
  stopEvent(event: Event) { return event.target instanceof Element && Boolean(event.target.closest('button')) }
  ignoreMutation() { return true }
  destroy() { this.abort.abort(); this.runtime.views.delete(this.registration) }
}

export function createDrawingExtension(runtime: DrawingRuntime) {
  return TiptapNode.create({
    name: 'drawingImage',
    group: 'block',
    atom: true,
    selectable: true,
    addAttributes: () => ({
      id: { default: '', rendered: false },
      dataUrl: { default: '', rendered: false },
      width: { default: 1000, rendered: false },
      height: { default: 600, rendered: false },
      drawing: { default: null, rendered: false },
      caption: { default: '', rendered: false },
    }),
    parseHTML: () => [{
      tag: 'figure[data-drawing-image]',
      getAttrs(element) {
        try {
          const asset: unknown = JSON.parse(element.getAttribute('data-drawing-asset') ?? 'null')
          return isDrawingAsset(asset) ? asset as unknown as Record<string, unknown> : false
        } catch { return false }
      },
    }],
    renderHTML: ({ node }) => ['figure', { 'data-drawing-image': '', 'data-drawing-asset': JSON.stringify(node.attrs) },
      ['img', { src: node.attrs.dataUrl, alt: node.attrs.caption || defaultDrawingCaption(), width: node.attrs.width, height: node.attrs.height }],
      ['figcaption', {}, node.attrs.caption || ''],
    ],
    addNodeView() { return ({ node, editor, getPos, decorations }) => new DrawingView(node, editor, getPos, runtime, decorations) },
  })
}
