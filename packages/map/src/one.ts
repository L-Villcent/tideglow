// A single place: map and photos in one block. Without photos only the map.
// Sights in China that both services know have a switch: OpenStreetMap first, whose data may be stored and is there again when the page is opened again.
// AMap is only asked for once it is chosen. Restaurants and shops are left to AMap: OpenStreetMap easily has another branch of the same name.
import { anim, beat, btn, Card, type CardEnv, el, icon, type Lit, roll, score, sel } from './card'
import { Switch } from './corner'
import { chinaNow, hoursText, openAt } from './facts'
import { mainland, type Send } from './link'
import type { Shot } from './photos'
import type { By } from './protocol'
import type { Spec, Spot } from './spec'
import type { Found } from './wire'
import type { Say } from './words'

type OneSpec = Extract<Spec, { kind: 'one' }>
const SHOP = /店|餐|饭|酒家|酒楼|酒馆|茶馆|茶室|菜馆|面馆|小馆|火锅|烧烤|小吃|咖啡|甜品|烘焙|面包|料理|食堂|排档|bistro|caf[eé]|coffee|restaurant|\bbar\b/i
const shop = (x: Spot): boolean => x.kind !== 'see' || SHOP.test(x.name)
const about = (f: Found | null, x: Spot, by: By | null, w: Say): string => w.list(x.text ?? f?.address ?? f?.area, (by === 'amap' ? openAt(f, chinaNow(), w)?.say : null) ?? x.hours ?? hoursText(f, w))

export class One extends Card<OneSpec> {
  /** What each of them knows, and its photos */
  private readonly f: Partial<Record<By, Found>> = {}
  private readonly shots: Partial<Record<By, Shot[]>> = {}
  private ready = false
  private asked = false
  private readonly grid = el('div', 'on-l')
  private readonly wall = el('div', 'mp-ps')
  private readonly cells: HTMLElement[] = []
  private pv: Switch | null = null
  /** Which one is chosen, also while it is still being asked */
  private want0: By = 'osm'
  private turn = 0
  /** After an update the pin comes down once the map has got there */
  private pinned = true

  constructor(spec: OneSpec, env: CardEnv) {
    super(spec, env, 'one', () => ({ l: 40, r: 40, t: 56, b: 40 }), 15)
    this.grid.append(this.box, this.wall)
    this.el.append(this.grid)
    this.take(spec)
  }
  take(spec: OneSpec): void {
    this.spec = spec
    const x = spec.x
    this.h3.textContent = spec.title || x.name
    this.tell()
    const g = sel('g', { class: 'pt' })
    g.append(sel('path', { d: 'M0 0C-3-7-11-12-11-20a11 11 0 0122 0C11-12 3-7 0 0z' }), sel('circle', { cy: -20, r: 4 }), sel('text', { class: 'nm', x: 17, dy: '-1.2em' }, x.name))
    this.dots.replaceChildren(g)
    if (!spec.wip) this.look([x])
    if (!spec.wip && !x.wip && !this.asked) void this.shoot()
    this.placed()
  }

  // Whose data

  protected override bets = false
  protected override async prefer(): Promise<void> {
    const x = this.spec.x
    const own = shop(x) ? null : await this.env.wire.place({ s: x, by: 'osm' }).catch(() => null)
    if (this.dead) return
    if (!own) return void super.prefer()
    this.f.osm = own
    // A choice made here is kept as long as the page is open
    const had = this.env.kept.amap ? await this.env.wire.place({ s: x, by: 'amap' }).catch(() => null) : null
    if (this.dead) return
    if (had) this.f.amap = had
    this.dual = true
    this.pv = new Switch(this.w, (k) => void this.to(k))
    this.box.append(this.pv.el)
    this.want0 = had ? 'amap' : 'osm'
    this.pv.press(this.want0)
    this.change(this.want0, x, this.f[this.want0]!)
    this.decide()
  }
  /** The other one */
  private async to(k: By): Promise<void> {
    if (k === this.want0) return
    const me = ++this.turn
    const x = this.spec.x
    this.want0 = k
    this.pv!.press(k)
    this.pv!.busy(false)
    if (!this.f[k] || (k === 'amap' && !this.shots.amap)) {
      this.pv!.busy(true)
      this.soften()
      this.write(this.sub, this.w.t('asking'))
      const t0 = performance.now()
      const ok = await this.limit(this.fetch(x)).catch(() => false)
      await beat(Math.max(0, 620 - (performance.now() - t0)))
      if (this.dead || me !== this.turn) return
      this.pv!.busy(false)
      if (!ok) {
        this.want0 = 'osm'
        this.pv!.press('osm')
        this.soften()
        this.write(this.sub, this.w.t('noAmap'))
        await beat(2000)
        if (this.dead || me !== this.turn) return
        this.soften()
        return this.tell()
      }
    }
    this.env.kept.amap = k === 'amap' ? 1 : 0
    this.soften()
    this.change(k, x, this.f[k]!)
  }
  /** The place as AMap knows it, with its photos */
  private async fetch(x: Spot): Promise<boolean> {
    const f = await this.env.wire.place({ s: x, by: 'amap' })
    if (!f) return false
    this.shots.amap = await this.three(f, x)
    this.f.amap = f
    return true
  }
  private async three(f: Found | null, x: Spot): Promise<Shot[]> {
    const L = await Promise.all((f?.photos ?? []).slice(0, 3).map((q) => this.env.pics.amap(q, x)))
    return L.filter((p) => p !== null)
  }

  // Photos

  /** One photo with OpenStreetMap; up to three from AMap, and if it has none the same one */
  private async shoot(): Promise<void> {
    const x = this.spec.x
    this.asked = true
    const own = await this.pic(x)
    if (this.dead) return
    this.ready = true
    // Before 'Update' the map takes the whole block
    if (this.old) return
    const by = this.by ?? 'osm'
    if (by === 'amap') {
      const L = await this.three(this.got(x) ?? (await this.env.wire.place({ s: x, by: 'amap' }).catch(() => null)), x)
      if (this.dead) return
      this.shots.amap = L.length ? L : own ? [own] : []
    } else this.shots.osm = own ? [own] : []
    if (by !== (this.by ?? 'osm')) return
    this.fill()
    this.env.changed()
  }
  protected override turned(): void {
    if (!this.by || !this.ready) return
    // 'Update', or the other source
    if (this.shots[this.by]) this.fill()
    else void this.shoot()
  }
  private mine = (): Shot[] => this.shots[this.by ?? 'osm'] ?? []
  /** Other photos: the large one fades over, those below come up from the edge */
  private fill(): void {
    const L = this.mine()
    const first = !this.cells.length
    L.forEach((s, j) => {
      let c = this.cells[j]
      if (!c) {
        const b = btn('mph', null, this.w.t('photo'), () => this.env.view(this.mine(), j, b))
        const none = el('span', 'mp-pi')
        none.append(icon('see'))
        b.append(none)
        this.cells.push((c = b))
        this.wall.append(b)
      }
      const old = c.querySelector('img')
      if (old?.src === s.src) return
      const im = el('img')
      im.src = s.src
      im.alt = s.name
      if (old) old.after(im)
      else c.append(im)
      const a = this.shown && !first ? anim(im, [{ opacity: 0 }, { opacity: 1 }], { duration: 480, easing: 'ease' }) : null
      if (a) a.onfinish = () => old?.remove()
      else old?.remove()
    })
    this.cells.forEach((c, j) => (c.inert = j >= L.length))
    // First there with no height, then opened up: otherwise nobody would see them rise
    void this.wall.offsetHeight
    this.grid.dataset.n = String(L.length)
    if (first && this.soft) this.cells.forEach((c, j) => anim(c, [{ opacity: 0, transform: 'translateX(28px)' }, { opacity: 1, transform: 'none' }], { duration: 480, delay: 120 + j * 90, fill: 'backwards' }))
  }

  private tell(): void {
    const x = this.spec.x
    const f = this.got(x)
    const m = this.by === 'amap' ? score(f, this.w) : null
    const t = this.old ? '' : about(f, x, this.by, this.w)
    roll(this.sub, `${m?.textContent ?? ''}|${t}`, () => (m ? [m, t] : [t]), this.soft)
  }
  parts(): HTMLElement[] {
    return [this.head, this.box, ...this.cells.filter((c) => !c.inert)]
  }
  override lit(part: HTMLElement): Lit[] {
    return this.cells.includes(part) ? [{ el: part, rad: 4, full: this.ready }] : super.lit(part)
  }
  override reveal(): void {
    super.reveal()
    this.lines()
  }
  protected override again(): void {
    this.look([this.spec.x])
  }
  protected override async pull(anew: boolean): Promise<() => void> {
    const x = this.spec.x
    const f = this.spotOf(await this.ask([x], anew), x)
    if (!anew) {
      this.shots.amap = await this.three(f, x)
      if (!this.shots.amap.length) delete this.shots.amap
    }
    return () => {
      if (f) this.keep(new Map([[this.key(x), f]]))
      this.tell()
    }
  }
  protected override send(): Send | null {
    const x = this.spec.x
    const pos = this.at(x)
    if (!pos || this.spec.wip) return null
    return { to: this.dual || this.by === 'amap' || mainland(pos) ? 'amap' : 'google', kind: 'spots', P: [{ name: x.name, pos }], say: x.name }
  }
  protected override placed(): void {
    const p = this.at(this.spec.x)
    this.nowhere(this.none(this.spec.x))
    this.tell()
    this.stamp()
    if (!p) return
    this.atlas.aim([p], 500)
    this.atlas.setSpots([p])
    if (this.first) {
      this.first = false
      void beat(700).then(() => this.dead || ((this.pinned = true), this.lines()))
      this.pinned = false
    }
    this.lines()
  }
  protected override lines(): void {
    if (this.atlas.placed) this.put([this.at(this.spec.x)], () => this.shown && this.pinned)
  }
}
