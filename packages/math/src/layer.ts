// Where the formula cards of one interface are, and when they appear. The same way as the map cards of @tideglow/map: in the frame there is only a
// place for each (figure.tg-sum), the real card lies on top of it in the same element, and says how high the place has to be.
// While the interface comes out of the light, the place holds an invisible shadow of every part of the card ([data-tg-part]); when it is a shadow's
// turn, the real part appears.
import type { CardLayer, CardShape, CardsPort } from '@tideglow/ui'
import { Chart } from './chart'
import { Derive } from './derive'
import { onFace } from './fonts'
import { Formula } from './formula'
import { formulaMenu } from './menu'
import { EASE, type Part, type PartEnv } from './part'
import { parseSpec, type Spec } from './spec'
import css from './sum.css'
import { dressRoot, loadMath, mathReady } from './tex'
import type { Say } from './words'

export const PLACES = '.tg-sum[data-tg-sum]'
/** About how high a card will be: its place until KaTeX is there */
const SOON: Record<string, number> = { derive: 260, formula: 240, chart: 400 }

interface Held {
  fig: HTMLElement
  raw: string
  part: Part
  /** Shadow → the real part */
  twins: Map<HTMLElement, HTMLElement>
  back: Map<HTMLElement, HTMLElement>
  ro: ResizeObserver
  w: number
  h: number
}
let sheet: CSSStyleSheet | null = null
const make = (s: Spec, env: PartEnv): Part => (s.kind === 'derive' ? new Derive(s, env) : s.kind === 'formula' ? new Formula(s, env) : new Chart(s, env)) as Part

export class SumLayer implements CardLayer {
  private readonly layer = document.createElement('div')
  private readonly list: (Held | undefined)[] = []
  private readonly ro = new ResizeObserver(() => this.place())
  private readonly mo = new MutationObserver(() => this.sync())
  private readonly off = onFace(() => {
    for (const o of this.list) o?.part.again()
    this.place()
  })
  private dead = false
  private placing = false
  private soon = false

  /** held: comes out of the light, new parts stay hidden for now */
  constructor(private readonly say: Say, private port: CardsPort, private held: boolean, private readonly fail: (why: string) => void) {
    const root = port.part.getRootNode() as ShadowRoot
    if (!sheet) (sheet = new CSSStyleSheet()).replaceSync(css)
    if (!root.adoptedStyleSheets.includes(sheet)) root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet]
    dressRoot(root)
    this.layer.className = 'sums'
    this.layer.addEventListener('contextmenu', (e) => {
      const at = e.target as HTMLElement
      // Anywhere in the row of a step: that step
      const u = at.closest<HTMLElement>('.sv-r')?.querySelector<HTMLElement>('.sv-m') ?? at.closest<HTMLElement>('[data-tex]')
      if (u) formulaMenu(e, u, this.say, at.closest<HTMLElement>('.sv-r'))
    })
    port.part.append(this.layer)
    this.look()
    this.bind()
    this.sync()
  }
  private bind(): void {
    const at = this.port.doc.body
    this.ro.observe(at)
    // When the last word is written only this attribute changes
    this.mo.observe(at, { subtree: true, attributes: true, attributeFilter: ['data-tg-sum'] })
  }
  move(port: CardsPort): void {
    this.ro.disconnect()
    this.mo.disconnect()
    this.port = port
    if (this.layer.parentNode !== port.part) port.part.append(this.layer)
    this.bind()
    this.sync()
  }

  sync(): void {
    if (this.dead) return
    const figs = [...this.port.doc.querySelectorAll<HTMLElement>(PLACES)]
    if (!mathReady()) return this.later(figs)
    figs.forEach((fig, i) => {
      const raw = fig.dataset.tgSum!
      let o = this.list[i]
      if (o && o.raw === raw && o.fig === fig) return
      const spec = parseSpec(raw, this.say.result)
      if (!spec) return
      if (o && o.part.el.dataset.kind !== spec.kind) {
        this.drop(o)
        o = undefined
      }
      if (!o) {
        const held: Held = { fig, raw, part: null!, twins: new Map(), back: new Map(), w: 0, h: 0, ro: new ResizeObserver(() => this.place()) }
        this.list[i] = o = held
        const { kept } = this.port
        held.part = make(spec, {
          kept: new Proxy({} as Record<string, number>, { get: (_, k) => kept[`${i}.${String(k)}`], set: (_, k, v) => ((kept[`${i}.${String(k)}`] = v), true) }),
          changed: () => held.part && this.place(),
          say: this.say,
        })
        this.layer.append(held.part.el)
        held.ro.observe(held.part.el)
        this.ro.observe(fig)
      } else {
        if (o.fig !== fig) {
          this.ro.unobserve(o.fig)
          this.ro.observe(fig)
          o.fig = fig
          o.twins.clear()
          o.back.clear()
        }
        o.raw = raw
        o.part.take(spec)
      }
    })
    for (const o of this.list.splice(figs.length)) if (o) this.drop(o)
    this.place()
  }
  /** KaTeX is on its way: keep the places. If it cannot be loaded, the sources of the formulas are shown */
  private later(figs: readonly HTMLElement[]): void {
    for (const f of figs) {
      f.setAttribute('data-on', '')
      if (!f.style.height) f.style.height = `${SOON[f.dataset.kind ?? ''] ?? 240}px`
    }
    if (this.soon) return
    this.soon = true
    loadMath().then(() => this.sync(), (e) => {
      this.soon = false
      this.fail(String(e?.message ?? e))
      if (this.dead) return
      for (const f of this.port.doc.querySelectorAll<HTMLElement>(PLACES)) {
        f.removeAttribute('data-on')
        f.style.height = ''
      }
    })
  }

  /** Every card in its place, every shadow behind its part */
  private place(): void {
    if (this.dead || this.placing) return
    this.placing = true
    const f = this.port.frame
    for (const o of this.list) {
      if (!o) continue
      const { fig, part } = o
      if (!fig.hasAttribute('data-on')) fig.setAttribute('data-on', '')
      const w = fig.clientWidth
      part.el.hidden = !w
      if (!w) continue
      const [x, y] = spot(fig)
      const s = part.el.style
      s.left = `${x + f.offsetLeft}px`
      s.top = `${y + f.offsetTop}px`
      if (o.w !== w) {
        o.w = w
        s.width = `${w}px`
        part.layout()
      }
      const h = part.el.offsetHeight
      if (h && Math.abs(h - o.h) > 0.5) fig.style.height = `${(o.h = h)}px`
      else if (o.h && fig.style.height !== `${o.h}px`) fig.style.height = `${o.h}px`
      this.shadows(o)
    }
    this.placing = false
  }
  private shadows(o: Held): void {
    if (!this.held) {
      for (const i of o.twins.keys()) i.remove()
      o.twins.clear()
      o.back.clear()
      for (const p of o.part.parts()) this.out(p, false)
      return
    }
    const at = o.part.el.getBoundingClientRect()
    for (const p of o.part.parts()) {
      let i = o.back.get(p)
      if (!i || i.parentNode !== o.fig) {
        if (i) o.twins.delete(i)
        i = this.port.doc.createElement('i')
        i.dataset.tgPart = ''
        o.back.set(p, i)
        o.twins.set(i, p)
        if (!p.dataset.out) p.dataset.wait = ''
        put(i, p, at)
        o.fig.append(i)
      } else put(i, p, at)
    }
    for (const [i, p] of o.twins)
      if (!p.isConnected || p.hidden) {
        i.remove()
        o.twins.delete(i)
        o.back.delete(p)
      }
  }
  /** The real part appears */
  private out(p: HTMLElement, grow: boolean): void {
    if (p.dataset.out) return
    p.dataset.out = '1'
    delete p.dataset.wait
    if (grow && this.port.motion) p.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 460, easing: EASE })
  }

  // What the light asks for

  play(shadow: Element): void {
    for (const o of this.list) {
      const p = o?.twins.get(shadow as HTMLElement)
      if (p) return this.out(p, true)
    }
  }
  lit(shadow: Element): CardShape[] | null {
    for (const o of this.list) {
      const p = o?.twins.get(shadow as HTMLElement)
      if (!p) continue
      const at = this.layer.getBoundingClientRect()
      const box = o!.part.el.getBoundingClientRect()
      return o!.part.lit(p).map((r) => ({ l: Math.max(box.left, r.left - 6) - at.left, t: r.top - at.top - 3, r: Math.min(box.right, r.right + 6) - at.left, b: r.bottom - at.top + 3, rad: 9 }))
    }
    return null
  }
  hide(on: boolean): void {
    this.layer.toggleAttribute('data-hid', on)
  }
  free(): void {
    if (!this.held) return
    this.hide(false)
    for (const o of this.list) if (o) for (const p of o.part.parts()) this.out(p, true)
    this.held = false
    for (const e of this.layer.querySelectorAll<HTMLElement>('[data-wait]')) delete e.dataset.wait
    this.place()
  }

  look(): void {
    const { side, vars } = this.port.look()
    this.layer.toggleAttribute('data-dark', side === 'dark')
    this.layer.toggleAttribute('data-still', !this.port.motion)
    const heading = vars.heading || vars.font
    for (const [k, v] of Object.entries({ ...vars, heading, number: vars.number || heading })) this.layer.style.setProperty(`--${k}`, v)
  }
  private drop(o: Held): void {
    o.ro.disconnect()
    this.ro.unobserve(o.fig)
    for (const i of o.twins.keys()) i.remove()
    o.part.dispose()
  }
  dispose(): void {
    this.dead = true
    this.off()
    this.mo.disconnect()
    for (const o of this.list) if (o) this.drop(o)
    this.ro.disconnect()
    this.layer.remove()
  }
}

/** Where it is in the frame, without the animation it may be in (it starts a little lower): the card goes straight to where it belongs */
function spot(e: HTMLElement): [number, number] {
  let x = 0
  let y = 0
  for (let p: HTMLElement | null = e; p; p = p.offsetParent as HTMLElement | null) {
    x += p.offsetLeft - (p === e ? 0 : p.scrollLeft)
    y += p.offsetTop - (p === e ? 0 : p.scrollTop)
  }
  return [x, y]
}
function put(i: HTMLElement, p: HTMLElement, at: DOMRect): void {
  const r = p.getBoundingClientRect()
  const wide = Math.max(0, Math.min(r.right, at.right) - r.left)
  const css = `left:${(r.left - at.left).toFixed(1)}px;top:${(r.top - at.top).toFixed(1)}px;width:${wide.toFixed(1)}px;height:${r.height.toFixed(1)}px`
  if (i.dataset.at === css) return
  i.dataset.at = css
  i.style.cssText = css
}
