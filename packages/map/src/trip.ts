// A trip: the stops of a day, on foot, by bike or by car. Drag the time and the map goes along; every stop has a tile below.
import type { Mix } from './atlas'
import { anim, beat, btn, Card, type CardEnv, el, flag, icon, type Lit, pin, roll, score, sel, Slide, strip, tap, wide, wires } from './card'
import { chinaNow, hoursText, jamInk, jams, openAt, STUCK_MIN, stuck } from './facts'
import { clamp, clock, climb, Day, type Leg, type Pos, type Slice, slices, strays, toT, toX } from './geo'
import { fit, mainland, type Send } from './link'
import type { Shot } from './photos'
import type { DaySpec, Spec, Spot } from './spec'
import { Gone, Unready } from './wire'

type TripSpec = Extract<Spec, { kind: 'trip' }>
/** The stops of a day are never farther apart (metres): beyond that it is most likely the wrong place */
const FAR = { foot: 25_000, bike: 70_000, transit: 120_000, car: 600_000 } as const
const TICK_W = 62
const JAM_MS = 1100
/** Long names may be this much smaller (16.5 → 14.5); any more would be noticed */
const NAME_MIN = 0.88

interface Stop {
  el: HTMLElement
  spot: Spot
  small: HTMLElement
  text: HTMLElement
  stay: HTMLElement
  /** The name; if it is long, how long to stay goes to the next line */
  name: HTMLElement
  stay2: HTMLElement
  /** Rating and hours (with data from AMap) */
  sc: HTMLElement
  slot: HTMLElement
  shot: Promise<Shot | null> | null
  ready: boolean
}

const none = (slot: HTMLElement): Element => slot.querySelector('.mp-pi')!

export class Trip extends Card<TripSpec> {
  private i: number
  private day!: Day
  private cut: Slice[] = []
  /** What time it is; null: nobody has touched it */
  private t: number | null = null
  private playing = false
  private run = 0
  private legs = new Map<string, Leg | null>()
  /** Days whose route was asked for */
  private asked = new Set<string>()
  private inked = false
  /** Counts the entrances: another day in the middle of one calls it off */
  private turn = 0
  private seen = new Set<number>()
  private stops: Stop[] = []
  private readonly rail = el('div', 'tp-r')
  private readonly time = el('time')
  private readonly where = el('b')
  private readonly note = el('small')
  private readonly say2 = el('div')
  private readonly track = el('div', 'tp-x')
  private readonly bar = sel('svg')
  private readonly names = el('div', 'tp-n')
  private labels: { el: HTMLElement; name: HTMLElement; at: HTMLElement }[] = []
  private drawn = ''
  private readonly knobEl = el('i', 'tp-k')
  private readonly bPlay: HTMLButtonElement
  private readonly list = el('div', 'tp-l')
  private readonly wrap = el('div', 'tp-c')
  private readonly slide = new Slide(this.list)
  private clip: SVGElement | null = null
  private seg: HTMLElement | null = null
  private said = ''
  private barW = 0
  private readonly ro: ResizeObserver

  constructor(spec: TripSpec, env: CardEnv) {
    super(spec, env, 'trip', () => ({ l: 64, r: 64, t: 40, b: 52 }), spec.mode === 'car' ? 13 : 15)
    this.i = clamp(env.kept.day ?? 0, 0, 9)
    const top = el('div', 'tp-o')
    this.say2.append(this.where, this.note)
    this.bPlay = btn('tp-p', 'play', this.w.t('play'), () => this.play(!this.playing))
    top.append(this.time, this.say2, this.bPlay)
    this.track.tabIndex = 0
    this.track.setAttribute('role', 'slider')
    this.track.setAttribute('aria-label', this.w.t('time'))
    this.track.append(this.bar, this.names, this.knobEl)
    this.rail.append(top, this.track)
    this.wrap.append(this.list, btn('tp-a l', 'l', this.w.t('left'), () => this.roll(-1)), btn('tp-a r', 'r', this.w.t('right'), () => this.roll(1)))
    this.el.append(this.rail, this.wrap)
    this.hands()
    this.ro = new ResizeObserver(() => {
      this.edges()
      if (this.track.clientWidth && Math.abs(this.track.clientWidth - this.barW) > 1) this.drawBar()
    })
    this.ro.observe(this.list)
    this.take(spec)
  }

  private get one(): DaySpec {
    return this.spec.days[Math.min(this.i, this.spec.days.length - 1)]!
  }

  take(spec: TripSpec): void {
    this.spec = spec
    if (this.h3.textContent !== spec.title) this.h3.textContent = spec.title
    const names = spec.days.map((d) => d.name)
    if (names.length > 1 && this.seg?.dataset.n !== names.join('|')) {
      const s = strip(names, this.w.t('days'), (i) => void this.go(i), Math.min(this.i, names.length - 1))
      s.dataset.n = names.join('|')
      this.seg?.remove()
      this.head.append((this.seg = s))
    }
    this.fill()
    // First the day on show, the others once everything is written
    this.look(this.one.list)
    if (!spec.wip) for (const d of spec.days) this.look(d.list)
    this.placed()
  }

  parts(): HTMLElement[] {
    const W = this.list.clientWidth
    return [this.head, this.box, this.rail, ...this.stops.map((s) => s.el).filter((c) => !W || c.offsetLeft < W - 8)]
  }
  override lit(part: HTMLElement): Lit[] {
    const s = this.stops.find((x) => x.el === part)
    if (part === this.rail) return [{ el: this.time, rad: 8 }, { el: this.say2, rad: 8 }, { el: this.track, rad: 8 }]
    if (!s) return super.lit(part)
    // Of one that is cut off only the photo is lit, or there would be light outside
    const whole = part.offsetLeft + part.offsetWidth <= this.list.scrollLeft + this.list.clientWidth + 6
    return [{ el: s.slot, rad: 10, full: s.ready, within: this.box }, ...(whole ? [{ el: part.lastElementChild!, rad: 8 }] : [])]
  }
  override reveal(): void {
    super.reveal()
    this.placed()
  }

  // The tiles

  private card(x: Spot, i: number): Stop {
    const c = el('div', 'tp-t')
    const slot = el('span', 'mph')
    const tx = el('span', 'tx')
    const b = el('b')
    const name = el('q', '', x.name)
    name.title = x.name
    const stay = el('time')
    const stay2 = el('i')
    const text = el('em')
    const small = el('small')
    const sc = el('span', 'mk-l')
    const s: Stop = { el: c, spot: x, small, text, stay, name, stay2, sc, slot, shot: null, ready: false }
    b.append(name, stay)
    tx.append(b, text, sc, small)
    const none = el('span', 'mp-pi')
    none.append(icon(x.kind))
    slot.append(none, el('i', '', String(i + 1)))
    c.append(slot, tx)
    c.setAttribute('aria-label', x.name)
    tap(c, () => this.pick(i))
    c.addEventListener('pointerenter', () => this.over(i))
    c.addEventListener('pointerleave', () => this.over(-1))
    return s
  }
  private patch(s: Stop, x: Spot): void {
    s.spot = x
    s.stay.textContent = x.stay ? this.w.t('stay', { t: this.w.span(x.stay) }) : ''
    s.stay2.textContent = x.stay ? s.stay.textContent + (x.text ? this.w.t('then') : '') : ''
    s.text.replaceChildren(s.stay2, document.createTextNode(x.text ?? ''))
    s.text.title = x.text ?? ''
    delete s.name.dataset.w
    this.snug(s)
    if (s.shot || x.wip) return
    this.shoot(s, x)
  }
  /** The name and how long to stay do not fit into a line: the name gets all of it. Still a little too long: slightly smaller. Only then it is cut */
  private snug(s: Stop): void {
    const w = s.el.clientWidth
    const q = s.name
    if (!w || q.dataset.w === String(w)) return
    q.dataset.w = String(w)
    q.style.fontSize = ''
    flag(s.el, 'data-long', false)
    const over = (): boolean => q.scrollWidth > q.clientWidth + 1
    if (!over()) return
    flag(s.el, 'data-long', !!s.stay.textContent)
    if (!over()) return
    const px = parseFloat(getComputedStyle(q).fontSize)
    const fit = Math.floor(((px * q.clientWidth) / q.scrollWidth) * 10) / 10
    if (fit >= px * NAME_MIN) q.style.fontSize = `${fit}px`
  }
  private shoot(s: Stop, x: Spot): void {
    s.shot = this.pic(x)
    void s.shot.then((p) => {
      if (this.dead) return
      s.ready = true
      if (p && !s.slot.querySelector('img')) {
        const im = el('img')
        im.alt = ''
        im.src = p.src
        none(s.slot).after(im)
        if (this.shown) anim(im, [{ opacity: 0 }, { opacity: 1 }], { duration: 400 })
        s.slot.append(btn('tp-big', 'big', this.w.t('photo'), () => void this.open(s)))
        s.slot.lastElementChild!.addEventListener('click', (e) => e.stopPropagation())
      }
      this.bare()
      this.env.changed()
    })
  }
  /** After an update, look again for photos that were not there */
  protected override turned(): void {
    this.bPlay.inert = this.track.inert = this.old
    this.bare()
    this.facts()
    if (this.by === 'amap') for (const s of this.stops) if (s.ready && !s.slot.querySelector('img')) this.shoot(s, s.spot)
  }
  /** Ratings and hours. If one stop has them all keep the line, so that what is below stays level */
  private facts(): void {
    const now = chinaNow()
    for (const s of this.stops) {
      const f = this.by === 'amap' ? this.got(s.spot) : null
      const e = score(f && { ...f, cost: undefined }, this.w) ?? el('span', 'mk-l')
      const h = s.spot.hours ?? (openAt(f, now, this.w) ? hoursText(f, this.w) : undefined)
      if (f && h) e.append(el('span', 'hr', h.replace(/(\d)\s*-\s*(?=\d)/g, '$1 – ')))
      e.title = f && h ? h : ''
      const same = s.sc.textContent === e.textContent
      s.sc.replaceWith(e)
      s.sc = e
      if (this.soft && !same) anim(e, [{ opacity: 0, transform: 'translateY(9px)' }, { opacity: 1, transform: 'none' }], { duration: 380 })
    }
    // Still to come from AMap: keep the line free, so that nothing jumps
    flag(this.list, 'data-mk', this.old || this.stops.some((s) => s.sc.firstChild) || (this.by === 'amap' && !this.settled(this.one.list)))
  }
  /** Not a single photo: no empty places (before 'Update' they stay, most likely there will be some) */
  private bare(): void {
    const none = !this.old && this.stops.length > 0 && this.stops.every((s) => s.ready && !s.slot.querySelector('img'))
    flag(this.wrap, 'data-bare', none)
  }
  private async open(s: Stop): Promise<void> {
    const all = await Promise.all(this.stops.map(async (x) => ({ x, p: await x.shot })))
    const have = all.filter((a) => a.p)
    this.env.view(have.map((a) => a.p!), Math.max(0, have.findIndex((a) => a.x === s)), s.slot)
  }
  private fill(): void {
    const L = this.one.list
    L.forEach((x, i) => {
      let s = this.stops[i]
      if (!s || s.spot.name !== x.name) {
        const n = this.card(x, i)
        if (s) s.el.replaceWith(n.el)
        else this.list.append(n.el)
        this.stops[i] = s = n
      }
      this.patch(s, x)
    })
    for (const s of this.stops.splice(L.length)) s.el.remove()
    this.edges()
  }

  // It is known: times, route

  protected override again(): void {
    this.asked.clear()
    this.legs.clear()
    this.inked = false
    this.look(this.one.list)
    this.placed()
  }
  protected override placed(): void {
    const L = this.one.list
    const all = !this.spec.wip && this.settled(L)
    const have = L.filter((x) => this.at(x))
    if (all) {
      const bad = strays(have.map((x) => this.at(x)!), FAR[this.spec.mode])
      for (const i of bad) this.drop(have[i]!)
      if (bad.size) return this.placed()
    }
    const P = have.map((x) => this.at(x)!)
    this.nowhere(all && !P.length)
    if (all && P.length > 1) this.route(P)
    this.reckon()
    this.stamp()
    const line = this.day.path.line
    if (P.length) this.atlas.aim(this.ready(P) && line.length > 1 ? line : P, 700)
    this.atlas.setSpots(P)
    if (!this.shown) return
    if (!all || !this.ready(P)) {
      // Still being written or asked: a point for each place that is found, the line comes last
      if (!this.first) L.forEach((x, i) => this.at(x) && this.seen.add(i))
      this.lines()
      return
    }
    if (this.inked) return
    this.inked = true
    if (this.first) return void this.arrive(L.length)
    this.seen = new Set(L.map((_, i) => i))
    this.lines()
    void this.atlas.draw(1500)
  }
  /** After an update: the points appear while the map flies there, then the route is drawn */
  private async arrive(n: number): Promise<void> {
    this.first = false
    const me = ++this.turn
    this.seen.clear()
    for (let i = 0; i < n; i++) {
      await beat(110)
      if (this.dead || me !== this.turn) return
      this.seen.add(i)
      this.lines()
    }
    await beat(420)
    if (!this.dead && me === this.turn) void this.atlas.draw(1500)
  }
  private legKey = (a: Pos, b: Pos): string => `${a}>${b}`
  /** Is the whole route known? 'No way' counts too */
  private ready(P: Pos[]): boolean {
    return P.slice(1).every((p, i) => this.legs.has(this.legKey(P[i]!, p)))
  }
  private route(P: Pos[]): void {
    const key = P.join('>')
    if (this.asked.has(key)) return
    this.asked.add(key)
    this.env.wire.route({ by: this.by!, go: this.spec.mode, P }).then(
      (L) => {
        if (this.dead) return
        L.forEach((l, i) => this.legs.set(this.legKey(P[i]!, P[i + 1]!), l))
        this.placed()
      },
      (e) => {
        if (this.dead) return
        if (e instanceof Gone) return this.fall()
        if (!(e instanceof Unready)) return
        this.asked.delete(key)
        if (this.first) {
          this.first = false
          this.one.list.forEach((x, i) => this.at(x) && this.seen.add(i))
          this.lines()
        }
        this.trouble('tiles')
      },
    )
  }
  /** Too far away: not found (as in placed) */
  private near(P: Pos[]): Pos[] {
    const bad = strays(P, FAR[this.spec.mode])
    return bad.size ? this.near(P.filter((_, i) => !bad.has(i))) : P
  }
  /** Ask again: the places stay, only the route is asked for */
  protected override async pull(anew: boolean): Promise<() => void> {
    const L = this.one.list.filter((x) => !x.wip)
    const M = anew ? null : await this.ask(L, false)
    const P = M ? this.near(this.posOf(M, L)) : this.posOf(null, L)
    if (P.length < 2) return () => {}
    const R = await this.env.wire.route({ by: 'amap', go: this.spec.mode, P }, anew)
    return () => {
      R.forEach((l, i) => l && this.legs.set(this.legKey(P[i]!, P[i + 1]!), l))
      this.reckon()
      if (this.t !== null) this.seek(clamp(this.t, this.day.t0, this.day.t1))
    }
  }
  protected override get road(): boolean {
    return this.spec.mode === 'car'
  }
  protected override since(): number | null {
    const T = this.day.halts.flatMap((h) => h.leg?.at ?? [])
    return T.length ? Math.min(...T) : this.settled(this.one.list) && this.day.halts.filter((h) => h.pos).length < 2 ? super.since() : null
  }
  protected override send(): Send | null {
    const P = this.day.halts.flatMap((h) => (h.pos ? [{ name: h.spot.name, pos: h.pos }] : []))
    if (!P.length || this.spec.wip) return null
    const to = this.by === 'amap' || P.every((p) => mainland(p.pos)) ? 'amap' : 'google'
    return { to, kind: 'spots', P, go: this.spec.mode, say: this.w.list(this.spec.days.length > 1 && this.one.name, this.w.t('places', { n: fit(to, P).length })) }
  }
  /** The route in the colours of the traffic; null without traffic */
  private dye(): Mix | null {
    const C = { ...jamInk(this.env.dark()), line: this.atlas.ink.route }
    const M: Mix = []
    let from = 0
    for (const h of this.day.halts) {
      if (!h.leg) continue
      const w = h.at - from
      let a = 0
      for (const x of h.leg.jam ? jams(h.leg.jam).parts : [{ k: 'line' as const, w: 1 }]) {
        const c = C[x.k]
        if (M.at(-1)?.[1] !== c) M.push([from + a * w, c])
        a += x.w
      }
      from = h.at
    }
    return this.day.halts.some((h) => h.leg?.jam) ? M : null
  }
  /** Work out the times from what is known */
  private reckon(): void {
    const d = this.one
    this.day = new Day(d.list, d.start, (s) => this.at(s), (a, b) => this.legs.get(this.legKey(a, b)) ?? null)
    this.cut = slices(this.day)
    const known = this.day.m > 0
    flag(this.rail, 'data-soon', !known)
    const up = this.spec.mode === 'car' ? 0 : Math.round(climb(this.day) / 10) * 10
    const jam = this.day.halts.reduce((n, h) => n + stuck(h.leg), 0)
    const car = this.spec.mode === 'car'
    const { w } = this
    const way = w.how(this.spec.mode, w.far(this.day.m))
    this.write(
      this.sub,
      !known ? w.t('leaves', { t: clock(this.day.t0) }) : w.list(`${clock(this.day.t0)} – ${clock(this.day.t1)}`, way, car && w.t('about', { t: w.span(Math.round(this.day.s / 300) * 5) }), car && this.by !== 'amap' && w.t('noTraffic'), up > 20 && w.t('climb', { n: up })),
      known && jam > STUCK_MIN ? el('span', 'mp-jq', w.t('comma') + w.t('jammed', { d: w.far(jam) })) : null,
    )
    this.stops.forEach((s, i) => {
      const h = this.day.halts[i]!
      const lost = this.none(h.spot)
      const first = this.day.halts.findIndex((x) => x.pos) === i || (this.old && !i)
      const jam = stuck(h.leg)
      const more = jam > STUCK_MIN ? w.t('jammed', { d: w.far(jam) }) : ''
      // More than an hour and heavy traffic: no room for how far it is
      const say = lost ? w.t('notFound') : h.leg ? w.list(w.span(h.leg.s / 60), !(more && h.leg.s >= 3570) && w.far(h.leg.m)) : first ? w.t('start') : ''
      flag(s.el, 'data-lost', lost)
      const soft = this.soft
      const did = roll(s.small, `${say}|${more}`, () => [...(h.leg ? [icon(this.spec.mode)] : []), say, ...(more ? [el('span', 'mp-jm', more)] : [])], soft, i * 60)
      if (did && !soft && s.el.isConnected && say) anim(s.small, [{ opacity: 0 }, {}], { duration: 300 })
    })
    wires(this.dots, JSON.stringify([this.i, d.list.map((x) => x.name)]), () => [...d.list.map((x, i) => pin(i + 1, x.name)), sel('circle', { class: 'go', r: 6.5 })])
    this.facts()
    this.atlas.setWay(this.day.path.line)
    if (this.soft && !this.first) this.atlas.recolor(this.dye(), JAM_MS)
    else this.atlas.mix = this.dye()
    this.atlas.shade()
    this.drawBar()
    this.said = ''
    this.tell()
    this.tint()
  }

  // The time

  /** A straight line: thick for stays, thin for ways; what is behind us in the accent, the rest pale, with traffic in its colours */
  private drawBar(): void {
    const H = 16
    const W = (this.barW = this.track.clientWidth || 725)
    const S = this.cut.filter((g) => g.i >= 0)
    // The ways, in the order of the stops that have a route
    const L = this.day.halts.flatMap((h) => (h.leg?.m ? [h.leg] : []))
    const J = this.cut.filter((g) => g.i < 0).flatMap((g, i) => {
      let a = 0
      return (L[i]?.jam ? jams(L[i]!.jam!).parts : []).map((x) => ({ k: x.k, a: (g.x + 0.004 + (a += x.w) * (g.w - 0.008) - x.w * (g.w - 0.008)) * W, w: x.w * (g.w - 0.008) * W }))
    })
    const key = JSON.stringify([W, S.map((q) => [q.x, q.w]), J])
    if (key !== this.drawn) {
      this.drawn = key
      this.bar.setAttribute('viewBox', `0 0 ${W} ${H}`)
      this.bar.style.height = `${H}px`
      const lines = (cls: string): SVGElement => {
        const g = sel('g', { class: cls })
        g.append(sel('path', { class: 'ln', d: `M0,8H${W}` }), ...S.map((q) => sel('path', { class: 'sy', 'data-i': q.i, d: `M${(q.x * W + 2).toFixed(1)},8H${Math.max(q.x * W + 3, (q.x + q.w) * W - 2).toFixed(1)}` })))
        return g
      }
      const id = `rail-${Math.random().toString(36).slice(2, 9)}`
      const cp = sel('clipPath', { id })
      this.clip = sel('rect', { x: 0, y: 0, width: 0, height: H })
      cp.append(this.clip)
      const done = lines('dn')
      done.setAttribute('clip-path', `url(#${id})`)
      const was = this.bar.querySelector('.jam:not([data-off])')
      const now = sel('g', { class: 'jam' })
      now.append(...J.map((x) => sel('path', { 'data-k': x.k, d: `M${x.a.toFixed(1)},8H${(x.a + x.w).toFixed(1)}` })))
      // Other traffic: the new one fades in over the old one
      const fade = this.soft && J.length ? anim(now, [{ opacity: 0 }, { opacity: 1 }], { duration: 600, fill: 'backwards' }) : null
      if (was && fade) {
        was.setAttribute('data-off', '')
        fade.onfinish = () => was.remove()
      }
      this.bar.replaceChildren(cp, lines('rs'), ...(was && fade ? [was] : []), now, done)
    }
    const X = S.map((g) => (g.x + g.w / 2) * W)
    const known = this.day.m > 0
    // When it is very narrow even the times would overlap: none that is too close to the last
    let last = -99
    const n = this.day.halts.length
    for (const x of this.labels.splice(n)) x.el.remove()
    this.day.halts.forEach((q, i) => {
      let l = this.labels[i]
      if (!l) {
        l = { el: el('span'), name: el('b'), at: el('time') }
        l.el.dataset.i = String(i)
        l.el.append(l.name, l.at)
        this.names.append(l.el)
        this.labels[i] = l
      }
      // As long as there is room on both sides, not as short as the tightest one; the first and the last stay inside
      const [a, c, b] = [X[i - 1], X[i] ?? 0, X[i + 1]]
      const near = Math.min(a === undefined ? 1e4 : c - a, b === undefined ? 1e4 : b - c, a === undefined && b !== undefined ? (c + b) / 2 : 1e4, b === undefined && a !== undefined ? W - (a + c) / 2 : 1e4)
      const most = Math.max(TICK_W, near) - 8
      const half = Math.max(20, Math.min(most, wide(q.spot.name) - 22) / 2)
      const x = clamp(c, half, W - half)
      l.el.style.left = `${x}px`
      l.el.hidden = x - last < 36
      if (!l.el.hidden) last = x
      // No room for a name: its number, as on the map and on the photo. Always two lines, so that the height stays the same
      const num = near < TICK_W
      flag(l.name, 'data-num', num)
      const say = num ? String(i + 1) : q.spot.name
      if (l.name.textContent !== say) l.name.textContent = say
      l.name.style.maxWidth = `${most}px`
      // Without a route only the start is known
      this.write(l.at, known || !i ? clock(q.in) : '', null, i * 60)
    })
    this.knob()
  }
  private knob(): void {
    const x = toX(this.cut, this.t ?? this.day.t0) * this.barW
    this.knobEl.style.transform = `translate(${x}px,8px)`
    this.clip?.setAttribute('width', String(x))
  }
  /** The time in large figures; next to it where that is and how long to stay, or on the way: where to and how far */
  private tell(): void {
    const t = this.t ?? this.day.t0
    const w = this.day.where(t)
    this.time.textContent = clock(t)
    this.track.setAttribute('aria-valuetext', clock(t))
    this.track.setAttribute('aria-valuemin', String(Math.round(this.day.t0)))
    this.track.setAttribute('aria-valuemax', String(Math.round(this.day.t1)))
    this.track.setAttribute('aria-valuenow', String(Math.round(t)))
    this.knob()
    const n = w.i < 0 ? this.day.halts.find((q) => q.in > t) : this.day.halts[w.i]
    if (!n) return
    const key = `${w.i < 0 ? 'to' : 'at'}${n.spot.name}`
    if (key === this.said) return
    const first = !this.said
    this.said = key
    this.where.textContent = w.i < 0 ? this.w.t('to', { name: n.spot.name }) : n.spot.name
    this.note.textContent = w.i < 0 && n.leg ? this.w.list(this.w.how(this.spec.mode, this.w.span(n.leg.s / 60)), this.w.far(n.leg.m)) : this.w.t('stay', { t: this.w.span(n.stay) })
    if (!first) anim(this.say2, [{ opacity: 0, transform: 'translateY(7px)' }, { opacity: 1, transform: 'none' }], { duration: 260 })
  }
  /** Drag, press, arrow keys */
  private hands(): void {
    const x = this.track
    let held = false
    const to = (e: PointerEvent): void => {
      const r = x.getBoundingClientRect()
      void this.play(false)
      this.seek(toT(this.cut, clamp((e.clientX - r.left) / r.width, 0, 1)))
    }
    x.addEventListener('pointerdown', (e) => {
      if (e.button) return
      held = true
      x.setPointerCapture(e.pointerId)
      x.dataset.held = ''
      to(e)
    })
    x.addEventListener('pointermove', (e) => {
      if (held) return to(e)
      const i = (e.target as HTMLElement).dataset?.i
      this.over(i === undefined ? -1 : Number(i))
    })
    const up = (): void => {
      held = false
      delete x.dataset.held
    }
    x.addEventListener('pointerup', up)
    x.addEventListener('pointercancel', up)
    x.addEventListener('pointerleave', () => held || this.over(-1))
    x.addEventListener('keydown', (e) => {
      const k = { ArrowLeft: -5, ArrowRight: 5 }[e.key]
      if (k) {
        void this.play(false)
        this.seek(clamp((this.t ?? this.day.t0) + k, this.day.t0, this.day.t1))
      } else if (e.key === ' ') void this.play(!this.playing)
      else return
      e.preventDefault()
      e.stopPropagation()
    })
    this.list.addEventListener('scroll', () => this.edges(), { passive: true })
    this.list.addEventListener('wheel', () => this.slide.stop(), { passive: true })
  }

  // The row of tiles

  private edges(): void {
    const l = this.list
    flag(this.wrap, 'data-l', l.scrollLeft > 4)
    flag(this.wrap, 'data-r', l.scrollLeft + l.clientWidth < l.scrollWidth - 4)
    // Of one that is cut off only the photo shows, its text would be cut
    const end = l.scrollLeft + l.clientWidth
    for (const s of this.stops) {
      flag(s.el, 'data-cut', s.el.offsetLeft + s.el.offsetWidth > end + 12)
      this.snug(s)
    }
  }
  private roll(d: number): void {
    this.slide.to(this.list.scrollLeft + d * this.list.clientWidth * 0.8)
  }
  private reach(i: number): void {
    const c = this.stops[i]?.el
    const l = this.list
    if (!c || l.scrollWidth <= l.clientWidth + 4) return
    const a = c.offsetLeft
    if (a < l.scrollLeft + 30 || a + c.offsetWidth > l.scrollLeft + l.clientWidth - 30) this.slide.to(a - (l.clientWidth - c.offsetWidth) / 2)
  }

  // Where it is, what is pointed at

  private pick(i: number): void {
    void this.play(false)
    this.seek(this.day.halts[i]!.in + 0.01)
  }
  private over(i: number): void {
    if (i === this.hot) return
    this.hot = i
    this.tint()
  }
  private tint(): void {
    const f = (e: Element | undefined, i: number): void => {
      if (!e) return
      flag(e, 'data-now', i === this.now)
      flag(e, 'data-hot', i === this.hot)
    }
    this.stops.forEach((s, i) => {
      f(s.el, i)
      f(this.dots.children[i], i)
    })
    for (const e of this.track.querySelectorAll<HTMLElement>('[data-i]')) f(e, Number(e.dataset.i))
    const i = this.hot >= 0 ? this.hot : this.now
    this.pop(this.day.halts[i]?.pos ?? null, this.stops[i]?.shot ?? null)
  }
  private seek(t: number | null): void {
    this.t = t
    const w = t === null ? null : this.day.where(t)
    const was = this.now
    this.atlas.at = w?.k ?? null
    this.atlas.shade()
    this.now = w ? w.i : -1
    if (this.now !== was) {
      this.tint()
      if (this.now >= 0) this.reach(this.now)
    }
    this.tell()
    this.lines()
  }
  protected override lines(): void {
    if (!this.atlas.placed || !this.day) return
    this.put(this.day.halts.map((h) => h.pos), (i) => this.shown && this.seen.has(i))
    const p = this.t === null ? null : this.day.path.point(this.day.where(this.t).k)
    const g = this.dots.lastElementChild
    if (p && g) {
      const [x, y] = this.atlas.xy(p)
      g.setAttribute('cx', x.toFixed(2))
      g.setAttribute('cy', y.toFixed(2))
    }
    this.hang()
    flag(this.dots, 'data-go', !!p && this.now < 0)
  }

  override dress(): void {
    super.dress()
    this.atlas.mix = this.dye()
    this.atlas.shade()
  }

  private async go(i: number): Promise<void> {
    this.turn++
    void this.play(false)
    this.seek(null)
    const old = this.stops.map((c, k) => anim(c.el, [{ opacity: 1 }, { opacity: 0 }], { duration: 160, delay: k * 15, fill: 'both' })?.finished)
    this.atlas.wipe()
    this.seen.clear()
    this.lines()
    await Promise.all(old)
    if (this.dead) return
    this.i = this.env.kept.day = i
    for (const s of this.stops.splice(0)) s.el.remove()
    this.slide.stop()
    this.list.scrollLeft = 0
    this.hot = -1
    this.inked = false
    this.fill()
    this.stops.forEach((c, k) => anim(c.el, [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 320, delay: 80 + k * 45, fill: 'backwards' }))
    this.look(this.one.list)
    this.placed()
    this.stamp()
    this.env.changed()
  }

  /** 1.5 seconds for a stop, a way by its length. The map does not move along; stops when nobody sees it */
  private async play(on: boolean): Promise<void> {
    if (on === this.playing) return
    this.playing = on
    this.bPlay.replaceChildren(icon(on ? 'stop' : 'play'))
    this.bPlay.title = this.w.t(on ? 'pause' : 'play')
    this.bPlay.setAttribute('aria-label', this.bPlay.title)
    const me = ++this.run
    if (!on) return
    const d = this.day
    const ok = (): boolean => me === this.run && !this.dead && d === this.day
    let t = this.t ?? d.t0
    if (t >= d.t1 - 0.1) t = d.t0
    let last = performance.now()
    while (ok() && t < d.t1) {
      await new Promise(requestAnimationFrame)
      if (!this.atlas.visible) break
      const n = performance.now()
      const { i } = d.where(t)
      const past = Math.min(100, n - last)
      last = n
      if (i < 0) {
        const k = d.halts.findIndex((q) => q.in > t)
        const way = d.halts[k]!.in - d.halts[k - 1]!.out
        t = Math.min(d.t1, t + (past / (800 + Math.min(way, 90) * 32)) * way)
      } else t = Math.min(d.t1, t + (past / 1500) * Math.max(1, d.halts[i]!.stay))
      if (ok()) this.seek(t)
    }
    if (me !== this.run || this.dead) return
    void this.play(false)
    if (t >= d.t1) this.seek(null)
  }

  override dispose(): void {
    this.run++
    this.ro.disconnect()
    this.slide.stop()
    super.dispose()
  }
}
