import type { MathfieldElement } from 'mathlive'
import { subscribeLanguage, t } from '../lib/i18n.ts'

// MathLive 0.111 supplies both the complete list of matches and their typeset
// previews, but has no suggestions yet when the prefix is just a backslash.
const nativeId = 'mathlive-suggestion-popover'
const starterCommands = [
  ['alpha', 'α'], ['beta', 'β'], ['gamma', 'γ'], ['lambda', 'λ'], ['mu', 'μ'],
  ['nu', 'ν'], ['sigma', 'σ'], ['sum', '∑'], ['int', '∫'],
]
const activeClass = 'ML__popover__current'

function glyphCandidate(command: string, glyph: string) {
  const item = document.createElement('li')
  item.dataset.command = '\\' + command
  item.setAttribute('role', 'button')
  const label = document.createElement('span')
  label.className = 'ML__popover__latex'
  label.textContent = item.dataset.command
  const symbol = document.createElement('span')
  symbol.className = 'ML__popover__command'
  symbol.textContent = glyph
  item.append(label, symbol)
  return item
}

function starterPanel() {
  const panel = document.createElement('div')
  const list = document.createElement('ul')
  for (const [command, glyph] of starterCommands) list.append(glyphCandidate(command, glyph))
  panel.append(list)
  return panel
}

// Keep MathLive's inline completion in first position. For \l in particular,
// short commands would otherwise push \lambda far beyond the first page.
function prioritizeSymbols(list: HTMLElement) {
  const items = new Map(Array.from(list.querySelectorAll<HTMLElement>('li[data-command]'),
    item => [item.dataset.command!.slice(1), item]))
  if (!items.has('lambda') || !items.has('lim')) return
  const first = list.firstElementChild
  if (!first) return
  const order = ['lambda', 'langle', 'lim', 'log', 'ln', 'leq', 'leftarrow', 'ldots']
  const preferred = order.map(name => items.get(name)).filter((item): item is HTMLElement => !!item && item !== first)
  first.after(glyphCandidate('ell', 'ℓ'), ...preferred)
}

export function candidatePosition(
  caret: Pick<DOMRect, 'top' | 'bottom' | 'right'>, width: number, height: number,
  viewport: { left: number; top: number; width: number; height: number },
) {
  const margin = 8
  const bottom = viewport.top + viewport.height - margin
  const right = viewport.left + viewport.width - margin
  const below = caret.bottom + margin
  const above = caret.top - height - margin
  // Prefer below the line even when typing in the lower half of the paper.
  return {
    left: Math.max(viewport.left + margin, Math.min(caret.right - 28, right - width)),
    top: Math.max(viewport.top + margin, below + height <= bottom ? below : above),
  }
}

function pageButton(direction: number, list: HTMLElement) {
  const button = document.createElement('button')
  button.type = 'button'
  button.tabIndex = -1
  button.textContent = direction < 0 ? '‹' : '›'
  button.addEventListener('click', event => {
    event.stopPropagation()
    list.scrollLeft += direction * Math.max(70, list.clientWidth - 120)
  })
  return button
}

function labelPanel(panel: HTMLElement) {
  panel.setAttribute('aria-label', t('数学命令候选', 'Math command suggestions', 'Vorschläge für mathematische Befehle'))
  panel.firstElementChild?.setAttribute('aria-label', t('上一组命令', 'Previous commands', 'Vorherige Befehle'))
  panel.lastElementChild?.setAttribute('aria-label', t('下一组命令', 'Next commands', 'Nächste Befehle'))
}

function formatPanel(panel: HTMLElement, list: HTMLElement) {
  panel.classList.add('md-candidates')
  panel.setAttribute('role', 'group')
  panel.removeAttribute('aria-hidden')
  if (panel.id === nativeId) prioritizeSymbols(list)
  const previous = pageButton(-1, list)
  const next = pageButton(1, list)
  panel.prepend(previous)
  panel.append(next)
  labelPanel(panel)
  // Keep the focus (and the partially typed command) in the editor.
  panel.addEventListener('pointerdown', event => event.preventDefault())
  const items = Array.from(list.querySelectorAll<HTMLElement>('li[data-command]'))
  const numberVisible = () => {
    const start = list.scrollLeft - 1
    const end = start + list.clientWidth + 2
    // Measure the row before changing any labels. Large prefixes can match
    // dozens of entries and alternating style writes and reads forces reflows.
    const visible = items.filter(item => item.offsetLeft >= start && item.offsetLeft + item.offsetWidth <= end)
    previous.disabled = start < 0
    next.disabled = end >= list.scrollWidth
    let digit = 0
    for (const item of items) {
      if (digit < 9 && item === visible[digit]) {
        const label = String(++digit)
        if (item.dataset.digit !== label) item.dataset.digit = label
      } else if (item.dataset.digit) delete item.dataset.digit
    }
  }
  list.addEventListener('scroll', numberVisible)
  list.addEventListener('wheel', event => {
    if (event.ctrlKey || event.shiftKey || Math.abs(event.deltaX) >= Math.abs(event.deltaY)
        || list.scrollWidth <= list.clientWidth) return
    event.preventDefault()
    list.scrollLeft += event.deltaY * (event.deltaMode === 1 ? 18 : 1)
  }, { passive: false })

  const resize = (revealCurrent = true) => {
    // Hiding both page controls for short lists gives the previews more room.
    const width = window.visualViewport?.width ?? window.innerWidth
    if (width <= 16) return
    panel.style.setProperty('--md-candidate-width', width - 16 + 'px')
    const available = panel.clientWidth - 8
    const overflow = items.length > 0 && items[items.length - 1].offsetLeft + items[items.length - 1].offsetWidth > available
    panel.classList.toggle('has-pages', overflow)
    const current = list.querySelector<HTMLElement>('.' + activeClass)
    if (revealCurrent && current && current.offsetLeft + current.offsetWidth > list.clientWidth)
      list.scrollLeft = current.offsetLeft - (list.clientWidth - current.offsetWidth) / 2
    numberVisible()
  }
  resize()
  return resize
}

export function attachCommandCandidates(field: MathfieldElement) {
  let panel: HTMLElement | null = null
  let resize: ((revealCurrent?: boolean) => void) | undefined
  let composing = false
  let scope: AbortController | undefined
  let nextFrame = 0

  function close() {
    if (panel && panel.id !== nativeId) panel.remove()
    if (panel) field.classList.remove('md-browsing-commands')
    panel = null
    resize = undefined
  }

  function position() {
    if (!panel?.isConnected || !field.isConnected) return
    const rect = field.shadowRoot?.querySelector('.ML__latex-caret')?.getBoundingClientRect()
      ?? field.getElementInfo(field.position)?.bounds ?? field.getBoundingClientRect()
    const area = window.visualViewport
    const viewport = {
      left: area?.offsetLeft ?? 0, top: area?.offsetTop ?? 0,
      width: area?.width ?? window.innerWidth, height: area?.height ?? window.innerHeight,
    }
    const { left, top } = candidatePosition(rect, panel.offsetWidth, panel.offsetHeight, viewport)
    panel.style.setProperty('--md-candidate-x', left + 'px')
    panel.style.setProperty('--md-candidate-y', top + 'px')
    panel.style.visibility = composing || rect.bottom < viewport.top || rect.top > viewport.top + viewport.height
      ? 'hidden' : 'visible'
  }

  function sync() {
    if (!scope || !field.isConnected || field.readOnly || field.mode !== 'latex') {
      close()
      return
    }
    // A native panel is recreated on every keystroke. Reuse it instead of
    // shadowing MathLive's filtering, command parsing or inline completion.
    const native = document.getElementById(nativeId)
    if (native && native === panel) return
    if (!native && field.selectionIsCollapsed && field.position > 0 &&
        field.getValue(field.position - 1, field.position) === '\\') {
      if (panel && panel.id !== nativeId) return
      close()
      panel = starterPanel()
      document.body.append(panel)
    } else {
      close()
      panel = native
    }
    const list = panel?.querySelector('ul')
    if (!panel || !list) return
    resize = formatPanel(panel, list)
    panel.addEventListener('click', event => {
      const item = (event.target as Element).closest<HTMLElement>('li[data-command]')
      // Do not let MathLive interpret a click on the scroll arrows as a choice.
      if (item) {
        event.stopImmediatePropagation()
        finish(item.dataset.command)
      } else if (!(event.target as Element).closest('button')) event.stopPropagation()
    }, { capture: true })
    position()
  }

  function refresh() {
    if (!scope || nextFrame) return
    nextFrame = requestAnimationFrame(() => {
      nextFrame = 0
      sync()
      position()
    })
  }

  function finish(command?: string) {
    close()
    field.executeCommand(['complete', 'reject'])
    if (command) field.insert(command, { mode: 'math', format: 'latex', selectionMode: 'placeholder' })
    field.dispatchEvent(new Event('input', { bubbles: true }))
  }

  function connect() {
    if (field.readOnly || scope) return
    scope = new AbortController()
    const { signal } = scope
    const unsubscribe = subscribeLanguage(() => { if (panel) labelPanel(panel) })
    signal.addEventListener('abort', () => { unsubscribe() })
    const observer = new MutationObserver(sync)
    observer.observe(document.body, { childList: true })
    signal.addEventListener('abort', () => observer.disconnect())
    const onResize = () => { resize?.(); refresh() }
    window.addEventListener('resize', onResize, { signal })
    window.addEventListener('scroll', refresh, { capture: true, signal })
    window.visualViewport?.addEventListener('resize', onResize, { signal })
    window.visualViewport?.addEventListener('scroll', refresh, { signal })
    refresh()
  }
  function disconnect() {
    scope?.abort()
    scope = undefined
    composing = false
    cancelAnimationFrame(nextFrame)
    nextFrame = 0
    close()
  }
  field.addEventListener('focus', connect)
  field.addEventListener('blur', disconnect)
  field.addEventListener('unmount', disconnect)
  field.addEventListener('selection-change', refresh)
  field.addEventListener('input', refresh)
  field.addEventListener('mode-change', refresh)
  field.addEventListener('compositionstart', () => { composing = true; position() })
  field.addEventListener('compositionend', () => { composing = false; refresh() })
  field.addEventListener('keydown', event => {
    if (field.readOnly || field.mode !== 'latex' || composing || event.isComposing || event.keyCode === 229 ||
        event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return
    const consume = () => { event.preventDefault(); event.stopImmediatePropagation() }
    if (event.key === 'Escape') {
      consume()
      finish()
      return
    }
    const digit = /^[1-9]$/.test(event.key)
    if (digit) {
      // A quick key can arrive before the first animation frame or just after
      // a resize. Use the actual visible choices, never stale page numbers.
      sync()
      if (panel?.isConnected) {
        resize?.(false)
        position()
      }
    }
    if (!panel?.isConnected || panel.style.visibility === 'hidden') return
    if (digit) {
      const selected = panel.querySelector<HTMLElement>('[data-digit="' + event.key + '"]')
      if (selected) {
        consume()
        finish(selected.dataset.command)
      }
      return
    }
    const backwards = event.key === 'ArrowLeft' || event.key === 'ArrowUp'
    if (backwards || event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      consume()
      // Follow the displayed order, including related commands such as \ell.
      // The untouched inline suffix still belongs to MathLive's first match.
      const choices = Array.from(panel.querySelectorAll('li'))
      const active = choices.findIndex(item => item.classList.contains(activeClass))
      const step = backwards ? -1 : 1
      const next = ((active < 0 && backwards ? 0 : active) + step + choices.length) % choices.length
      choices[active]?.classList.remove(activeClass)
      choices[next].classList.add(activeClass)
      choices[next].scrollIntoView({ block: 'nearest', inline: 'nearest' })
      field.classList.add('md-browsing-commands')
    } else if (field.classList.contains('md-browsing-commands') && ['Enter', 'Tab', ' '].includes(event.key)) {
      const active = panel.querySelector<HTMLElement>('.' + activeClass)
      if (active) {
        consume()
        finish(active.dataset.command)
      }
    }
  }, true)
}
