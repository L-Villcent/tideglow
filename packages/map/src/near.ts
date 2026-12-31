// Nearby: what there is around a place and how long it takes to get there. Sights with a photo are tiles, the rest are lines; press one and the route is drawn.
// With ratings, prices and hours from AMap every place has a photo, the labels on the map say the number the list is sorted by, and the place that
// is chosen gets a line of its own below the map.
import { anim, base, big, btn, Card, type CardEnv, el, EASE, flag, icon, type IconName, score, sel, strip, tap, wide, wires } from './card'
import { chinaNow, hoursText, type Open, openAt } from './facts'
import { type Leg, type Pos, strays } from './geo'
import { fit, mainland, type Send, type Stop } from './link'
import type { Kind, Spec, Spot } from './spec'
import { motionOn } from './motion'
import type { Shot } from './photos'
import { Gone, Unready, type Wire } from './wire'

type NearSpec = Extract<Spec, { kind: 'near' }>
const FAR = { foot: 12_000, bike: 25_000, transit: 60_000, car: 120_000 } as const
type By = 'far' | 'rating' | 'cost'
const BYS: By[] = ['far', 'rating', 'cost']
const KINDS: Kind[] = ['eat', 'cafe', 'see']

/** As much of a name as fits on a label */
const brief = (s: string): string => {
  if (wide(s) <= 116) return s
  let n = s.length
  while (wide(s.slice(0, n)) > 103) n--
  return `${s.slice(0, n).trimEnd()}…`
}
const walled = (r: Row): boolean => r.has || r.soon
interface Row {
  spot: Spot
  el: HTMLElement
  time: HTMLElement
  shot: Promise<Shot | null> | null
  /** It has a photo */
  has: boolean
  /** The photo is still to come from AMap: keep its place */
  soon: boolean
  s: number | null
  m: number | null
  open: Open | null
  /** The label on the map (with data from AMap) */
  tag: HTMLButtonElement | null
}

export class Near extends Card<NearSpec> {
  private rows: Row[] = []
  private g: Kind | '' = ''
  private seen = new Set<Row>()
  private asked = ''
  private pops = 0
  private pick0: Row | null = null
  private leg: Leg | null = null
  private readonly list = el('div', 'nr-l')
  private readonly wall = el('div', 'nr-w')
  private seg: HTMLElement | null = null
  private order: By = 'far'
  private opened = false
  private readonly chip = el('button', 'chip', this.w.t('openNow'))
  private readonly pn = el('div', 'fd-p')
  private tick = 0
  /** Data from AMap: ratings, prices, hours */
  private get rich(): boolean {
    return this.by === 'amap'
  }
  /** Laid out for that, so that it is as high before 'Update' as after it */
  private get full(): boolean {
    return this.rich || this.old
  }

  constructor(spec: NearSpec, env: CardEnv) {
    super(spec, env, 'near', () => ({ l: 60, r: 60, t: 34, b: 40 }), 16)
    this.gap = 28
    this.pn.append(el('div'))
    this.pn.inert = true
    this.chip.type = 'button'
    this.chip.setAttribute('aria-pressed', 'false')
    this.chip.addEventListener('click', () => {
      this.opened = !this.opened
      this.chip.setAttribute('aria-pressed', String(this.opened))
      if (this.pick0 && !this.on(this.pick0)) this.choose(null)
      this.moved(() => this.sort())
      this.env.changed()
    })
    this.el.append(this.pn, this.list, this.wall)
    // Left open for a while: something may have closed or opened
    this.tick = window.setInterval(() => this.rich && this.shutting() && (this.sort(), this.env.changed()), 60_000)
    this.g = (['', 'eat', 'cafe', 'see'] as const)[env.kept.group ?? 0] ?? ''
    this.take(spec)
  }

  take(spec: NearSpec): void {
    this.spec = spec
    if (this.h3.textContent !== spec.title) this.h3.textContent = spec.title
    spec.list.forEach((x) => {
      const r = this.rows.find((o) => o.spot.name === x.name)
      if (r) this.patch(r, x)
      else this.rows.push(this.make(x))
    })
    for (const r of this.rows.filter((o) => !spec.list.some((x) => x.name === o.spot.name))) {
      r.el.remove()
      r.tag?.remove()
      this.rows.splice(this.rows.indexOf(r), 1)
    }
    this.groups()
    this.sort()
    this.look([spec.home, ...spec.list])
    this.placed()
  }
  parts(): HTMLElement[] {
    return [this.head, this.box, ...[this.list, this.wall].flatMap((p) => [...p.children] as HTMLElement[]).filter((e) => !e.hidden)]
  }

  // One for each place

  private make(x: Spot): Row {
    const c = el('div', 'nr')
    const r: Row = { spot: x, el: c, time: el('time'), shot: null, has: false, soon: this.old, s: null, m: null, open: null, tag: null }
    tap(c, () => this.choose(r))
    c.addEventListener('pointerenter', () => this.over(r))
    c.addEventListener('pointerleave', () => this.over(null))
    this.patch(r, x)
    return r
  }
  private patch(r: Row, x: Spot): void {
    r.spot = x
    r.el.title = x.name
    r.el.dataset.g = x.kind
    // Photos are only looked for for sights, those from AMap are used for all; without one it stays a line
    if (!r.shot && !x.wip) {
      const q = (r.shot = this.pic(x, x.kind === 'see'))
      void q.then((p) => {
        if (this.dead || r.shot !== q || (!p && (this.old || !r.soon))) return
        r.has ||= !!p
        r.soon = false
        this.fill(r, p)
        if (p) this.sort()
        else this.moved(() => this.sort())
        this.env.changed()
      })
    }
    this.fill(r, null)
  }
  private note = (x: Spot): string => this.w.list(...[x.tag, x.hours ?? hoursText(this.got(x), this.w), x.text].filter(Boolean).slice(0, 2))
  private fill(r: Row, p: Shot | null): void {
    const tx = el('span', 'tx')
    const b = el('b')
    const q = el('q', '', r.spot.name)
    const wall = walled(r)
    b.append(q)
    if (!(this.full && wall)) b.append(r.time)
    const F = this.facts(r)
    // Just updated: lines that say something else slide in
    const had = this.soft ? [...r.el.querySelectorAll('.tx > :not(b)')].map((e) => e.textContent) : null
    tx.append(b, ...F)
    flag(r.el, 'data-shut', this.rich && r.open?.on === false)
    if (wall) {
      let ph = r.el.querySelector<HTMLElement>('.mph')
      if (!ph) {
        ph = el('span', 'mph')
        const none = el('span', 'mp-pi')
        none.append(icon(r.spot.kind as IconName))
        ph.append(none)
      }
      if (p) {
        const im = el('img')
        im.src = p.src
        im.alt = ''
        ph.querySelector('img')?.remove()
        ph.firstElementChild!.after(im)
        if (this.shown) anim(im, [{ opacity: 0 }, { opacity: 1 }], { duration: 400 })
      }
      r.el.className = 'tp-t'
      ph.querySelector('u')?.remove()
      if (this.rich && r.open?.mark) ph.append(el('u', '', r.open.mark))
      r.el.replaceChildren(ph, tx)
    } else {
      const ic = el('span', 'ic')
      ic.append(icon(r.spot.kind as IconName))
      r.el.className = 'nr'
      r.el.replaceChildren(ic, tx)
    }
    if (had) F.forEach((e, i) => e.textContent && e.textContent !== had[i] && anim(e, [{ opacity: 0, transform: 'translateY(9px)' }, { opacity: 1, transform: 'none' }], { duration: 380 }))
  }
  /** The lines below the name */
  private facts(r: Row): HTMLElement[] {
    const none = this.none(r.spot)
    // Before 'Update' the line for the rating is empty
    if (this.old && walled(r)) return [el('em', 'mk-l'), el('small', '', r.spot.tag ?? '')]
    if (!this.rich || none) return [el('em', '', none ? this.w.t('notFound') : this.note(r.spot))]
    const sc = score(this.got(r.spot), this.w, 'em')
    const s = r.s === null ? '' : this.trek(r.s)
    if (walled(r)) return [...(sc ? [sc] : []), el('small', '', this.w.list(r.spot.tag, s))]
    if (r.spot.tag && sc) sc.append(el('span', 'tg', r.spot.tag))
    return [sc ?? el('em', '', this.note(r.spot))]
  }
  private trek = (s: number): string => this.w.how(this.spec.mode, this.w.span(s / 60))
  /** Open right now? true: something has changed */
  private shutting(): boolean {
    const now = chinaNow()
    let any = false
    for (const r of this.rows) {
      const o = this.rich ? openAt(this.got(r.spot), now, this.w) : null
      if (o?.say === r.open?.say) continue
      r.open = o
      any = true
      this.fill(r, null)
    }
    return any
  }
  private val = (r: Row, k: By): number | null => (k === 'far' ? r.s : (this.got(r.spot)?.[k] ?? null))
  protected override turned(): void {
    this.seg?.remove()
    this.seg = null
    this.chip.remove()
    this.opened = false
    this.order = 'far'
    if (this.pick0) this.choose(null)
    // Photos that are there stay
    for (const r of this.rows) {
      if (!this.rich) {
        r.tag?.remove()
        r.tag = null
        r.open = null
        r.s = r.m = null
        r.time.textContent = ''
      }
      if (this.old) r.soon = !r.has
      else if (!this.rich) r.soon = false
      if (!r.has && this.by) {
        r.shot = null
        this.patch(r, r.spot)
      } else this.fill(r, null)
    }
    this.pn.hidden = !this.full
    this.groups()
    this.sort()
  }
  private on = (r: Row): boolean => (this.rich ? !this.opened || !!r.open?.on : !this.g || r.spot.kind === this.g)
  private groups(): void {
    if (this.full) return this.orders()
    const have = KINDS.filter((k) => this.rows.some((r) => r.spot.kind === k))
    const key = have.join()
    if (have.length < 2) this.g = ''
    if (this.seg?.dataset.n === key || have.length < 2) return
    const all: (Kind | '')[] = ['', ...have]
    this.seg?.remove()
    this.seg = strip(all.map((k) => this.w.t(k || 'all')), this.w.t('kinds'), (i) => this.only(all[i]!), Math.max(0, all.indexOf(this.g)))
    this.seg.dataset.n = key
    this.head.append(this.seg)
  }
  /** What to sort by; 'Open now' only if something is closed */
  private orders(): void {
    // Before 'Update' they are there but cannot be pressed: places to eat most likely have all three, sights have no price
    const have = this.old ? BYS.filter((k) => k !== 'cost' || this.rows.some((r) => r.spot.kind !== 'see')) : BYS.filter((k) => k === 'far' || this.rows.filter((r) => this.val(r, k) !== null).length > 1)
    const key = have.join()
    if (this.rows.some((r) => r.open?.on === false) && !this.chip.isConnected) this.head.append(this.chip)
    if (have.length < 2 || this.seg?.dataset.n === key) {
      if (have.length < 2) {
        this.seg?.remove()
        this.seg = null
      }
    } else {
      this.seg?.remove()
      this.seg = strip(have.map((k) => this.w.t(k)), this.w.t('sort'), (i) => {
        this.order = have[i]!
        this.moved(() => this.sort())
        this.env.changed()
      }, Math.max(0, have.indexOf(this.order)))
      this.seg.dataset.n = key
    }
    if (!this.seg) return
    this.seg.inert = this.old
    this.head.append(this.seg)
  }
  /** Nearest first, or by what was chosen; lines together, photos together */
  private sort(): void {
    const k = this.order
    const up = (r: Row): number => (k === 'rating' ? -(this.val(r, k) ?? -1) : (this.val(r, k) ?? 1e9))
    const L = [...this.rows].sort((a, b) => up(a) - up(b) || (a.s ?? 1e9) - (b.s ?? 1e9))
    this.rows = L
    this.marks()
    for (const r of L) {
      r.el.hidden = !this.on(r);
      (walled(r) ? this.wall : this.list).append(r.el)
    }
    this.list.hidden = ![...this.list.children].some((c) => !(c as HTMLElement).hidden)
    this.wall.hidden = ![...this.wall.children].some((c) => !(c as HTMLElement).hidden)
    const n = L.filter((r) => walled(r) && this.on(r)).length
    this.wall.dataset.n = String(n < 4 || n === 6 || (this.full && n === 5) ? 3 : n === 4 || n === 7 || n === 8 || this.full ? 4 : 5)
    flag(this.wall, 'data-two', n === 2 || n === 4)
    const T = L.filter(this.on)
    const most = Math.max(0, ...T.map((r) => (r.s ?? 0) / 60))
    const known = T.some((r) => r.s !== null)
    this.write(this.sub, known ? this.w.t('within', { n: T.length, by: this.w.by(this.spec.mode), t: this.w.span(Math.max(5, Math.ceil(most / 5) * 5)) }) : this.w.t('places', { n: T.length }))
  }
  /** The points on the map, in the order of the list */
  private marks(): void {
    if (this.full) return this.labels()
    wires(this.dots, JSON.stringify([this.spec.home.name, this.rows.map((r) => r.spot.name)]), () => [
      ...this.rows.map((r) => {
        const g = sel('g', { 'data-g': r.spot.kind })
        const i = icon(r.spot.kind as IconName)
        for (const [k, v] of Object.entries({ class: 'gi', x: -7.5, y: -7.5, width: 15, height: 15 })) i.setAttribute(k, String(v))
        g.append(sel('circle', { r: 12.5 }), i, sel('text', { class: 'nm', x: 19, dy: '.36em' }, r.spot.name))
        g.setAttribute('data-off', '19')
        return g
      }),
      base(this.spec.home.name),
    ])
    this.rows.forEach((r, i) => {
      const far = r === this.pick0 && this.leg ? `\u2003${this.trek(this.leg.s)}` : ''
      const t = this.dots.children[i]!.lastElementChild!
      if (t.textContent !== r.spot.name + far) t.textContent = r.spot.name + far
    })
    this.tint()
    this.lines()
  }

  /** With data from AMap: labels with the number the list is sorted by, or the name if there is none */
  private labels(): void {
    wires(this.dots, JSON.stringify(['rich', this.spec.home.name]), () => [base(this.spec.home.name)])
    for (const r of this.rows) {
      const v = this.val(r, this.order)
      const say = v === null ? brief(r.spot.name) : this.order === 'far' ? this.w.span(v / 60) : this.order === 'rating' ? v.toFixed(1) : this.w.price(Math.round(v))
      const star = v !== null && this.order === 'rating'
      if (!r.tag) {
        r.tag = btn('vt', null, r.spot.name, () => this.choose(r))
        r.tag.append(el('span'))
        r.tag.addEventListener('pointerenter', () => this.over(r))
        r.tag.addEventListener('pointerleave', () => this.over(null))
        this.box.append(r.tag)
      }
      flag(r.tag, 'data-shut', r.open?.on === false)
      const key = `${star}${say}`
      if (r.tag.dataset.n === key) continue
      const first = !r.tag.dataset.n
      r.tag.dataset.n = key
      const was = r.tag.lastElementChild as HTMLElement
      const now = el('span')
      now.append(...(star ? [icon('star')] : []), document.createTextNode(say))
      for (const x of [...r.tag.children]) if (x !== was) x.remove()
      r.tag.append(now)
      const out = first || !this.shown ? null : anim(was, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-9px)' }], { duration: 200, fill: 'forwards' })
      if (!out) {
        was.remove()
        continue
      }
      was.style.position = 'absolute'
      out.onfinish = () => was.remove()
      anim(now, [{ opacity: 0, transform: 'translateY(9px)' }, { opacity: 1, transform: 'none' }], { duration: 280 })
    }
    this.tint()
    this.lines()
  }
  /** The chosen place: a line below the map */
  private detail(): void {
    const r = this.rich ? this.pick0 : null
    this.pn.inert = !r
    flag(this.pn, 'data-on', !!r)
    if (!r) return
    const f = this.got(r.spot)
    const n = el('div', 'fd-n')
    n.append(el('b', '', r.spot.name), el('small', '', this.w.list(r.spot.tag, r.open?.say ?? hoursText(f, this.w)) || (f?.address ?? '')))
    if (f?.address) n.title = f.address
    const dl = el('dl')
    const add = (k: string, v: string): void => {
      const d = el('div')
      const dd = el('dd')
      big(dd, v)
      d.append(el('dt', '', k), dd)
      dl.append(d)
    }
    if (f?.rating) add(this.w.t('rating'), f.rating.toFixed(1))
    if (f?.cost) add(this.w.t('cost'), this.w.price(Math.round(f.cost)))
    const m = this.leg?.m ?? r.m
    const s = this.leg?.s ?? r.s
    if (s !== null) add(`${this.w.go(this.spec.mode)}${m === null ? '' : ` ${this.w.far(m)}`}`, this.w.span(s / 60))
    const o = this.pn.firstElementChild!
    const same = o.firstElementChild?.firstElementChild?.textContent === r.spot.name
    o.replaceChildren(n, dl, btn('ib', 'x', this.w.t('close'), () => this.choose(null)))
    if (!same) anim(o, [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 300 })
  }

  // It is known

  protected override again(): void {
    this.asked = ''
    this.seen.clear()
    this.look([this.spec.home, ...this.spec.list])
    this.placed()
  }
  protected override placed(): void {
    const { home, list, mode, wip } = this.spec
    if (this.old) return
    const all = !wip && this.settled([home, ...list])
    const h = this.at(home)
    if (all && h) {
      const have = list.filter((x) => this.at(x))
      const bad = strays([h, h, h, ...have.map((x) => this.at(x)!)], FAR[mode])
      const far = have.filter((_, i) => bad.has(i + 3))
      far.forEach((x) => this.drop(x))
    }
    this.shutting()
    for (const r of this.rows) this.fill(r, null)
    if (this.rich) {
      this.orders()
      this.labels()
    }
    // In the order they were written, not as sorted: then it is the same question and not asked again
    const T = list.flatMap((x) => this.rows.find((r) => r.spot.name === x.name && this.at(x)) ?? [])
    const P = [...(h ? [h] : []), ...T.map((r) => this.at(r.spot)!)]
    this.nowhere(all && !P.length)
    if (P.length && (h || all)) this.atlas.aim(this.view(), 500)
    this.atlas.setSpots(P)
    if (all && h && T.length) this.table(h, T)
    this.stamp()
    this.grow()
  }
  /** How far each is. AMap only does this on foot and by car; the positions are the same, so OpenStreetMap does the rest */
  private lens = (P: Pos[], anew = false): ReturnType<Wire['table']> => this.env.wire.table({ by: this.spec.mode === 'foot' || this.spec.mode === 'car' ? (this.old ? 'amap' : this.by!) : 'osm', go: this.spec.mode, P }, anew)
  /** Ask again for ratings, hours and distances */
  protected override async pull(anew: boolean): Promise<() => void> {
    const { home, list, mode } = this.spec
    const L = [home, ...list].filter((x) => !x.wip)
    const M = await this.ask(L, anew)
    const h = anew ? this.at(home) : this.spotOf(M, home)?.pos
    if (!h) return () => this.keep(M)
    let T = this.posOf(anew ? null : M, list)
    if (!anew) {
      const bad = strays([h, h, h, ...T], FAR[mode])
      T = T.filter((_, i) => !bad.has(i + 3))
    }
    if (T.length)
      await this.lens([h, ...T], anew).catch((e: unknown) => {
        if (e instanceof Gone) throw e
      })
    return () => {
      this.keep(M)
      this.shutting()
      for (const r of this.rows) this.fill(r, null)
      this.asked = ''
      this.placed()
      this.moved(() => this.sort())
      this.detail()
    }
  }
  protected override send(): Send | null {
    const L: Stop[] = (this.pick0 ? [this.pick0] : this.rows.filter(this.on)).flatMap((r) => {
      const pos = this.at(r.spot)
      return pos ? [{ name: r.spot.name, pos }] : []
    })
    if (!L.length || this.spec.wip) return null
    const to = this.by === 'amap' || L.every((p) => mainland(p.pos)) ? 'amap' : 'google'
    // A link to Google Maps cannot have several places that do not belong together: the first one, if none is chosen
    const P = to === 'amap' ? fit(to, L) : L.slice(0, 1)
    return { to, kind: 'spots', P, say: P.length > 1 ? this.w.t('places', { n: P.length }) : P[0]!.name }
  }
  private view(): Pos[] {
    const h = this.at(this.spec.home)
    return [h, ...this.rows.filter(this.on).map((r) => this.at(r.spot))].filter((p) => p !== null)
  }
  private table(h: Pos, T: Row[]): void {
    const P = [h, ...T.map((r) => this.at(r.spot)!)]
    const key = P.join('>')
    if (key === this.asked) return
    this.asked = key
    this.lens(P).then(
      (L) => {
        if (this.dead || this.asked !== key) return
        T.forEach((r, i) => {
          r.s = L[i]?.s ?? null
          r.m = L[i]?.m ?? null
          r.time.textContent = r.s === null ? '' : this.w.span(r.s / 60)
          if (this.rich) this.fill(r, null)
        })
        this.moved(() => this.sort())
        this.env.changed()
      },
      (e) => {
        if (this.dead) return
        if (e instanceof Gone) return this.fall()
        if (!(e instanceof Unready)) return
        this.asked = ''
        this.trouble('tiles')
      },
    )
  }
  override reveal(): void {
    super.reveal()
    this.placed()
  }
  /** The points pop up one after the other */
  private grow(): void {
    if (!this.shown || this.pops) return this.lines()
    if (this.first && motionOn()) {
      // After an update they wait until the map is nearly there
      this.first = false
      this.pops = window.setTimeout(() => {
        this.pops = 0
        this.grow()
      }, 900)
      return this.lines()
    }
    this.first = false
    const step = (): void => {
      this.pops = 0
      if (this.dead) return
      const r = this.rows.find((x) => !this.seen.has(x) && this.at(x.spot))
      if (!r) return
      this.seen.add(r)
      this.lines()
      if (motionOn() && this.atlas.visible) this.pops = window.setTimeout(step, 70)
      else step()
    }
    step()
  }

  // Pointed at, chosen

  private over(r: Row | null): void {
    this.hot = r ? this.rows.indexOf(r) : -1
    this.tint()
  }
  private tint(): void {
    this.now = this.pick0 ? this.rows.indexOf(this.pick0) : -1
    this.rows.forEach((r, i) => {
      for (const e of [r.el, this.rich ? r.tag : this.dots.children[i]]) {
        if (!e) continue
        flag(e, 'data-now', i === this.now)
        flag(e, 'data-hot', i === this.hot)
      }
    })
    const r = this.rich ? null : this.rows[this.hot >= 0 ? this.hot : this.now]
    this.pop(r ? this.at(r.spot) : null, r?.has ? r.shot : null)
  }
  /** Choose one: the route is drawn from the start. Again: not any more */
  private choose(r: Row | null): void {
    const had = this.pick0
    const h = this.at(this.spec.home)
    const p = r && this.at(r.spot)
    this.pick0 = r === this.pick0 || !h || !p ? null : r
    this.leg = null
    this.atlas.wipe()
    this.marks()
    this.detail()
    this.stamp()
    if (this.rich && had !== this.pick0) this.atlas.aim(this.pick0 && h && p ? [h, p] : this.view(), 600, true)
    if (this.rich) this.env.changed()
    const me = this.pick0
    if (!me || !h || !p) return
    this.env.wire.route({ by: this.by!, go: this.spec.mode, P: [h, p] }).then(
      ([l]) => {
        if (this.dead || this.pick0 !== me) return
        this.leg = l ?? null
        this.atlas.setWay(l ? [h, ...l.line, p] : [])
        this.marks()
        this.detail()
        if (this.rich && l) this.atlas.aim([h, ...l.line, p], 500)
        void this.atlas.draw(600)
      },
      (e) => e instanceof Gone && !this.dead && this.fall(),
    )
  }
  private only(k: Kind | ''): void {
    this.choose(null)
    this.g = k
    this.env.kept.group = ['', 'eat', 'cafe', 'see'].indexOf(k)
    this.moved(() => this.sort())
    this.env.changed()
    this.atlas.aim(this.view(), 500, true)
  }
  /** Sorted again, each slides to its new place; new ones fade in */
  private moved(f: () => void): void {
    const at = (r: Row): DOMRect | null => (r.el.hidden || !r.el.isConnected ? null : r.el.getBoundingClientRect())
    const was = new Map(this.rows.map((r) => [r, at(r)]))
    f()
    if (!this.shown) return
    for (const r of this.rows) {
      const b = at(r)
      if (!b) continue
      const a = was.get(r)
      if (a && Math.abs(a.left - b.left) + Math.abs(a.top - b.top) < 1) continue
      anim(r.el, a ? [{ transform: `translate(${a.left - b.left}px,${a.top - b.top}px)` }, { transform: 'none' }] : [{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: EASE })
    }
  }
  protected override lines(): void {
    if (!this.atlas.placed) return
    const h = this.at(this.spec.home)
    const o = h && this.atlas.xy(h)
    if (this.rich) this.tags(o)
    else this.put(this.rows.map((r) => this.at(r.spot)), (i) => this.shown && this.seen.has(this.rows[i]!) && this.on(this.rows[i]!), o ? [{ l: o[0] - 10, t: o[1] - 11, r: o[0] + wide(this.spec.home.name), b: o[1] + 11 }] : [])
    const g = this.dots.lastElementChild as SVGElement | null
    if (g) flag(g, 'data-in', !!h && this.shown)
    if (o && g) g.style.transform = `translate(${o[0]}px,${o[1]}px)`
    this.hang()
  }
  /** Labels make room for each other, the start and its name; while one is chosen, none is shown where the map fades out at the bottom */
  private tags(o: [number, number] | null): void {
    const L = this.rows.filter((r) => r.tag)
    const P: ([number, number] | null)[] = L.map((r) => {
      const p = this.at(r.spot)
      return p && this.on(r) && this.shown && this.seen.has(r) ? this.atlas.xy(p) : null
    })
    const w = L.map((r) => ((r.tag!.lastElementChild as HTMLElement).offsetWidth || 30) + 18)
    const at = P.length
    if (o) {
      P.push([o[0] + wide(this.spec.home.name) / 2 - 8, o[1]])
      w.push(wide(this.spec.home.name) + 10)
    }
    // And for the button at the bottom left
    const own = this.corner()
    if (own) {
      P.push([own.r / 2, own.t + 26])
      w.push(own.r)
    }
    for (let k = 0; k < 14; k++)
      for (let a = 0; a < P.length; a++)
        for (let b = a + 1; b < P.length; b++) {
          const p = P[a]
          const q = P[b]
          if (!p || !q) continue
          const dx = q[0] - p[0]
          const dy = q[1] - p[1]
          const ox = (w[a]! + w[b]!) / 2 + 4 - Math.abs(dx)
          const oy = 31 - Math.abs(dy)
          if (ox <= 0 || oy <= 0) continue
          const fix = b >= at
          const i = ox < oy ? 0 : 1
          const by = Math.min(ox, oy) * ((i ? dy : dx) < 0 ? -1 : 1) * (fix ? 1 : 0.5)
          p[i] -= by
          if (!fix) q[i] += by
        }
    const W = this.box.clientWidth
    const H = this.box.clientHeight
    L.forEach((r, i) => {
      const p = P[i]
      const t = r.tag!
      flag(t, 'data-in', !!p && p[0] > 0 && p[1] > 8 && p[0] < W && p[1] < H - (this.pick0 && this.pick0 !== r ? 34 : 6))
      t.style.width = `${w[i]}px`
      if (p) t.style.transform = `translate(${p[0].toFixed(1)}px,${p[1].toFixed(1)}px) translate(-50%,-50%)`
    })
  }
  override dispose(): void {
    clearInterval(this.tick)
    clearTimeout(this.pops)
    super.dispose()
  }
}
