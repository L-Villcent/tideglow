// A frame is a document of its own: keys, wheel and presses in it never reach the page. Shortcuts, Escape, menus that close on a press outside and chats
// that stop following when somebody scrolls would all fail there, so these events are sent once more from the frame's place in the page.
// What the page prevents is prevented inside as well.
const EDIT = 'textarea, input:not([type=range]):not([type=checkbox]):not([type=radio]):not([type=button])'
/** Shortcuts of text fields stay inside */
const EDIT_KEYS = new Set(['KeyA', 'KeyC', 'KeyV', 'KeyX', 'KeyY', 'KeyZ'])
const SCROLL_KEYS = new Set(['PageUp', 'PageDown', 'Home', 'End', 'ArrowUp', 'ArrowDown'])

function outward(e: KeyboardEvent, editing: boolean, used: boolean): boolean {
  if (e.key === 'Escape' || /^F\d{1,2}$/.test(e.key)) return true
  if (e.ctrlKey || e.metaKey) return !(EDIT_KEYS.has(e.code) && !e.shiftKey && !e.altKey)
  return e.altKey || (SCROLL_KEYS.has(e.key) && !editing && !used)
}

// Files dragged over a frame would be taken by it. Let the mouse pass through frames until the dragging is over
const muted = new Set<HTMLElement>()
let timer: ReturnType<typeof setTimeout> | undefined
const later = () => {
  clearTimeout(timer)
  timer = setTimeout(() => {
    for (const f of muted) f.style.pointerEvents = ''
    muted.clear()
    removeEventListener('dragover', later, true)
  }, 600)
}

export function relay(doc: Document, frame: HTMLIFrameElement, el: HTMLElement): void {
  const pass = (e: Event, copy: Event) => {
    el.dispatchEvent(copy)
    if (!copy.defaultPrevented) return
    e.preventDefault()
    e.stopPropagation()
  }
  const at = (e: MouseEvent) => {
    const r = frame.getBoundingClientRect()
    const { screenX, screenY, button, buttons, ctrlKey, shiftKey, altKey, metaKey } = e
    return { bubbles: true, composed: true, cancelable: true, clientX: e.clientX + r.x, clientY: e.clientY + r.y, screenX, screenY, button, buttons, ctrlKey, shiftKey, altKey, metaKey }
  }
  const edits = (t: EventTarget | null) => !!(t as Element | null)?.matches?.(EDIT)
  doc.addEventListener('keydown', (e) => {
    if (e.isComposing || e.keyCode === 229) return
    const t = e.target as Element | null
    if (!outward(e, edits(t), !!t?.matches?.('input, select, [role=radio], [role=slider]'))) return
    const { key, code, ctrlKey, shiftKey, altKey, metaKey, repeat } = e
    pass(e, new KeyboardEvent('keydown', { key, code, ctrlKey, shiftKey, altKey, metaKey, repeat, bubbles: true, composed: true, cancelable: true }))
  }, true)
  doc.addEventListener('wheel', (e) => el.dispatchEvent(new WheelEvent('wheel', { ...at(e), deltaX: e.deltaX, deltaY: e.deltaY, deltaMode: e.deltaMode })), { passive: true })
  for (const type of ['pointerdown', 'pointerup', 'pointercancel'] as const)
    doc.addEventListener(type, (e) => pass(e, new PointerEvent(type, { ...at(e), pointerId: e.pointerId, pointerType: e.pointerType, isPrimary: e.isPrimary })), true)
  for (const type of ['dragenter', 'dragover', 'drop'] as const)
    doc.addEventListener(type, (e) => {
      if (!e.dataTransfer || ![...e.dataTransfer.types].includes('Files')) return
      e.preventDefault()
      if (!muted.size) addEventListener('dragover', later, true)
      muted.add(frame)
      frame.style.pointerEvents = 'none'
      later()
    })
}
