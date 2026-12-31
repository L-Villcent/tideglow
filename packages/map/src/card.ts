// What all map cards share: a line with the title, the map, and whatever belongs below it. More is shown when more is known; what is not known
// takes no place. The card lies outside the frame, but in the same element (layer.ts), so it need not follow when the page scrolls.
import { motionOn } from './motion'
import { Atlas, type Nook, pass, type Setup } from './atlas'
import { Renew } from './corner'
import { anim, btn, el, flag, icon, roll, sel } from './dom'
import { chinaNow } from './facts'
import { clamp, clock, type Pad, type Pos } from './geo'
import type { Send } from './link'
import { Phone } from './phone'
import type { Pics, Shot } from './photos'
import type { By } from './protocol'
import type { Spec, Spot } from './spec'
import { type Found, Gone, Unready, type Wire } from './wire'
import type { Say } from './words'

export * from './dom'
const POP = 'cubic-bezier(.3,1.35,.4,1)'
/** An old answer shows the whole city first */
const CITY_ZOOM = 10.6
/** 'Update' takes this long at most */
const PULL_MS = 45_000
const pause = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))
/** '★ 4.7  ¥36': what there is of it, null if there is nothing */
export const score = (f: Found | null, w: Say, tag = 'span'): HTMLElement | null => {
  if (!f?.rating && !f?.cost) return null
  const e = el(tag as 'span', 'mk-l')
  if (f.rating) {
    const s = el('span')
    s.append(icon('star'), document.createTextNode(f.rating.toFixed(1)))
    e.append(s)
  }
  if (f.cost) e.append(el('span', '', w.price(Math.round(f.cost))))
  return e
}

export interface CardEnv {
  dark(): boolean
  tint(): NonNullable<Atlas['tint']>
  readonly say: Say
  readonly wire: Wire
  readonly setup: Setup
  readonly credit: readonly Credit[]
  open(url: string): void
  pics: Pics
  /** Look at the photos in full size */
  view(shots: Shot[], at: number, from: HTMLElement): void
  /** A part is new, has moved, or its photo is there */
  changed(): void
  /** Still needed when the card comes back: which day, which way to go, whether it was updated */
  kept: Record<string, number>
  /** Where the last picture of the map is kept */
  nook: Nook
  /** Written since the page was opened. AMap's results are not stored: older answers only ask it once 'Update' is pressed */
  fresh(): boolean
  /** The card that was here before, if that was waiting for 'Update' too */
  from: Ahead | null
}
/** What a card leaves to the next one, when another tab is opened */
export interface Credit {
  name: string
  url: string
}
export interface Ahead {
  city?: string
  nook: Nook
}
/** The shapes light divides a part into */
export interface Lit {
  el: Element
  rad: number
  /** A photo or a map: light waits until it is there */
  full?: boolean
  /** Only as much of it as shows inside this */
  within?: Element
}
export type State = Found | null | 'wait'

export abstract class Card<S extends Spec = Spec> {
  readonly el = el('figure', 'mapc')
  readonly head = el('header', 'tp-h')
  readonly box = el('div', 'tp-m')
  protected readonly h3 = el('h3')
  protected readonly sub = el('span', 'sub')
  protected readonly dots = sel('svg', { class: 'tp-w' })
  protected readonly atlas: Atlas
  protected dead = false
  /** The light has gone: only now the route is drawn */
  protected shown = false
  protected gap = 25
  protected hot = -1
  protected now = -1
  protected readonly w: Say
  private readonly notice = el('div', 'tp-say')
  private readonly bub = el('div', 'tp-bub')
  private popped: Pos | null = null
  private readonly found = new Map<string, State>()
  private lost = false
  /** Who is asked; null: not known yet */
  protected by: By | null = null
  private asking = false
  /** An old answer that needs AMap: only names, texts and a map of the city, until 'Update' is pressed */
  protected old = false
  /** The first data after 'Update': points and route appear from the beginning */
  protected first = false
  /** Until then numbers roll when they change (it has just been updated) */
  private rolling = 0
  /** Both know the place: a switch at the bottom left instead of 'Update' */
  protected dual = false
  private busy = false
  private readonly want = new Map<string, Spot>()
  private readonly credit = el('span', 'tp-by')
  private readonly renew: Renew
  private readonly phone: Phone
  protected decide!: () => void
  private readonly decided = new Promise<void>((r) => (this.decide = r))

  constructor(
    protected spec: S,
    protected readonly env: CardEnv,
    look: string,
    protected readonly pad: () => Pad,
    most?: number,
  ) {
    const w = (this.w = env.say)
    this.renew = new Renew(w, () => void this.update(), () => w.t(this.road ? 'updateTraffic' : 'update'))
    this.phone = new Phone(w, () => this.send(), () => ({ el: this.el, top: this.box.offsetTop + 10 }), env.open)
    this.el.dataset.look = look
    this.head.append(this.h3, this.sub)
    const v = el('div', 'tp-v')
    const z = el('div', 'tp-z')
    const out = btn('', 'out', w.t('zoomOut'), () => this.atlas.zoomBy(-1))
    const back = btn('back', 'home', w.t('reset'), () => this.atlas.home())
    back.inert = true
    z.append(back, out, btn('', 'in', w.t('zoomIn'), () => this.atlas.zoomBy(1)))
    this.bub.append(el('img'))
    this.bub.firstElementChild!.setAttribute('alt', '')
    this.notice.hidden = true
    this.thank(false)
    this.box.append(v, el('div', 'mp-fog'), this.dots, this.credit, z, this.bub, this.renew.el, this.notice)
    this.head.append(this.phone.el)
    this.el.append(this.head, this.box)
    this.atlas = new Atlas(
      v,
      {
        setup: env.setup,
        locale: w.locale,
        hints: [w.t('ctrlScroll'), w.t('cmdScroll')],
        // Points and routes stay clear of the button at the bottom left
        pad: () => {
          const p = pad()
          return this.by === 'amap' ? { ...p, b: Math.max(p.b, 60) } : p
        },
        moved: () => this.lines(),
        away: (on) => {
          flag(this.box, 'data-away', on)
          back.inert = !on
        },
        trouble: (w) => this.trouble(w),
        again: () => {
          this.el.dataset.back = ''
          setTimeout(() => delete this.el.dataset.back, 500)
        },
      },
      env.dark(),
      most,
      env.nook,
    )
    this.atlas.tint = env.tint()
    this.hue()
  }
  /** Whose data this is. The licences ask for it, so it cannot be turned off */
  private thank(amap: boolean): void {
    this.credit.replaceChildren(
      ...[...this.env.credit, ...(amap ? [{ name: this.w.t('amap'), url: 'https://www.amap.com/' }] : [])].map(({ name, url }) => {
        const a = el('a', '', name)
        a.href = url
        a.addEventListener('click', (e) => {
          e.preventDefault()
          this.env.open(url)
        })
        return a
      }),
    )
  }
  /** Labels and marks in the colour of the route */
  private hue(): void {
    this.el.style.setProperty('--rt', this.atlas.ink.route)
  }

  /** There is more of it (it is still being written) */
  abstract take(spec: S): void
  /** The parts that can appear one by one, in order */
  abstract parts(): HTMLElement[]
  /** Put everything on the map in its place */
  protected abstract lines(): void
  /** The shapes of light for a part */
  lit(part: HTMLElement): Lit[] {
    if (part === this.head) return [{ el: this.h3, rad: 8 }]
    if (part === this.box) return [{ el: part, rad: 10, full: (this.box.firstElementChild as HTMLElement).dataset.on !== undefined || !this.notice.hidden }]
    return [{ el: part, rad: 10 }]
  }
  /** It is in the page now */
  fit(): void {
    this.atlas.sized()
  }
  /** The light has gone */
  reveal(): void {
    this.shown = true
  }

  // Finding places

  protected at(s: Spot): Pos | null {
    const f = this.found.get(this.key(s))
    return f && f !== 'wait' ? f.pos : null
  }
  protected got(s: Spot): Found | null {
    const f = this.found.get(this.key(s))
    return f && f !== 'wait' ? f : null
  }
  /** Looked for, and there is none */
  protected none(s: Spot): boolean {
    return this.found.get(this.key(s)) === null
  }
  protected key = (s: Spot): string => `${s.name}|${s.local ?? ''}|${s.city ?? ''}`
  /** First who should be asked, then where it is */
  private who(): void {
    if (this.asking || this.old || this.dead) return
    this.asking = true
    const L = [...this.want.values()]
    // Another tab: the last card was waiting for 'Update', so most likely this one will too, and need not wait for the server to say so
    if (this.env.from && this.bets && !L.some((s) => s.local)) queueMicrotask(() => !this.dead && !this.by && !this.old && this.hold())
    this.env.wire.who(L).then(
      (by) => {
        this.asking = false
        if (this.dead) return
        if (this.busy || this.by) return this.decide()
        if (by === 'amap') return this.old ? this.decide() : void this.prefer()
        this.old = false
        flag(this.el, 'data-old', false)
        this.known(by)
        this.decide()
      },
      () => {
        this.asking = false
        if (this.dead) return
        this.decide()
        this.trouble('tiles')
      },
    )
  }
  /** May count on AMap when the last card did */
  protected bets = true
  private get city(): string | undefined {
    return [...this.want.values()].find((s) => s.city)?.city
  }
  /** Before another card comes: one that waits for 'Update' leaves its map to the next */
  get ahead(): Ahead | null {
    return this.old ? { city: this.city, nook: this.env.nook } : null
  }
  /** AMap knows these places: ask it now if the answer is new or was updated, otherwise wait */
  protected prefer(): void | Promise<void> {
    if (this.env.fresh() || this.env.kept.fresh) this.known('amap')
    else this.hold()
    this.decide()
  }
  protected known(by: By): void {
    this.by = by
    this.thank(by === 'amap')
    if (by !== 'amap') this.renew.el.hidden = true
    this.turned()
    this.look([...this.want.values()])
    this.placed()
    this.stamp()
    this.env.changed()
  }
  /** AMap's results are not stored: in a page that was opened again there is only the city at first, and OpenStreetMap says where that is */
  protected hold(): void {
    this.old = true
    const a = this.env.from
    if (a?.city && a.city === this.city) pass(a.nook, this.env.nook)
    flag(this.el, 'data-old', true)
    this.renew.put(this.w.t('update'), true, !a)
    this.turned()
    this.stamp()
    this.env.changed()
    void this.town().then((p) => p && this.old && !this.dead && this.atlas.park(p, CITY_ZOOM))
  }
  private async town(): Promise<Pos | null> {
    const L = [...this.want.values()]
    const { city } = this
    // No city: one of the first two places, if OpenStreetMap knows it
    for (const s of [...(city ? [{ name: city, kind: 'see' } as Spot] : []), ...L.slice(0, 2)]) {
      const f = await this.env.wire.place({ s, by: 'osm' }).catch(() => null)
      if (f || this.dead) return f && f.pos
    }
    return null
  }
  /** There is data: the button slides into the corner, the map flies there from above the city */
  private release(): void {
    this.old = false
    this.first = true
    this.soften()
    flag(this.el, 'data-old', false)
    flag(this.box, 'data-fly', true)
    setTimeout(() => flag(this.box, 'data-fly', false), 1500)
    this.atlas.wipe()
    this.atlas.depart()
    this.known('amap')
  }
  /** Text that changes in the next moment rolls */
  protected soften(): void {
    this.rolling = performance.now() + 600
  }
  protected get soft(): boolean {
    return this.shown && performance.now() < this.rolling
  }
  /** Write something: it rolls if there was an update just now */
  protected write(e: HTMLElement, text: string, more: HTMLElement | null = null, delay = 0): boolean {
    return roll(e, `${text}|${more?.textContent ?? ''}`, () => (more ? [text, more] : [text]), this.soft, delay)
  }

  // 'Update' at the bottom left, 'Open on your phone'

  /** Is there traffic in it? */
  protected get road(): boolean {
    return false
  }
  /** When this data was asked for; null: there is none */
  protected since(): number | null {
    const T = [...this.found.values()].flatMap((f) => (f && f !== 'wait' && f.at ? [f.at] : []))
    return T.length ? Math.min(...T) : null
  }
  /** Ask for everything that is on show (anew: also what is known), and return how to put it there */
  protected abstract pull(anew: boolean): Promise<() => void>
  /** What a phone gets; null: nothing */
  protected abstract send(): Send | null
  /** The data is new: so is the time in the corner, and the code for the phone */
  protected stamp(): void {
    const at = this.by === 'amap' && !this.old && !this.dual ? this.since() : null
    if (at && !this.busy) this.renew.put(this.label(at), false)
    this.phone.sync(!this.old && !!this.by)
  }
  private label = (at: number): string => {
    const t = clock(chinaNow(at))
    return this.road ? this.w.t('trafficAt', { t }) : t
  }
  /** 'Update' was pressed */
  private async update(): Promise<void> {
    if (this.busy || this.dead) return
    this.busy = true
    const first = this.old
    const t0 = performance.now()
    this.renew.busy(true)
    this.renew.put(this.w.t('updating'), first)
    let put: (() => void) | null = null
    let gone = false
    try {
      put = await within(this.pull(!first))
    } catch (e) {
      gone = e instanceof Gone
    }
    // However fast it was, the plane flies one round
    await pause(Math.max(0, 620 - (performance.now() - t0)))
    if (this.dead) return
    this.renew.busy(false)
    if (put || gone) {
      this.busy = false
      this.env.kept.fresh = 1
      if (first) this.release()
      else if (put) {
        this.soften()
        put()
        this.stamp()
        this.env.changed()
      }
      if (gone) this.fall()
      return
    }
    this.renew.put(this.w.t('notUpdated'), first)
    await pause(1800)
    if (this.dead) return
    this.busy = false
    if (this.old) this.renew.put(this.w.t('update'), true)
    else this.stamp()
  }
  /** Ask for all of these; it only failed if most of them did */
  protected async ask(L: readonly Spot[], anew: boolean): Promise<Map<string, Found | null>> {
    const out = new Map<string, Found | null>()
    let bad = 0
    await Promise.all(
      L.map((s) =>
        this.env.wire.place({ s, by: 'amap' }, anew).then(
          (f) => out.set(this.key(s), f),
          (e) => {
            if (e instanceof Gone) throw e
            bad++
          },
        ),
      ),
    )
    if (bad * 2 > L.length) throw new Unready('place')
    return out
  }
  /** Take what is new; what was not found this time stays as it was */
  protected keep(M: Map<string, Found | null>): void {
    for (const [k, f] of M) if (f && this.found.get(k)) this.found.set(k, f)
  }
  protected spotOf = (M: Map<string, Found | null>, s: Spot): Found | null => M.get(this.key(s)) ?? null
  /** Where these are, without those that were not found. M: just found; null: what is on show */
  protected posOf = (M: Map<string, Found | null> | null, L: readonly Spot[]): Pos[] => L.map((s) => (M ? (this.spotOf(M, s)?.pos ?? null) : this.at(s))).filter((p) => p !== null)
  /** AMap cannot be used any more: start over with OpenStreetMap */
  protected fall(): void {
    if (this.by !== 'amap') return
    this.env.wire.forget()
    this.found.clear()
    this.known('osm')
    this.again()
  }
  /** The other one, when both know the place: known already, so it changes at once */
  protected change(by: By, s: Spot, f: Found): void {
    this.found.clear()
    this.found.set(this.key(s), f)
    this.known(by)
  }
  protected limit = within
  /** It is known who is asked, or that has changed */
  protected turned(): void {}
  /** A photo: AMap's if it has one, otherwise from where the pictures of the interface come from (not with wide false) */
  protected async pic(s: Spot, wide = true): Promise<Shot | null> {
    await this.decided
    if (this.by === 'amap') {
      const f = await this.env.wire.place({ s, by: 'amap' }).catch(() => null)
      const p = f?.photos?.[0] && (await this.env.pics.amap(f.photos[0], s))
      if (p) return p
    }
    return wide ? this.env.pics.of(s) : null
  }
  /** Not while it is still being written */
  protected look(L: readonly Spot[]): void {
    for (const s of L) if (!s.wip) this.want.set(this.key(s), s)
    const by = this.by
    if (!by) return void (this.want.size && this.who())
    for (const s of L) {
      const k = this.key(s)
      if (s.wip || this.found.has(k)) continue
      this.found.set(k, 'wait')
      this.env.wire.place({ s, by }).then(
        (f) => {
          if (this.dead || this.by !== by) return
          this.found.set(k, f)
          this.placed()
        },
        (e) => {
          if (this.dead || this.by !== by) return
          if (e instanceof Gone) return this.fall()
          this.found.delete(k)
          if (e instanceof Unready) this.trouble('tiles')
        },
      )
    }
  }
  /** Not certain (too far away from the others): counts as not found */
  protected drop(s: Spot): void {
    this.found.set(this.key(s), null)
  }
  protected settled(L: readonly Spot[]): boolean {
    return L.every((s) => {
      const f = this.found.get(this.key(s))
      return f === null || (f !== undefined && f !== 'wait')
    })
  }
  /** One more place is known */
  protected abstract placed(): void
  /** Try again */
  protected abstract again(): void

  protected trouble(w: 'gl' | 'tiles' | null): void {
    // Before 'Update': the map may stay empty, there is only the button
    if (this.old && w) return
    if (!w) {
      this.lost = false
      this.notice.hidden = true
      return
    }
    if (this.lost) return
    this.lost = true
    this.notice.replaceChildren(el('span', '', this.w.t(w === 'gl' ? 'noMap' : 'noTiles')))
    if (w === 'tiles') {
      const b = el('button', '', this.w.t('retry'))
      b.type = 'button'
      b.addEventListener('click', () => {
        this.trouble(null)
        this.atlas.retry()
        this.again()
      })
      this.notice.append(b)
    }
    this.notice.hidden = false
  }
  /** None of them was found */
  protected nowhere(on: boolean): void {
    if (this.lost) return
    this.notice.replaceChildren(...(on ? [el('span', '', this.w.t('notFound'))] : []))
    this.notice.hidden = !on
  }

  // On the map

  /** The photo of the place that is chosen or pointed at grows out of its number; near the top edge it opens downwards */
  protected pop(p: Pos | null, shot: Promise<Shot | null> | null): void {
    if (this.popped === p) return this.hang()
    this.popped = p
    if (!p || !shot) return void flag(this.bub, 'data-on', false)
    void shot.then((s) => {
      if (this.popped !== p || this.dead) return
      flag(this.bub, 'data-on', !!s)
      if (!s) return
      const img = this.bub.firstElementChild as HTMLImageElement
      img.src = s.src
      this.hang()
      anim(img, [{ scale: 0.3, opacity: 0 }, { scale: 1, opacity: 1 }], { duration: 340, easing: POP })
    })
  }
  protected hang(): void {
    if (!this.popped || !this.atlas.placed) return
    const [x, y] = this.atlas.xy(this.popped)
    flag(this.bub, 'data-low', y < 84)
    this.bub.style.transform = `translate(${x}px,${y}px)`
    this.bub.hidden = x < 0 || y < 0 || x > this.box.clientWidth || y > this.box.clientHeight
  }
  /** Names go to the right; if there is something, to the left, above, below or askew. shut: what else to stay clear of */
  protected put(P0: (Pos | null)[], on: (i: number) => boolean = () => true, shut0: readonly Box[] = []): void {
    const W = this.box.clientWidth
    const H = this.box.clientHeight
    const own = this.corner()
    const shut = own ? [...shut0, own] : shut0
    const P = P0.map((p) => (p ? this.atlas.xy(p) : null))
    const ok = P.map((p, i) => !!p && on(i))
    for (let r = 0; r < 12; r++)
      for (let i = 0; i < P.length; i++)
        for (let j = i + 1; j < P.length; j++) {
          if (!ok[i] || !ok[j]) continue
          const a = P[i]!
          const b = P[j]!
          const dx = b[0] - a[0]
          const dy = b[1] - a[1]
          const d = Math.hypot(dx, dy) || 0.01
          if (d >= this.gap) continue
          const e = (this.gap - d) / 2
          const ux = d < 0.1 ? 1 : dx / d
          const uy = d < 0.1 ? 0 : dy / d
          a[0] -= ux * e
          a[1] -= uy * e
          b[0] += ux * e
          b[1] += uy * e
        }
    P.forEach((p, i) => {
      const g = this.dots.children[i] as SVGGElement | undefined
      if (!g) return
      if (!p) return flag(g, 'data-in', false)
      const [x, y] = p
      const t = g.lastElementChild!
      const n = t.textContent ?? ''
      const w = wide(n)
      const hit = (l: number, m = y): boolean =>
        l < 4 || l + w > W - 4 || m < 10 || m > H - 10 ||
        P.some((q, k) => !!q && k !== i && ok[k]! && Math.abs(q[1] - m) < 21 && q[0] > l - 11 && q[0] < l + w + 11) ||
        shut.some((b) => l < b.r && l + w > b.l && m + 9 > b.t && m - 9 < b.b)
      // [where the text starts, how high, which end is at the point]: right, left, above, below, four askew; all taken: right
      type Way = readonly [at: number, dy: number, end: 'start' | 'end' | 'middle']
      const off = Number(g.dataset.off ?? 17)
      const L: Way[] = [[off, 0, 'start'], [-off, 0, 'end'], [0, -26, 'middle'], [0, 26, 'middle'], [-6, -26, 'start'], [-6, 26, 'start'], [6, -26, 'end'], [6, 26, 'end']]
      const from = ([a, , e]: Way): number => (e === 'start' ? x + a - 5 : e === 'end' ? x + a + 5 - w : x - w / 2)
      const [tx, ty, end] = L.find((c) => !hit(from(c), y + c[1])) ?? L[0]!
      g.style.transform = `translate(${x.toFixed(2)}px,${y.toFixed(2)}px)`
      t.setAttribute('x', String(tx))
      t.setAttribute('y', String(ty));
      (t as SVGTextElement).style.textAnchor = end
      flag(g, 'data-in', ok[i]! && x > 4 && y > 4 && x < W - 4 && y < H - 4)
    })
  }

  /** What the button at the bottom left takes: names and labels stay clear of it */
  protected corner(): Box | null {
    const b = this.renew.el
    return b.hidden || this.old ? null : { l: 0, t: this.box.clientHeight - 52, r: 16 + b.offsetWidth, b: this.box.clientHeight }
  }

  dress(): void {
    this.atlas.dress(this.env.dark(), this.env.tint())
    this.hue()
  }
  dispose(): void {
    this.dead = true
    this.phone.shut()
    this.renew.busy(false)
    this.atlas.dispose()
    this.el.remove()
  }
}

export interface Box { l: number; t: number; r: number; b: number }
/** Not for ever */
async function within<T>(p: Promise<T>): Promise<T> {
  p.catch(() => {})
  let off: ReturnType<typeof setTimeout> | undefined
  const bad = new Promise<never>((_, no) => (off = setTimeout(() => no(new Unready('slow')), PULL_MS)))
  return Promise.race([p, bad]).finally(() => clearTimeout(off))
}
/** About how wide a name is, with some room at both ends */
export const wide = (s: string): number => [...s].reduce((a, c) => a + (c > '\u2e80' ? 13 : 7.4), 22)
/** Other points; the same ones are left alone, or they would all pop up again */
export const wires = (w: Element, key: string, make: () => SVGElement[]): void => {
  if ((w as SVGElement).dataset.k === key) return;
  (w as SVGElement).dataset.k = key
  w.replaceChildren(...make())
}
/** A number on the map */
export const pin = (n: number, name: string): SVGElement => {
  const g = sel('g')
  g.append(sel('circle', { r: 11.5 }), sel('text', { dy: '.36em' }, String(n)), sel('text', { class: 'nm', x: 17, dy: '.36em' }, name))
  return g
}
/** Where it starts */
export const base = (name: string, off = 13): SVGElement => {
  const g = sel('g', { class: 'hm', 'data-in': '', 'data-off': off })
  g.append(sel('circle', { r: 8 }), sel('circle', { r: 3, class: 'in' }), sel('text', { class: 'nm', x: off, dy: '.36em' }, name))
  return g
}

/** Slides sideways to a place */
export class Slide {
  private n = 0
  constructor(private readonly l: HTMLElement) {}
  to(x: number): void {
    const a = this.l.scrollLeft
    const b = clamp(x, 0, this.l.scrollWidth - this.l.clientWidth)
    const me = ++this.n
    if (!motionOn()) return void (this.l.scrollLeft = b)
    let t0 = 0
    const go = (t: number): void => {
      if (me !== this.n) return
      t0 ||= t
      const k = clamp((t - t0) / 420, 0, 1)
      this.l.scrollLeft = a + (b - a) * (1 - (1 - k) ** 3)
      if (k < 1) requestAnimationFrame(go)
    }
    requestAnimationFrame(go)
  }
  stop(): void {
    this.n++
  }
}
