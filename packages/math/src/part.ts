// What the three cards share: the line with the title, sliders, placing a formula, telling a press from a drag.
import { motionOn } from './motion'
import type { Spec } from './spec'
import { plainTex, tex } from './tex'
import type { Say } from './words'

export const EASE = 'cubic-bezier(.3,.7,.2,1)'
export const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text) e.textContent = text
  return e
}
const svg = (d: string): string => `<svg viewBox="0 0 16 16" aria-hidden="true">${d}</svg>`
export const PLAY = svg('<path d="M5.2 3.1v9.8l7.6-4.9z" fill="currentColor" stroke="none"/>')
export const PAUSE = svg('<path d="M5.5 3.5v9M10.5 3.5v9" stroke-width="2.2"/>')
export const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

/** Typesets a formula into e, or shows its source if that does not work. data-tex is the source without marks, for copying */
export function put(e: HTMLElement, t: string, block = false): HTMLElement {
  const h = tex(t, block)
  if (e.dataset.src === t && (e.dataset.bad === undefined) === (h !== null)) return e
  e.dataset.src = t
  e.dataset.tex = plainTex(t)
  e.setAttribute('role', 'math')
  e.setAttribute('aria-label', e.dataset.tex)
  e.toggleAttribute('data-bad', h === null)
  if (h !== null) e.innerHTML = h
  else e.replaceChildren(el('code', '', plainTex(t).replace(/^\\displaystyle /, '')))
  return e
}
export const kx = (t: string, block = false): HTMLElement => put(el('span', 'kx'), t, block)
/** A sentence with formulas in $…$ */
export function prose(e: HTMLElement, s: string): void {
  if (e.dataset.say === s) return
  e.dataset.say = s
  e.replaceChildren(...s.split(/(\$[^$\n]+\$)/).filter(Boolean).map((x) => (x.length > 2 && x.startsWith('$') && x.endsWith('$') ? kx(x.slice(1, -1).trim()) : document.createTextNode(x))))
}

/** A press, or Enter. A drag is not a press */
export function tap(e: HTMLElement, fn: () => void): void {
  let from: [number, number] = [0, 0]
  e.addEventListener('pointerdown', (x) => (from = [x.clientX, x.clientY]))
  e.addEventListener('click', (x) => {
    if (x.detail && Math.hypot(x.clientX - from[0], x.clientY - from[1]) > 4) return
    fn()
  })
  e.addEventListener('keydown', (x) => {
    if (x.target !== e || (x.key !== 'Enter' && x.key !== ' ')) return
    x.preventDefault()
    fn()
  })
}

export interface Slide {
  el: HTMLElement
  set(min: number, max: number, step: number, v: number): void
}
/** A slider: press, drag, arrow keys */
export function slider(name: string, on: (v: number) => void): Slide {
  const e = el('div', 'sl')
  e.append(el('i'))
  e.tabIndex = 0
  e.setAttribute('role', 'slider')
  e.setAttribute('aria-label', name)
  let [min, max, step, v] = [0, 1, 1, 0]
  const show = () => {
    e.style.setProperty('--f', String(Math.min(1, Math.max(0, (v - min) / (max - min)))))
    e.setAttribute('aria-valuemin', String(min))
    e.setAttribute('aria-valuemax', String(max))
    e.setAttribute('aria-valuenow', String(v))
  }
  const to = (n: number) => {
    // Steps are counted from the lower end, which need not be a multiple of the step itself
    n = +Math.min(max, Math.max(min, n >= max ? max : min + Math.round((n - min) / step) * step)).toFixed(9)
    if (n === v) return
    v = n
    show()
    on(v)
  }
  const at = (x: number) => {
    const b = e.getBoundingClientRect()
    to(min + ((max - min) * (x - b.left - 8)) / Math.max(1, b.width - 16))
  }
  e.addEventListener('pointerdown', (x) => {
    if (x.button) return
    x.preventDefault()
    e.focus({ focusVisible: false } as FocusOptions)
    e.setPointerCapture(x.pointerId)
    e.dataset.held = ''
    at(x.clientX)
  })
  e.addEventListener('pointermove', (x) => 'held' in e.dataset && at(x.clientX))
  for (const k of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) e.addEventListener(k, () => delete e.dataset.held)
  e.addEventListener('keydown', (k) => {
    const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 10, PageDown: -10 }[k.key]
    if (k.key === 'Home') to(min)
    else if (k.key === 'End') to(max)
    else if (d) to(v + d * step)
    else return
    k.preventDefault()
    k.stopPropagation()
  })
  return {
    el: e,
    set(a, b, s, n) {
      if (a === min && b === max && s === step && n === v) return
      ;[min, max, step, v] = [a, b, s, n]
      show()
    },
  }
}

export interface PartEnv {
  /** What outlives the card: where sliders are, what to solve for */
  kept: Record<string, number>
  /** Its height may have changed */
  changed(): void
  readonly say: Say
}
/** Where light goes, in the window */
export interface Lit {
  left: number
  top: number
  right: number
  bottom: number
}

/** Have the given numbers changed? While they are written they come one by one. What a person moved stays */
export function given(was: Record<string, number | undefined>, list: readonly { id: string; value?: number }[]): boolean {
  let moved = false
  for (const x of list) {
    if (x.id in was && was[x.id] === x.value) continue
    was[x.id] = x.value
    moved = true
  }
  return moved
}

export abstract class Part<S extends Spec = Spec> {
  readonly el = el('figure', 'sumc')
  protected readonly head = el('header', 'c-h')
  private readonly h3 = el('h3')
  private readonly sub = el('span')
  protected dead = false

  constructor(
    protected spec: S,
    protected readonly env: PartEnv,
  ) {
    this.el.dataset.kind = spec.kind
    this.head.append(this.h3, this.sub)
  }
  take(s: S): void {
    this.spec = s
    if (this.h3.textContent !== s.title) this.h3.textContent = s.title
    prose(this.sub, s.note)
    this.sub.hidden = !s.note
    this.fill()
    this.layout()
  }
  /** Builds or changes it to what it is about now; elements that are there stay */
  protected abstract fill(): void
  /** Its width or its content changed */
  abstract layout(): void
  /** Another font has come: everything has to be measured again */
  again(): void {
    this.layout()
  }
  /** What comes out of the light one after the other */
  abstract parts(): HTMLElement[]
  /** The shapes of the light on it: a formula is one */
  lit(p: HTMLElement): Lit[] {
    if (p !== this.head) return [ink(p)]
    return [...p.children].filter((e) => !(e as HTMLElement).hidden).map(ink)
  }
  dispose(): void {
    this.dead = true
    this.el.remove()
  }
  protected get still(): boolean {
    return !motionOn()
  }
}

/** Numbers wider than their column make all numbers of the row smaller */
export function fitNumbers(row: HTMLElement): void {
  row.style.removeProperty('--nk')
  let k = 1
  for (const e of row.querySelectorAll<HTMLElement>('strong:not([hidden])')) {
    // Only the number itself gets smaller, not its unit and the button
    const n = e.firstElementChild!.getBoundingClientRect().width
    const over = e.scrollWidth - e.clientWidth
    if (over > 0 && n) k = Math.min(k, (n - over - 4) / n)
  }
  if (k < 1) row.style.setProperty('--nk', Math.max(0.5, k).toFixed(3))
}

/** The area its letters take, not the whole cell */
export function ink(e: Element): Lit {
  const k = [...e.querySelectorAll('.kx, svg, b, span, small, p, .sl')].concat(e.matches('.kx, svg, b, span, small, p, h3') ? [e] : []).map((x) => x.getBoundingClientRect()).filter((r) => r.width > 2 && r.height > 2)
  if (!k.length) return e.getBoundingClientRect()
  return { left: Math.min(...k.map((r) => r.left)), top: Math.min(...k.map((r) => r.top)), right: Math.max(...k.map((r) => r.right)), bottom: Math.max(...k.map((r) => r.bottom)) }
}
