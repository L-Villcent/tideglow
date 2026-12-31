// A derivation: every step in full, equals signs aligned. When it plays, the letters of a line come down into the next one, and what changes sides goes
// around the others.
import { fly, leaves, match } from './letters'
import { breakAt } from './lines'
import { el, ink, kx, type Lit, Part, PAUSE, PLAY, prose, sleep, tap } from './part'
import type { DeriveSpec } from './spec'

interface Row {
  el: HTMLElement
  m: HTMLElement
  why: HTMLElement
  tex: string
}
const D = '\\displaystyle '

export class Derive extends Part<DeriveSpec> {
  private readonly btn = el('button', 'play')
  private readonly list = el('div', 'sv')
  private readonly rows: Row[] = []
  private on = false
  /** Changes whenever a running animation no longer counts */
  private turn = 0
  private w = 0
  private wide = 0

  constructor(...a: ConstructorParameters<typeof Part<DeriveSpec>>) {
    super(...a)
    this.btn.type = 'button'
    this.label(false)
    this.btn.addEventListener('click', () => (this.on ? this.halt() : void this.run()))
    this.head.append(this.btn)
    this.el.append(this.head, this.list)
    this.take(this.spec)
  }
  private label(on: boolean): void {
    this.btn.innerHTML = on ? PAUSE : PLAY
    this.btn.title = on ? this.env.say.stop : this.env.say.play
    this.btn.setAttribute('aria-label', on ? this.env.say.stopAll : this.env.say.playAll)
  }

  protected fill(): void {
    const { steps, wip } = this.spec
    this.btn.hidden = steps.length < 2 || wip
    steps.forEach((s, i) => {
      const r = (this.rows[i] ??= this.row(i))
      if (r.tex !== s.tex) {
        r.tex = r.m.dataset.tex = s.tex
        this.wide = 0
        const cut = breakAt(s.tex)
        const [l, op, b] = cut ?? ['', '', s.tex]
        r.m.replaceChildren(...[l, op, b].map((t, k) => {
          const c = el('span')
          if (t) c.append(bit(k === 1 ? t : D + t))
          return c
        }))
        r.m.toggleAttribute('data-one', !cut)
      }
      prose(r.why, s.why)
      const end = !wip && i === steps.length - 1 && i > 0
      if (r.el.hasAttribute('data-end') !== end) (r.el.toggleAttribute('data-end', end)), (this.wide = 0)
    })
    for (const r of this.rows.splice(steps.length)) r.el.remove()
  }
  private row(i: number): Row {
    const e = el('div', 'sv-r')
    const m = el('div', 'sv-m')
    const why = el('p')
    e.tabIndex = 0
    e.dataset.n = m.dataset.n = String(i + 1)
    m.setAttribute('role', 'math')
    e.append(m, why)
    e.addEventListener('mouseenter', () => !this.on && this.light(i))
    e.addEventListener('mouseleave', () => !this.on && this.light(-1))
    tap(e, () => {
      if (this.on) this.halt()
      void this.step(i, ++this.turn)
    })
    this.list.append(e)
    return { el: e, m, why, tex: '' }
  }

  override again(): void {
    this.wide = 0
    this.layout()
  }
  /** With enough room, formulas left and words right. Otherwise the words go above; if that is not enough, formulas get smaller, and then they can be scrolled */
  layout(): void {
    const w = this.list.clientWidth
    if (!w || (w === this.w && this.wide)) return
    this.w = w
    const L = this.list
    const measure = () => Math.max(...this.rows.map((r) => {
      const c = [...r.m.children].map((x) => x.firstElementChild?.getBoundingClientRect().width ?? 0)
      return c[0]! + c[1]! + c[2]!
    }), 1)
    L.style.removeProperty('--k')
    const slim = w < 560
    L.toggleAttribute('data-slim', slim)
    L.toggleAttribute('data-stack', slim)
    this.wide = this.natural(measure)
    const says = this.rows.some((r) => r.why.textContent)
    if (!slim && says && this.wide + 190 > w) L.setAttribute('data-stack', '')
    const k = w / this.wide
    if (k < 1) L.style.setProperty('--k', String(Math.max(0.72, k * 0.99)))
    L.toggleAttribute('data-over', k < 0.72)
    this.env.changed()
  }
  /** How wide the formulas are with all three columns aligned */
  private natural(rowWide: () => number): number {
    const col = [0, 0, 0]
    for (const r of this.rows) [...r.m.children].forEach((c, i) => (col[i] = Math.max(col[i]!, (c.firstElementChild?.getBoundingClientRect().width ?? 0))))
    return Math.max(rowWide(), col[0]! + col[1]! + col[2]! + 14)
  }
  parts(): HTMLElement[] {
    return [this.head, ...this.rows.map((r) => r.el)]
  }
  override lit(p: HTMLElement): Lit[] {
    const r = this.rows.find((x) => x.el === p)
    return r ? [ink(r.m), ...(r.why.textContent ? [ink(r.why)] : [])] : super.lit(p)
  }

  // —— pointing, pressing, playing ——

  /** Letters that differ from the step before get another colour */
  private light(i: number): void {
    for (const c of this.list.querySelectorAll<HTMLElement>('[data-new]')) delete c.dataset.new
    if (i < 1 || !this.rows[i]) return
    const b = leaves(this.rows[i]!.m)
    const m = match(leaves(this.rows[i - 1]!.m), b)
    b.forEach((q, j) => {
      if ((m.to[j]! < 0 || m.moved.has(j)) && q.ch !== '=') q.el.dataset.new = ''
    })
  }
  private async step(i: number, me: number): Promise<void> {
    if (!i || this.still || this.dead) return
    this.light(-1)
    const r = this.rows[i]!
    await fly(leaves(this.rows[i - 1]!.m), r.m, this.list, { ms: 900, stay: true })
    if (me !== this.turn) return
    this.light(i)
    await sleep(520)
    if (me === this.turn && !r.el.matches(':hover')) this.light(-1)
  }
  private halt(): void {
    if (!this.on) return
    this.on = false
    this.turn++
    this.label(false)
    for (const r of this.rows) delete r.el.dataset.off
    this.light(-1)
  }
  private async run(): Promise<void> {
    const me = ++this.turn
    const gone = () => me !== this.turn || this.dead
    this.on = true
    this.label(true)
    this.light(-1)
    this.rows.forEach((r, i) => i && (r.el.dataset.off = 'all'))
    await sleep(620)
    for (let i = 1; i < this.rows.length; i++) {
      if (gone()) return
      const r = this.rows[i]!
      r.el.dataset.off = 'math'
      await sleep(420)
      if (gone()) return
      delete r.el.dataset.off
      await this.step(i, me)
      if (gone()) return
      await sleep(260)
    }
    this.halt()
  }
  override dispose(): void {
    this.turn++
    super.dispose()
  }
}
/** A piece of a step. The formula is the whole step */
const bit = (t: string): HTMLElement => {
  const e = kx(t)
  delete e.dataset.tex
  e.removeAttribute('role')
  e.removeAttribute('aria-label')
  return e
}
