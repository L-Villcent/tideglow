// The menu of a formula: copy it as LaTeX, or as something Word turns into a formula. Opens with a right click, a long press or the menu key.
// It has a shadow root of its own, so the styles of the page do not get in, and takes its two colours from where the formula is.
import css from './menu.css'
import { mathml, texOf } from './tex'
import type { Say } from './words'

let sheet: CSSStyleSheet | null = null
let shut: (() => void) | null = null
const ICON = {
  copy: '<rect x="5.5" y="5.5" width="8" height="8" rx="1.8"/><path d="M10.5 5.5V4.3a1.8 1.8 0 00-1.8-1.8H4.3a1.8 1.8 0 00-1.8 1.8v4.4a1.8 1.8 0 001.8 1.8h1.2"/>',
  ok: '<path d="M3.5 8.5l3 3 6-7"/>',
  no: '<path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/>',
}
const svg = (d: string): string => `<svg viewBox="0 0 16 16" aria-hidden="true">${d}</svg>`

/** What lies behind an element, also across shadow roots */
function ground(e: Element): string {
  for (let n: Element | null = e; n; n = n.parentElement ?? (n.getRootNode() as ShadowRoot).host ?? null) {
    const c = getComputedStyle(n).backgroundColor
    if (c && c !== 'transparent' && !/(?:,|\/)\s*0(?:\.\d+)?\)$/.test(c)) return c
  }
  return 'Canvas'
}
async function copy(text: string | null): Promise<boolean> {
  if (!text) return false
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const t = document.createElement('textarea')
    t.value = text
    t.style.cssText = 'position:fixed;opacity:0'
    document.body.append(t)
    t.select()
    const ok = document.execCommand('copy')
    t.remove()
    return ok
  }
}

/** u: the formula ([data-tex]); back: gets the keyboard focus again */
export function formulaMenu(e: MouseEvent, u: HTMLElement, say: Say, back: HTMLElement | null = null): void {
  const root = u.getRootNode() as Document | (ShadowRoot & { getSelection?(): Selection | null })
  // With something selected, people want the browser's own menu
  if (e.defaultPrevented || u.dataset.bad !== undefined || u.dataset.wait !== undefined || root.getSelection?.()?.toString() || document.getSelection()?.toString()) return
  e.preventDefault()
  shut?.()
  const src = texOf(u)
  const host = document.createElement('div')
  host.className = 'tg-math-menu'
  const at = host.attachShadow({ mode: 'open' })
  if (!sheet) (sheet = new CSSStyleSheet()).replaceSync(css)
  at.adoptedStyleSheets = [sheet]
  const box = document.createElement('div')
  box.className = 'menu'
  box.setAttribute('role', 'menu')
  box.setAttribute('aria-label', say.menu)
  box.style.setProperty('--ink', getComputedStyle(u).color)
  box.style.setProperty('--ground', ground(u))
  const item = (label: string, text: () => string | null): HTMLButtonElement => {
    const b = document.createElement('button')
    const put = (d: string, s: string): void => {
      b.innerHTML = svg(d)
      b.append(s)
    }
    b.type = 'button'
    b.setAttribute('role', 'menuitem')
    put(ICON.copy, label)
    b.addEventListener('click', () => void copy(text()).then((ok) => {
      put(ok ? ICON.ok : ICON.no, ok ? say.copied : say.notCopied)
      b.setAttribute('role', 'status')
      setTimeout(close, ok ? 700 : 1600)
    }))
    return b
  }
  const items = [item(say.copyTex, () => src), item(say.copyWord, () => mathml(src))]
  box.append(...items)
  at.append(box)
  // Above dialogs, too, where the browser can do that
  host.setAttribute('popover', 'manual')
  document.body.append(host)
  host.showPopover?.()
  const keyboard = !e.clientX && !e.clientY
  const r = u.getBoundingClientRect()
  const [x, y] = keyboard ? [r.left, r.bottom + 4] : [e.clientX, e.clientY]
  const m = box.getBoundingClientRect()
  box.style.left = `${Math.max(8, Math.min(x, innerWidth - m.width - 8))}px`
  box.style.top = `${y + m.height + 8 > innerHeight ? Math.max(8, y - m.height) : y}px`
  if (keyboard) items[0]!.focus()
  const away = (x: Event): void => {
    if (!x.composedPath().includes(host)) close()
  }
  const key = (k: KeyboardEvent): void => {
    const i = items.indexOf(at.activeElement as HTMLButtonElement)
    const to = { ArrowDown: i + 1, ArrowUp: i < 0 ? items.length - 1 : i - 1 + items.length, Home: 0, End: items.length - 1 }[k.key]
    if (k.key === 'Escape' || k.key === 'Tab') close(true)
    else if (to !== undefined) items[to % items.length]!.focus()
    else return
    k.preventDefault()
    k.stopPropagation()
  }
  const gone = new AbortController()
  const o = { capture: true, signal: gone.signal }
  addEventListener('pointerdown', away, o)
  addEventListener('wheel', away, { ...o, passive: true })
  addEventListener('keydown', key, o)
  addEventListener('blur', () => close(), { signal: gone.signal })
  addEventListener('resize', () => close(), { signal: gone.signal })
  function close(focus = false): void {
    if (shut === close) shut = null
    gone.abort()
    host.remove()
    if (focus || keyboard) back?.focus()
  }
  shut = close
}
