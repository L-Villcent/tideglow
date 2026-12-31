// The way there: from one place to another, and how long it takes by each means. The one that is chosen is lit on the map; the strip below says which roads or lines it is made of.
import type { Mix } from './atlas'
import { anim, base, beat, big, Card, type CardEnv, EASE, el, flag, icon, roll, sel, tap, wide, wires } from './card'
import { chinaNow, costOf, jamInk, jams, lineName, rideName } from './facts'
import { clock, type Hop, type Leg, metres, type Pos, type Road, roads } from './geo'
import { mainland, type Send } from './link'
import type { Go } from './protocol'
import type { Spec } from './spec'
import { Gone, Unready } from './wire'

type WaySpec = Extract<Spec, { kind: 'way' }>
interface Mode {
  go: Go
  /** undefined: not known yet; null: no way */
  leg: Leg | null | undefined
  el: HTMLElement
  top: HTMLElement
  num: HTMLElement
  say: HTMLElement
  tag: HTMLElement
}

/** A stop on the strip */
const node = (at: number): HTMLElement => {
  const s = el('s')
  s.style.left = `${at * 100}%`
  return s
}

export class Way extends Card<WaySpec> {
  private modes: Mode[] = []
  private i = 0
  private asked = ''
  private inked = false
  /** Are both ends there? They wait a little after an update */
  private up = true
  private spot: (Pos | null)[] = []
  private cut: [number, Road['k']][] = []
  private readonly pn = el('div', 'road')
  private readonly bar = el('div', 'rt-l')
  private readonly names = el('div', 'rt-t')
  private readonly list = el('div', 'wy-l')
  private readonly ro: ResizeObserver

  constructor(spec: WaySpec, env: CardEnv) {
    super(spec, env, 'way', () => ({ l: 80, r: 90, t: 50, b: 46 }))
    this.pn.append(this.bar, this.names)
    this.el.append(this.pn, this.list)
    this.i = env.kept.mode ?? 0
    this.ro = new ResizeObserver(() => this.trim())
    this.ro.observe(this.pn)
    this.take(spec)
  }

  take(spec: WaySpec): void {
    this.spec = spec
    if (this.h3.textContent !== spec.title) this.h3.textContent = spec.title
    this.rows()
    wires(this.dots, JSON.stringify([spec.a.name, spec.b.name]), () => [base(spec.a.name, 17), this.end(spec.b.name)])
    this.look([spec.a, spec.b])
    this.placed()
  }
  /** Only AMap knows public transport: otherwise there is no such column */
  private rows(force = false): void {
    const can = this.spec.modes.filter((go) => go !== 'transit' || this.by === 'amap' || this.old)
    // Nothing but public transport was asked for: rather the other three than nothing
    const L: Go[] = can.length || !this.by ? can : ['car', 'bike', 'foot']
    const key = L.join()
    if (this.list.dataset.n === key && !force) return
    this.list.dataset.n = key
    for (const m of this.modes) m.tag.remove()
    this.modes = L.map((go) => this.make(go))
    this.columns()
  }
  protected override turned(): void {
    this.rows()
    if (this.modes.some((m) => m.leg)) return
    // The strip takes its place before the answer is there, so that the card does not grow
    if (this.old || this.by === 'amap') this.ends()
    else this.pn.hidden = true
  }
  /** An old answer, or still asking: only from where to where */
  private ends(): void {
    const { a, b } = this.spec
    const bar = el('i')
    bar.dataset.k = 'line'
    bar.style.flex = '1'
    bar.append(node(0), node(1))
    this.pn.hidden = false
    delete this.pn.dataset.k
    this.bar.replaceChildren(bar)
    this.names.replaceChildren(el('b', 'end', a.name), el('b', 'end', b.name))
  }
  private end(name: string): SVGElement {
    const g = sel('g', { 'data-end': '' })
    g.append(sel('circle', { r: 7.5 }), sel('circle', { r: 3, class: 'in' }), sel('text', { class: 'nm', x: 17, dy: '.36em' }, name))
    return g
  }
  private make(go: Go): Mode {
    const c = el('div', 'wy')
    const top = el('span')
    top.append(icon(go), document.createTextNode(this.w.go(go)))
    const num = el('b', '', '–')
    const say = el('small')
    c.append(top, num, say)
    const tag = el('button', 'wt')
    tag.type = 'button'
    tag.title = this.w.go(go)
    const m: Mode = { go, leg: undefined, el: c, top, num, say, tag }
    tap(c, () => this.choose(this.modes.indexOf(m)))
    tag.addEventListener('click', () => this.choose(this.modes.indexOf(m)))
    this.box.append(tag)
    return m
  }
  /** No column for what there is no way by */
  private columns(): void {
    this.i = Math.min(this.i, Math.max(0, this.modes.length - 1))
    this.list.replaceChildren(...this.modes.map((m) => m.el))
    this.list.style.setProperty('--n', String(this.modes.length))
    flag(this.list, 'data-many', this.modes.length > 3)
    this.mark()
  }
  private mark(): void {
    this.modes.forEach((m, k) => {
      for (const e of [m.el, m.tag]) e.setAttribute('aria-pressed', String(k === this.i))
    })
  }
  parts(): HTMLElement[] {
    return [this.head, this.box, this.pn, ...this.modes.map((m) => m.el)]
  }
  override reveal(): void {
    super.reveal()
    this.ink()
  }

  protected override again(): void {
    this.asked = ''
    this.inked = false
    this.rows(true)
    this.look([this.spec.a, this.spec.b])
    this.placed()
  }
  protected override placed(): void {
    const { a, b, wip } = this.spec
    const P = [a, b].map((x) => this.at(x)).filter((p) => p !== null)
    const all = !wip && this.settled([a, b])
    this.nowhere(all && P.length < 2)
    this.stamp()
    if (!P.length) return
    if (!this.inked) this.atlas.aim(P)
    this.atlas.setSpots(P)
    this.lines()
    if (!all || P.length < 2) return
    const key = P.join('>') + this.spec.modes.join() + this.by
    if (key === this.asked) return
    this.asked = key
    let gone = false
    void Promise.all(
      this.modes.map((m) =>
        this.env.wire.route({ by: this.by!, go: m.go, P }).then(
          ([l]) => {
            m.leg = l ?? null
          },
          (e) => {
            if (e instanceof Gone) gone = true
            if (e instanceof Unready && this.asked === key) this.trouble('tiles')
            m.leg = undefined
          },
        ),
      ),
    ).then(() => {
      if (this.dead || this.asked !== key) return
      if (gone) this.fall()
      else this.ready()
    })
  }
  /** Everything is known */
  private ready(): void {
    if (this.modes.some((m) => m.leg)) {
      for (const m of this.modes) if (!m.leg) m.tag.remove()
      this.modes = this.modes.filter((m) => m.leg)
      this.columns()
    }
    this.fill()
    const all = this.modes.flatMap((m, i) => (m.leg ? this.full(i) : []))
    if (all.length) this.atlas.aim(all, 600)
    this.hooks()
    this.route()
    this.legs(false)
    this.stamp()
    this.env.changed()
    this.ink()
  }
  /** How long each takes and what it costs */
  private fill(): void {
    this.modes.forEach((m, i) => {
      if (!m.leg) return void (m.say.textContent = this.w.t('noRoute'))
      const t = this.w.span(m.leg.s / 60)
      const soft = this.soft
      const nums = (): Node[] => {
        const e = el('b')
        big(e, t)
        return [...e.childNodes]
      }
      if (roll(m.num, t, nums, soft, i * 60) && !soft) anim(m.num, [{ opacity: 0 }, {}], { duration: 260 })
      const say = costOf(m.leg, this.w) || this.w.far(m.leg.m)
      m.say.title = say
      this.write(m.say, say, null, i * 60)
      if (m.leg.parts) m.top.lastChild!.textContent = m.tag.title = rideName(m.leg.parts, this.w)
      m.tag.replaceChildren(icon(m.go), document.createTextNode(t))
    })
    this.write(this.sub, this.told())
  }
  protected override get road(): boolean {
    return this.modes.some((m) => m.go === 'car')
  }
  protected override since(): number | null {
    const T = this.modes.flatMap((m) => m.leg?.at ?? [])
    return T.length ? Math.min(...T) : null
  }
  protected override send(): Send | null {
    const [a, b] = [this.spec.a, this.spec.b].map((x) => ({ name: x.name, pos: this.at(x) }))
    const m = this.modes[this.i]
    if (!a?.pos || !b?.pos || !m?.leg) return null
    const P = [a, b] as Send['P']
    return { to: this.by === 'amap' || P.every((p) => mainland(p.pos)) ? 'amap' : 'google', kind: 'way', P, go: m.go, say: `${a.name} → ${b.name}` }
  }
  /** Ask again for every way to go */
  protected override async pull(anew: boolean): Promise<() => void> {
    const L = [this.spec.a, this.spec.b]
    const M = anew ? null : await this.ask(L, false)
    const P = this.posOf(M, L)
    if (P.length < 2) return () => {}
    const go = anew ? this.modes.map((m) => m.go) : this.spec.modes
    const R = await Promise.allSettled(go.map((g) => this.env.wire.route({ by: 'amap', go: g, P }, anew)))
    const why = R.flatMap((x) => (x.status === 'rejected' ? [x.reason as unknown] : []))
    const gone = why.find((e) => e instanceof Gone)
    if (gone || why.length === R.length) throw gone ?? why[0]
    return () => {
      R.forEach((x, i) => {
        const m = this.modes.find((q) => q.go === go[i])
        const l = x.status === 'fulfilled' ? x.value[0] : null
        if (m && l) m.leg = l
      })
      this.fill()
      this.hooks()
      this.route()
      this.legs(false)
      this.lines()
    }
  }
  private told(): string {
    const has = (go: Go): Leg | null | undefined => this.modes.find((m) => m.go === go)?.leg
    if (this.by !== 'amap') return has('car') ? this.w.t('carNoTraffic') : ''
    const say = [has('transit') ? this.w.t('waiting') : '', has('car') ? this.w.t('traffic') : ''].filter(Boolean).join(this.w.t('and'))
    const at = this.modes.find((m) => m.leg?.at)?.leg?.at
    return say && at ? this.w.t('including', { t: clock(chinaNow(at)), what: say }) : ''
  }
  private full(i: number): Pos[] {
    const l = this.modes[i]?.leg
    return l ? [this.at(this.spec.a)!, ...l.line, this.at(this.spec.b)!] : []
  }
  private others = (): Pos[][] => this.modes.map((_, k) => k).filter((k) => k !== this.i).map((k) => this.full(k))
  private route(): void {
    this.atlas.setWay(this.full(this.i))
    this.atlas.setAlt(this.first ? [] : this.others())
  }
  private ink(): void {
    if (!this.shown || this.inked || !this.modes[this.i]?.leg) return this.lines()
    this.inked = true
    if (this.first) return void this.arrive()
    this.lines()
    void this.atlas.draw(1000).then(() => this.dead || flag(this.box, 'data-tags', true))
  }
  /** After an update: both ends first, then the chosen route is drawn, then the others fade in */
  private async arrive(): Promise<void> {
    this.up = false
    this.lines()
    await beat(300)
    if (this.dead) return
    this.up = true
    this.lines()
    await beat(700)
    if (this.dead) return
    await this.atlas.draw(1300)
    if (this.dead) return
    this.first = false
    this.atlas.showAlt(this.others(), 500)
    flag(this.box, 'data-tags', true)
  }
  private choose(i: number): void {
    if (i === this.i || !this.modes[i]?.leg) return
    this.i = this.env.kept.mode = i
    this.mark()
    this.atlas.wipe()
    this.route()
    this.legs(true)
    this.lines()
    this.stamp()
    void this.atlas.draw(700)
  }

  // What the way is made of

  private legs(grow: boolean): void {
    const m = this.modes[this.i]
    // Each piece: how wide on the strip, which colour, and where it starts on the way (for the map)
    let S: { w: number; k: Road['k']; at: number }[] = []
    const flat = (L: readonly { w: number; k: Road['k'] }[]): typeof S => {
      let at = 0
      return L.map((x) => ({ w: x.w, k: x.k, at: (at += x.w) - x.w }))
    }
    this.pn.dataset.k = 'road'
    this.names.replaceChildren()
    if (m?.leg?.parts) {
      this.pn.dataset.k = 'ride'
      const L = m.leg.parts.filter((x) => x.k === 'ride' || x.s >= 30)
      const len = (h: Hop): number => h.line.slice(1).reduce((a, p, i) => a + metres(h.line[i]!, p), 0) || h.m
      const all = L.reduce((a, h) => a + len(h), 0) || 1
      let at = 0
      S = L.map((h) => ({ w: h.s, k: h.k === 'walk' ? 'walk' : 'line', at: (at += len(h) / all) - len(h) / all }))
      this.names.append(...L.map((h) => this.hop(h)))
    } else if (m?.leg?.jam) {
      this.pn.dataset.k = 'jam'
      const j = jams(m.leg.jam)
      S = flat(j.parts)
      const right = this.w.list(m.leg.toll && this.w.t('toll', { c: this.w.price(m.leg.toll) }), m.leg.lights && this.w.t('lights', { n: m.leg.lights }))
      this.names.append(
        ...j.sums.map((x) => {
          const e = el('span', '', `${this.w.t(x.k)} ${this.w.far(x.m)}`)
          e.dataset.k = x.k
          return e
        }),
        el('span', 'r', right),
      )
    } else if (m?.leg) {
      const L = roads(m.leg.steps, m.go, this.w)
      S = flat(L)
      this.names.append(
        ...L.map((x) => {
          const e = el('em', 'rd')
          e.dataset.k = x.k
          e.style.flex = `${x.w} 1 0`
          e.append(el('b', '', x.name), el('u', '', x.say))
          return e
        }),
      )
    }
    this.pn.hidden = !S.length
    this.bar.replaceChildren(
      ...S.map((x) => {
        const i = el('i')
        i.dataset.k = x.k
        i.style.flex = `${x.w} 1 0`
        return i
      }),
    )
    if (m?.leg?.parts)
      m.leg.parts.filter((x) => x.k === 'ride' || x.s >= 30).forEach((h, k) => {
        if (h.k === 'ride') this.bar.children[k]!.append(...h.halts.map((_, q) => node(q / (h.halts.length - 1))))
        else (this.bar.children[k] as HTMLElement).title = this.w.list(this.stroll(h), this.w.far(h.m))
      })
    this.trim()
    if (grow) {
      [...this.bar.children].forEach((x, k) => anim(x, [{ opacity: 0, transform: 'scaleX(.3)' }, { opacity: 1, transform: 'none' }], { duration: 380, delay: k * 40, fill: 'backwards', easing: EASE }))
      anim(this.names, [{ opacity: 0 }, { opacity: 1 }], { duration: 300, delay: 120, fill: 'backwards' })
    }
    if (this.soft && !this.first) for (const e of [this.bar, this.names]) anim(e, [{ opacity: 0.15 }, { opacity: 1 }], { duration: 420 })
    this.cut = S.map((x) => [x.at, x.k])
    this.dye(-1)
    // With traffic the line below explains the colours, it does not go with the pieces
    for (const L of this.pairs())
      [...L.children].forEach((x, k) => {
        x.addEventListener('pointerenter', () => this.point(k))
        x.addEventListener('pointerleave', () => this.point(-1))
      })
  }
  private pairs = (): HTMLElement[] => (this.pn.dataset.k === 'jam' ? [this.bar] : [this.bar, this.names])
  private stroll = (h: Hop): string => this.w.how('foot', this.w.span(h.s / 60))
  /** A ride has the names of its stops, a walk its minutes */
  private hop(h: Hop): HTMLElement {
    const e = el('em', h.k === 'walk' ? 'wk' : 'sts')
    e.style.flex = `${h.s} 1 0`
    if (h.k === 'walk') e.append(el('span', '', this.stroll(h)))
    else {
      e.title = this.w.list(lineName(h), this.w.t('stops', { n: h.halts.length - 1 }), h.exit && this.w.t('exit', { e: h.exit }))
      h.halts.forEach((n, i) => {
        const s = el('span', '', n)
        s.style.left = `${(i / (h.halts.length - 1)) * 100}%`
        e.append(s)
      })
    }
    return e
  }
  private point(k: number): void {
    this.dye(k)
    for (const L of this.pairs())
      [...L.children].forEach((x, q) => {
        flag(x, 'data-off', k >= 0 && q !== k)
        flag(x, 'data-on', L === this.names && q === k)
      })
  }
  /** Without enough room the length goes first, then the name; both are there while it is pointed at */
  private trim(): void {
    if (this.pn.dataset.k === 'ride') return this.crowd()
    for (const e of this.names.querySelectorAll<HTMLElement>('.rd')) {
      delete e.dataset.fit
      if (!e.clientWidth) continue
      const [a = 0, b = 0] = [...e.children].map((x) => (x as HTMLElement).offsetWidth)
      e.dataset.fit = a + b + (a && b ? 5 : 0) <= e.clientWidth ? 'all' : a && a <= e.clientWidth ? 'name' : 'none'
    }
  }
  /** Not all names of stops fit: first those where one gets on and off, then the walks, then what is in between */
  private crowd(): void {
    const all = [...this.names.querySelectorAll<HTMLElement>('span')]
    const W = this.names.getBoundingClientRect()
    if (!W.width) return
    const rank = (s: HTMLElement): number => (s.parentElement!.className === 'wk' ? 1 : s === s.parentElement!.firstChild || s === s.parentElement!.lastChild ? 0 : 2)
    for (const s of all) {
      s.style.translate = ''
      flag(s, 'data-no', false)
    }
    const put: { l: number; r: number; n: string }[] = []
    for (const s of all.sort((a, b) => rank(a) - rank(b))) {
      const r = s.getBoundingClientRect()
      // Not beyond the edge
      const dx = Math.max(0, W.left - r.left) - Math.max(0, r.right - W.right)
      if (dx) s.style.translate = `${dx}px`
      const l = r.left + dx
      const e = r.right + dx
      if (put.some((q) => l < q.r + 8 && e > q.l - 8)) flag(s, 'data-no', true)
      else put.push({ l, r: e, n: s.textContent! })
    }
  }
  /** The piece that is pointed at is the only one lit on the map */
  private dye(h: number): void {
    const d = this.env.dark()
    const C: Record<Road['k'], string> = { line: this.atlas.ink.route, up: this.atlas.tint!.up, walk: d ? '#a9a59b' : '#8b867b', ...jamInk(d) }
    const off = d ? '#4a4c4c' : '#cfc9bc'
    const M: Mix | null = this.cut.length ? this.cut.map(([p, k], i) => [p, h < 0 || h === i ? C[k] : off]) : null
    if (h < 0 && this.soft && !this.first) return this.atlas.recolor(M, 1100)
    this.atlas.mix = M
    this.atlas.shade()
  }

  // On the map

  /** Every route has its time on it, where it is farthest from the others */
  private hooks(): void {
    this.spot = this.modes.map((m, i) => {
      if (!m.leg) return null
      const few = (P: readonly Pos[]): readonly Pos[] => (P.length > 160 ? P.filter((_, k) => k % Math.ceil(P.length / 160) === 0) : P)
      const o = this.modes.flatMap((q, k) => (k !== i && q.leg ? few(q.leg.line) : []))
      const c = m.leg.line.slice(Math.floor(m.leg.line.length * 0.15), Math.ceil(m.leg.line.length * 0.85))
      // The only one: in the middle
      let best = c[o.length ? 0 : c.length >> 1] ?? m.leg.line[0]!
      let most = -1
      for (const p of few(c)) {
        const d = Math.min(...o.map((q) => metres(p, q)))
        if (d > most && Number.isFinite(d)) [most, best] = [d, p]
      }
      return best
    })
  }
  protected override lines(): void {
    if (!this.atlas.placed) return
    const P = this.spot.map((p) => (p ? this.atlas.xy(p) : null))
    for (let r = 0; r < 8; r++)
      for (let a = 0; a < P.length; a++)
        for (let b = a + 1; b < P.length; b++) {
          const x = P[a]
          const y = P[b]
          if (!x || !y || Math.abs(x[0] - y[0]) >= 76 || Math.abs(x[1] - y[1]) >= 30) continue
          const e = (30 - Math.abs(x[1] - y[1])) / 2 + 0.5
          const s = x[1] <= y[1] ? 1 : -1
          x[1] -= s * e
          y[1] += s * e
        }
    // First the labels, then the names of both ends keep clear of them
    const W = this.box.clientWidth
    const half = this.modes.map((m) => (wide(m.tag.textContent ?? '') + 14) / 2)
    P.forEach((p, i) => {
      if (p && W > 2 * half[i]! + 8 && p[0] > -half[i]! && p[0] < W + half[i]!) p[0] = Math.min(W - half[i]! - 4, Math.max(half[i]! + 4, p[0]))
    })
    // Not below the button at the bottom left
    const own = this.corner()
    if (own) P.forEach((p, i) => p && p[0] - half[i]! < own.r && p[1] + 14 > own.t && (p[1] = own.t - 16))
    this.put([this.at(this.spec.a), this.at(this.spec.b)], () => this.shown && this.up, P.flatMap((p, i) => (p && this.modes[i]!.leg ? [{ l: p[0] - half[i]!, r: p[0] + half[i]!, t: p[1] - 14, b: p[1] + 14 }] : [])))
    this.modes.forEach((m, i) => {
      const p = P[i]
      m.tag.hidden = !p || !m.leg
      if (p) m.tag.style.transform = `translate(${p[0]}px,${p[1]}px) translate(-50%,-50%)`
    })
  }
  override dress(): void {
    super.dress()
    this.dye(-1)
  }
  override dispose(): void {
    this.ro.disconnect()
    super.dispose()
  }
}
