// Where the map cards of one interface are, and when they appear.
//
// In the frame there is only a place for each (figure.tg-map). The real card lies on top of it, in the same element, so both scroll together.
// The card says how high the place has to be, the place says how wide the card is and where.
// While the interface comes out of the light, the place holds an invisible shadow of every part of the card ([data-tg-part], as large and in the same
// spot): the light works through the shadows like everything else in the frame, and when it is a shadow's turn the real part appears.
import type { CardLayer, CardShape, CardsPort } from '@tideglow/ui'
import type { Nook, Setup } from './atlas'
import type { Ahead, Card, CardEnv } from './card'
import type { Credit } from './options'
import { EASE, el } from './dom'
import css from './map.css'
import { Near } from './near'
import { One } from './one'
import { Pics, viewer } from './photos'
import { another, parseSpec, type Spec, specKey } from './spec'
import { inkOf } from './style'
import { Trip } from './trip'
import { Way } from './way'
import type { Wire } from './wire'
import type { Say } from './words'

export interface Host {
  readonly say: Say
  readonly wire: Wire
  readonly setup: Setup
  readonly credit: readonly Credit[]
}
export const PLACES = '.tg-map[data-tg-map]'

interface Held {
  fig: HTMLElement
  raw: string
  spec: Spec
  card: Card
  /** Shadow → the real part */
  twins: Map<HTMLElement, HTMLElement>
  back: Map<HTMLElement, HTMLElement>
  ro: ResizeObserver
  h: number
}
let sheet: CSSStyleSheet | null = null
function dressed(root: ShadowRoot): void {
  if (!sheet) {
    ;(sheet = new CSSStyleSheet()).replaceSync(css)
    // How far a row of photos fades at its ends changes smoothly. A style sheet of a shadow root cannot register properties
    for (const name of ['--mp-fl', '--mp-fr'])
      try {
        CSS.registerProperty({ name, syntax: '<length>', inherits: false, initialValue: '0px' })
      } catch {
        /* registered already */
      }
  }
  if (!root.adoptedStyleSheets.includes(sheet)) root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet]
}
/** What a card remembers belongs to what it is about; the rest (which way to go, was it updated) to its place in the answer */
const OWN = new Set(['day', 'group', 'amap'])
const make = (s: Spec, env: CardEnv): Card => (s.kind === 'trip' ? new Trip(s, env) : s.kind === 'near' ? new Near(s, env) : s.kind === 'way' ? new Way(s, env) : new One(s, env))

/** Any colour as red, green and blue: MapLibre does not know all of them */
let pot: CanvasRenderingContext2D | null = null
function rgb(color: string, other: string): [number, number, number] {
  pot ??= Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })!
  pot.fillStyle = other
  pot.fillStyle = color
  pot.fillRect(0, 0, 1, 1)
  const [r = 0, g = 0, b = 0] = pot.getImageData(0, 0, 1, 1).data
  return [r, g, b]
}

export class MapLayer implements CardLayer {
  private readonly layer = el('div', 'maps')
  private readonly list: Held[] = []
  private readonly pics: Pics
  private readonly ro = new ResizeObserver(() => this.place())
  private readonly mo = new MutationObserver(() => this.sync())
  private dead = false

  /** held: comes out of the light, new parts stay hidden for now */
  constructor(private readonly host: Host, private port: CardsPort, private held: boolean) {
    this.pics = new Pics((ask) => this.port.picture(ask), host.say)
    this.layer.toggleAttribute('data-held', held)
    dressed(port.part.getRootNode() as ShadowRoot)
    port.part.append(this.layer)
    this.look()
    this.bind()
    this.sync()
  }
  private bind(): void {
    const at = this.port.doc.body
    this.ro.observe(at)
    // When the last word is written only this attribute changes
    this.mo.observe(at, { subtree: true, attributes: true, attributeFilter: ['data-tg-map'] })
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
    figs.forEach((fig, i) => {
      const raw = fig.dataset.tgMap!
      let o: Held | undefined = this.list[i]
      if (o && o.raw === raw && o.fig === fig) return
      const spec = parseSpec(raw, this.host.say)
      if (!spec) return
      // Another tab, for example: a new card. The old one would show its numbers until the new ones are known
      const swap = !!o && another(o.spec, spec)
      let ahead: Ahead | null = null
      if (o && swap) {
        ahead = o.card.ahead
        this.drop(o)
        o = undefined
      }
      if (!o) {
        const at = { spec }
        const card = make(spec, this.env(i, at, ahead))
        o = Object.assign(at, { fig, raw, card, twins: new Map<HTMLElement, HTMLElement>(), back: new Map<HTMLElement, HTMLElement>(), h: 0, ro: new ResizeObserver(() => this.place()) })
        this.list[i] = o
        this.layer.append(card.el)
        // The last card was waiting for 'Update' too: its map stays, only the text around it fades in
        if (swap && !this.held && this.port.motion) for (const e of ahead ? [...card.el.children].filter((x) => x !== card.box) : [card.el]) e.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: 'ease-out' })
        o.ro.observe(card.el)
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
        this.rename(i, o.spec, spec)
        o.spec = spec
        o.card.take(spec)
      }
    })
    for (const o of this.list.splice(figs.length)) if (o) this.drop(o)
    this.place()
  }

  /** Last pictures of maps, by card. They live as long as whatever else is kept of this interface */
  private get nooks(): Map<string, Nook> {
    return (this.port.kept.maps ??= new Map()) as Map<string, Nook>
  }
  private nook(k: string): Nook {
    let n = this.nooks.get(k)
    if (!n) this.nooks.set(k, (n = {}))
    return n
  }
  /** Its name is only complete once it is written: what is kept follows */
  private rename(i: number, was: Spec, now: Spec): void {
    const [a, b] = [`${i}|${specKey(was)}`, `${i}|${specKey(now)}`]
    const n = this.nooks.get(a)
    if (a === b || !n) return
    this.nooks.delete(a)
    this.nooks.set(b, n)
  }
  private env(i: number, at: { spec: Spec }, from: Ahead | null): CardEnv {
    const { host } = this
    const key = (k: string | symbol): string => `${OWN.has(String(k)) ? `${i}|${specKey(at.spec)}` : i}.${String(k)}`
    const dark = (): boolean => this.port.look().side === 'dark'
    return {
      dark,
      tint: () => {
        const ink = inkOf(dark())
        const route = rgb(this.port.look().vars.accent, ink.route)
        const land = rgb(ink.land, ink.land)
        const css = (c: number[]): string => `rgb(${c.map(Math.round).join(',')})`
        const up = dark() ? 255 : 0
        return { route: css(route), rest: css(route.map((v, k) => v * 0.38 + land[k]! * 0.62)), up: css(route.map((v) => v * 0.62 + up * 0.38)) }
      },
      say: host.say,
      wire: host.wire,
      setup: host.setup,
      credit: host.credit,
      open: (url) => this.port.open(url),
      pics: this.pics,
      view: (s, k, e) => viewer(host.say, { dark: dark(), vars: this.vars() }, s, k, e, (url) => this.port.open(url)),
      changed: () => this.place(),
      fresh: () => this.port.fresh,
      from,
      nook: this.nook(`${i}|${specKey(at.spec)}`),
      kept: new Proxy({} as Record<string, number>, { get: (_, k) => this.port.kept[key(k)], set: (_, k, v) => ((this.port.kept[key(k)] = v), true) }),
    }
  }
  private vars(): [string, string][] {
    const v = this.port.look().vars
    const heading = v.heading || v.font
    return Object.entries({ ...v, heading, number: v.number || heading }).map(([k, x]) => [`--${k}`, x])
  }

  /** Every card in its place, every shadow behind its part */
  private place(): void {
    if (this.dead) return
    const f = this.port.frame
    for (const o of this.list) {
      if (!o) continue
      const { fig, card } = o
      if (!fig.hasAttribute('data-on')) fig.setAttribute('data-on', '')
      const w = fig.clientWidth
      card.el.hidden = !w
      if (!w) continue
      const [x, y] = spot(fig)
      const s = card.el.style
      s.left = `${x + f.offsetLeft}px`
      s.top = `${y + f.offsetTop}px`
      s.width = `${w}px`
      if (!o.h) card.fit()
      const h = card.el.offsetHeight
      if (h && Math.abs(h - o.h) > 0.5) fig.style.height = `${(o.h = h)}px`
      else if (!fig.style.height && o.h) fig.style.height = `${o.h}px`
      this.shadows(o)
    }
  }
  private shadows(o: Held): void {
    if (!this.held) {
      if (o.twins.size) {
        for (const i of o.twins.keys()) i.remove()
        o.twins.clear()
        o.back.clear()
      }
      for (const p of o.card.parts()) this.out(o, p, false)
      this.reveal(o)
      return
    }
    const at = o.card.el.getBoundingClientRect()
    for (const p of o.card.parts()) {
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
      if (!p.isConnected) {
        i.remove()
        o.twins.delete(i)
        o.back.delete(p)
      }
  }
  private reveal(o: Held): void {
    if (o.card.el.dataset.out) return
    o.card.el.dataset.out = '1'
    o.card.reveal()
  }
  /** The real part appears */
  private out(o: Held, p: HTMLElement, grow: boolean): void {
    if (p.dataset.out) return
    p.dataset.out = '1'
    delete p.dataset.wait
    if (grow && this.port.motion) p.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 460, easing: EASE })
    if (p === o.card.box) this.reveal(o)
  }

  // What the light asks for

  play(shadow: Element): void {
    for (const o of this.list) {
      const p = o?.twins.get(shadow as HTMLElement)
      if (p) return this.out(o!, p, true)
    }
  }
  lit(shadow: Element): CardShape[] | null {
    for (const o of this.list) {
      const p = o?.twins.get(shadow as HTMLElement)
      if (!p) continue
      const at = this.layer.getBoundingClientRect()
      return o!.card.lit(p).map(({ el, rad, full, within }) => {
        const r = el.getBoundingClientRect()
        const end = within ? Math.min(r.right, within.getBoundingClientRect().right) : r.right
        return { l: r.left - at.left, t: r.top - at.top, r: end - at.left, b: r.bottom - at.top, rad, ...(full === undefined ? {} : { full }) }
      })
    }
    return null
  }
  hide(on: boolean): void {
    this.layer.toggleAttribute('data-hid', on)
  }
  free(): void {
    if (!this.held) return
    this.hide(false)
    for (const o of this.list) if (o) for (const p of o.card.parts()) this.out(o, p, true)
    this.held = false
    this.layer.removeAttribute('data-held')
    for (const o of this.list) if (o) for (const p of o.card.el.querySelectorAll<HTMLElement>('[data-wait]')) delete p.dataset.wait
    this.place()
  }

  look(): void {
    this.layer.toggleAttribute('data-dark', this.port.look().side === 'dark')
    this.layer.toggleAttribute('data-still', !this.port.motion)
    for (const [k, v] of this.vars()) this.layer.style.setProperty(k, v)
    for (const o of this.list) o?.card.dress()
  }
  private drop(o: Held): void {
    o.ro.disconnect()
    this.ro.unobserve(o.fig)
    for (const i of o.twins.keys()) i.remove()
    o.card.dispose()
  }
  dispose(): void {
    this.dead = true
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
