// Small things the cards are made of: elements, icons, buttons, text that rolls. Knows nothing about maps.
import { motionOn } from './motion'

export const EASE = 'cubic-bezier(.3,.7,.2,1)'
const svg = (d: string, box = 16): string => `<svg viewBox="0 0 ${box} ${box}" aria-hidden="true">${d}</svg>`
export const ICON = {
  play: svg('<path d="M5.4 3.4v9.2l7.4-4.6z" fill="currentColor" stroke="none"/>'),
  stop: svg('<path d="M5.6 4v8M10.4 4v8" stroke-width="2.2"/>'),
  in: svg('<path d="M8 3.5v9M3.5 8h9"/>'),
  out: svg('<path d="M3.5 8h9"/>'),
  star: '<svg class="st" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.8l1.9 3.9 4.3.6-3.1 3 .7 4.3L8 11.6l-3.8 2 .7-4.3-3.1-3 4.3-.6z"/></svg>',
  home: svg('<circle cx="3.8" cy="12.2" r="1.7"/><circle cx="12.2" cy="3.8" r="1.7"/><path pathLength="1" d="M5.5 12.2h4.2a2.1 2.1 0 000-4.2H6.3a2.1 2.1 0 010-4.2h4.2"/>'),
  big: svg('<path d="M9.5 2.8h3.7v3.7M13 3L9.3 6.7M6.5 13.2H2.8V9.5M3 13l3.7-3.7"/>'),
  l: svg('<path d="M10 3L5 8l5 5"/>'),
  r: svg('<path d="M6 3l5 5-5 5"/>'),
  x: svg('<path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/>'),
  phone: svg('<rect x="4.2" y="1.8" width="7.6" height="12.4" rx="1.9"/><path d="M7 11.9h2"/>'),
  copy: svg('<rect x="5.5" y="5.5" width="8" height="8" rx="1.8"/><path d="M10.5 5.5V4.3a1.8 1.8 0 00-1.8-1.8H4.3a1.8 1.8 0 00-1.8 1.8v4.4a1.8 1.8 0 001.8 1.8h1.2"/>'),
  ok: svg('<path d="M3.5 8.5l3 3 6-7"/>'),
  eat: svg('<path d="M7 3v7a2.5 2.5 0 005 0V3M9.5 12.5V21M9.5 3v6M17 21v-7M17 14c-1.8 0-2.5-1.6-2.5-5S15.6 3 17 3z"/>', 24),
  cafe: svg('<path d="M4.5 9h12v6a4 4 0 01-4 4h-4a4 4 0 01-4-4zM16.5 10.5h1.5a2.5 2.5 0 010 5h-1.5M8 3v2.5M12.5 3v2.5"/>', 24),
  see: svg('<path d="M12 21s-6.5-5.7-6.5-11a6.5 6.5 0 0113 0c0 5.3-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>', 24),
  transit: svg('<rect x="3.3" y="2.3" width="9.4" height="9.2" rx="2.4"/><path d="M3.3 7.6h9.4M5 13.7l1.2-2.2M11 13.7l-1.2-2.2M5.9 9.6h.3M9.8 9.6h.3"/>'),
  foot: svg('<circle cx="8.7" cy="2.7" r="1.3" fill="currentColor" stroke="none"/><path d="M8.3 5.4L7.3 9l2.3 1.9.6 3.3M7.3 9l-.9 2.4-2 2.7M8.3 5.4L5.7 6.7 5.2 8.9M8.5 6.3l1.4 1.7 1.9.5"/>'),
  bike: svg('<circle cx="3.7" cy="10.8" r="2.5"/><circle cx="12.3" cy="10.8" r="2.5"/><path d="M3.7 10.8L6 6.3h4.3l2 4.5M6 6.3l2.2 4.5 2.1-4.5M5 4.6h1.8M10.3 6.3L9.7 4.2h1.7"/>'),
  car: svg('<path d="M2.5 11.5V8.6l1.5-3.7a1 1 0 01.9-.6h6.2a1 1 0 01.9.6l1.5 3.7v2.9zM2.7 8.4h10.6M4 11.5v1.2M12 11.5v1.2"/><path d="M4.9 10h.4M10.7 10h.4" stroke-width="1.8"/>'),
}
export type IconName = keyof typeof ICON

export const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text) e.textContent = text
  // Pictures come from other sites: they need not know where they are shown
  if (tag === 'img') (e as HTMLImageElement).referrerPolicy = 'no-referrer'
  return e
}
const SVG = 'http://www.w3.org/2000/svg'
export const sel = (tag: string, at: Record<string, string | number> = {}, text = ''): SVGElement => {
  const e = document.createElementNS(SVG, tag)
  for (const [k, v] of Object.entries(at)) e.setAttribute(k, String(v))
  if (text) e.textContent = text
  return e
}
export const icon = (k: IconName): SVGElement => {
  const t = document.createElement('template')
  t.innerHTML = ICON[k]
  return t.content.firstElementChild as unknown as SVGElement
}
export const btn = (cls: string, k: IconName | null, title: string, fn: () => void): HTMLButtonElement => {
  const b = el('button', cls)
  b.type = 'button'
  b.title = title
  b.setAttribute('aria-label', title)
  if (k) b.append(icon(k))
  b.addEventListener('click', fn)
  return b
}
/** Can be pressed as a whole, and its text can still be selected, which a button does not allow. A drag is not a press */
export const tap = (e: HTMLElement, fn: () => void): void => {
  e.tabIndex = 0
  e.setAttribute('role', 'button')
  let from: [number, number] = [0, 0]
  e.addEventListener('pointerdown', (x) => (from = [x.clientX, x.clientY]))
  e.addEventListener('click', (x) => {
    if (x.detail && Math.hypot(x.clientX - from[0], x.clientY - from[1]) > 5) return
    fn()
  })
  e.addEventListener('keydown', (x) => {
    if (x.target !== e || (x.key !== 'Enter' && x.key !== ' ')) return
    x.preventDefault()
    fn()
  })
}
/** A row of buttons, one of them chosen */
export const strip = (names: readonly string[], label: string, on: (i: number) => void, at = 0): HTMLElement => {
  const g = el('div', 'tp-seg')
  g.setAttribute('role', 'group')
  g.setAttribute('aria-label', label)
  names.forEach((n, i) => {
    const b = el('button', '', n)
    b.type = 'button'
    b.setAttribute('aria-pressed', String(i === at))
    b.addEventListener('click', () => {
      if (b.getAttribute('aria-pressed') === 'true') return
      for (const x of g.children) x.setAttribute('aria-pressed', String(x === b))
      on(i)
    })
    g.append(b)
  })
  return g
}
/** '40 min', '1 h 5 min': large numbers, small units */
export const big = (into: HTMLElement, s: string): void => into.replaceChildren(...(s.match(/[\d.,:]+|[^\d]+/g) ?? []).map((x) => x.trim()).filter(Boolean).map((x) => (/^\d/.test(x) ? document.createTextNode(x) : el('u', '', x))))
export const anim = (e: Element, k: Keyframe[], o: KeyframeAnimationOptions): Animation | null => (motionOn() ? e.animate(k, { easing: EASE, ...o }) : null)
export const flag = (e: Element, name: string, on: boolean): void => {
  if (e.hasAttribute(name) !== on) e.toggleAttribute(name, on)
}

/** Other text: the old one rolls out at the top, the new one in from below. Same key: nothing happens; soft false: at once. Did it change? */
const said = new WeakMap<Element, string>()
export function roll(e: HTMLElement, key: string, make: () => (Node | string)[], soft: boolean, delay = 0): boolean {
  if (said.get(e) === key) return false
  said.set(e, key)
  if (!soft || !e.isConnected || !motionOn()) {
    e.replaceChildren(...make())
    return true
  }
  const box = document.createElement('x-rl')
  const a = document.createElement('x-r')
  const b = document.createElement('x-r')
  // Changed again while it rolls: goes on from the one that is rolling in
  a.append(...[...(e.querySelector(':scope > x-rl > :last-child') ?? e).childNodes])
  b.append(...make())
  box.append(a, b)
  e.replaceChildren(box)
  const o: KeyframeAnimationOptions = { duration: 380, delay, easing: EASE, fill: 'both' }
  a.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateY(-90%)', opacity: 0 }], o)
  b.animate([{ transform: 'translateY(90%)', opacity: 0 }, { transform: 'none', opacity: 1 }], o).onfinish = () => {
    if (box.parentNode === e) e.replaceChildren(...b.childNodes)
  }
  return true
}
/** Wait a moment; not at all with reduced motion */
export const beat = (ms: number): Promise<void> => new Promise((r) => (motionOn() ? setTimeout(r, ms) : r()))
