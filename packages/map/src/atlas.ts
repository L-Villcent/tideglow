// One flat map: the base map and routes, with MapLibre. Numbers, names and labels are drawn on top by the cards themselves; xy() says where.
//
// Canvases are given back: a page can only have a dozen or so with WebGL, and the light takes two. So a map is awake or at rest: it is made just before it
// comes into view, and a while after it has left it is swapped for a still picture. Coming back it is made again as it was: the view, how far the route
// is drawn and its colours are all kept here and not in MapLibre.
// Nothing is drawn while nothing moves, and animations stop out of sight.
import type { GeoJSONSource, Map as GlMap } from 'maplibre-gl'
import { motionOn } from './motion'
import { clamp, frame, merc, type Pad, type Pos } from './geo'
import type { Tiles } from './options'
import { ALT, baseLayers, inkOf, mapStyle, NONE } from './style'
import { type Gl, gl } from './load'

/** Awake at the same time, at most; never one in view */
const AWAKE_MAX = 5
/** Out of view for this long: at rest */
const REST_MS = 12_000
const SANS = "system-ui, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei UI', sans-serif"
const io = (t: number): number => (t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2)

const awake = new Set<Atlas>()
const byBox = new WeakMap<Element, Atlas>()
let watch: IntersectionObserver | null = null
const seer = (): IntersectionObserver =>
  (watch ??= new IntersectionObserver(
    (es) => {
      for (const x of es) byBox.get(x.target)?.seen(x.isIntersecting)
    },
    { rootMargin: '40% 0px' },
  ))
/** For tests */
export const awakeCount = (): number => awake.size

/** What a map looked like when its card went: shown first when it comes back, until the base map is there. Only the last few are kept */
export interface Was {
  still: HTMLCanvasElement
  w: number
  h: number
  dark: boolean
  /** What it was drawn from: points, routes, colours */
  sig: string
  center: Pos
  zoom: number
  touched: boolean
}
/** What stays when a card has gone */
export interface Nook {
  was?: Was
}
const STILL_MAX = 8
const nooks: Nook[] = []

/** Another card for the same city: it goes on with the picture of the last one, nothing is empty in between */
export function pass(from: Nook, to: Nook): void {
  if (from === to || !from.was || to.was) return
  to.was = from.was
  delete from.was
  nooks[nooks.indexOf(from)] = to
}

/** The same for all maps of a page */
export interface Setup {
  tiles: Tiles
  worker?: string | URL
}
export interface AtlasPort {
  readonly setup: Setup
  readonly locale: string
  /** 'Hold Ctrl and scroll to zoom the map', and the same for a Mac */
  readonly hints: readonly [string, string]
  pad(): Pad
  /** The view has changed: put everything on top in its place */
  moved(): void
  /** It was dragged and is somewhere else (shows the button that goes back) */
  away(on: boolean): void
  /** There is no map, or no tiles; null: it works again */
  trouble(what: 'gl' | 'tiles' | null): void
  /** It goes on from the last picture: everything on top is simply there */
  again(): void
}
/** Colours, and the share of the way they start from */
export type Mix = [from: number, color: string][]
const FLY_MS = 1300
const lineOf = (c: readonly Pos[]) => ({ type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates: c as unknown as number[][] } })
const many = <T>(features: T[]) => ({ type: 'FeatureCollection' as const, features })

/** Up to p the new colours, then still the old ones */
export function blend(was: Mix, to: Mix, p: number): Mix {
  const cur = was.filter(([q]) => q <= p).at(-1) ?? was[0]!
  const out: Mix = to.filter(([q]) => q <= p)
  for (const x of [[Math.max(p, 1e-4), cur[1]] as Mix[number], ...was.filter(([q]) => q > p)]) if (!out.length || x[0] > out.at(-1)![0]) out.push(x)
  return out
}

export class Atlas {
  private map: GlMap | null = null
  private still: HTMLCanvasElement | null = null
  private waking = false
  private dead = false
  private near = false
  private restTimer: ReturnType<typeof setTimeout> | undefined
  private readonly ro: ResizeObserver
  private w = 0
  private h = 0
  private center: Pos = [0, 0]
  private zoom = 2
  /** Where to stay: so that these fit */
  private points: readonly Pos[] = []
  private home0: { center: Pos; zoom: number } | null = null
  private touched = false
  /** Above this city for now (an old answer, nothing was looked up yet) */
  private over: { center: Pos; zoom: number } | null = null
  /** From above the city to the route: until then every move is a slow flight */
  private far = 0
  private pen = 0
  /** Until then the route is simply there and not drawn again */
  private calm = 0
  /** Routes */
  private way: readonly Pos[] = []
  private alt: (readonly Pos[])[] = []
  private spots: readonly Pos[] = []
  /** Share that is drawn; share already travelled (null: nobody is travelling) */
  shown = 0
  at: number | null = null
  private dyes: Mix | null = null
  private dyeing = 0
  get mix(): Mix | null {
    return this.dyes
  }
  set mix(m: Mix | null) {
    this.dyeing++
    this.dyes = m
  }
  /** Colours of the route, from the theme */
  tint: { route: string; rest: string; up: string } | null = null

  constructor(
    readonly box: HTMLElement,
    private readonly port: AtlasPort,
    private dark: boolean,
    private readonly most = 15,
    private readonly nook: Nook = {},
  ) {
    byBox.set(box, this)
    seer().observe(box)
    this.ro = new ResizeObserver(() => this.sized())
    this.ro.observe(box)
  }

  get ink() {
    const c = inkOf(this.dark)
    return this.tint ? { ...c, ...this.tint } : c
  }
  /** There is a view: things can be put on it */
  get placed(): boolean {
    return !!this.home0 && this.w > 0
  }

  // The view

  xy(p: Pos): [number, number] {
    const s = 512 * 2 ** this.zoom
    const a = merc(p)
    const c = merc(this.center)
    return [(a[0] - c[0]) * s + this.w / 2, (a[1] - c[1]) * s + this.h / 2]
  }

  /** What has to fit. ms: how long the move takes, 0 for none. Stays where it is once somebody has dragged it, unless forced */
  aim(P: readonly Pos[], ms = 0, force = false): void {
    if (!P.length) return
    this.points = P
    this.over = null
    if (force) this.touched = false
    this.settle(performance.now() < this.far ? FLY_MS : ms)
  }
  /** Above this city */
  park(center: Pos, zoom: number): void {
    this.over = { center, zoom }
    this.touched = false
    this.settle(0)
  }
  /** The next move is the flight from above the city */
  depart(): void {
    this.touched = false
    this.far = performance.now() + 400
  }
  private settle(ms: number): void {
    if ((!this.points.length && !this.over) || !this.w) return
    const first = !this.home0
    this.home0 = this.over ?? frame(this.points, this.w, this.h, this.port.pad(), this.most)
    if (this.adopt()) return void this.wake()
    if (this.touched) return
    this.go(this.home0, first || !motionOn() ? 0 : ms)
    void this.wake()
  }
  private get sig(): string {
    return JSON.stringify([this.over, this.points.length, this.points[0], this.points.at(-1), this.way.length, this.way[0], this.way.at(-1), this.alt.map((a) => a.length), this.tint?.route])
  }
  /** The last picture still fits: put it there, and the route counts as drawn */
  private adopt(): boolean {
    const o = this.nook.was
    if (!o || !this.home0 || this.map || this.still || o.w !== this.w || o.h !== this.h || o.dark !== this.dark || o.sig !== this.sig) return false
    delete this.nook.was
    this.box.after((this.still = o.still))
    this.pen++
    this.shown = 1
    this.calm = performance.now() + 500
    this.center = o.center
    this.zoom = o.zoom
    this.touched = o.touched
    this.port.again()
    this.port.moved()
    this.told()
    return true
  }
  /** Leave a picture behind */
  private leave(): void {
    // Not with half a route: it would not fit when it comes back
    if (!this.still || !this.w || (this.way.length > 1 && this.shown < 1) || this.at !== null) return
    this.nook.was = { still: this.still, w: this.w, h: this.h, dark: this.dark, sig: this.sig, center: this.center, zoom: this.zoom, touched: this.touched }
    const i = nooks.indexOf(this.nook)
    if (i >= 0) nooks.splice(i, 1)
    nooks.push(this.nook)
    while (nooks.length > STILL_MAX) delete nooks.shift()!.was
  }
  private go(c: { center: Pos; zoom: number }, ms: number): void {
    if (this.map && ms) {
      const far = Math.hypot(...this.xy(c.center).map((v, i) => v - (i ? this.h : this.w) / 2)) > this.w * 1.4
      const to = { center: [c.center[0], c.center[1]] as [number, number], zoom: c.zoom, duration: ms }
      if (far) this.map.flyTo(to)
      else this.map.easeTo(to)
      return
    }
    this.center = c.center
    this.zoom = c.zoom
    this.map?.jumpTo({ center: [c.center[0], c.center[1]], zoom: c.zoom })
    this.port.moved()
  }
  home(ms = 600): void {
    this.touched = false
    this.settle(ms)
    this.told()
  }
  zoomBy(d: number): void {
    this.touched = true
    this.map?.easeTo({ zoom: this.zoom + d, duration: motionOn() ? 260 : 0 })
  }
  private wasAway = false
  private told(): void {
    const c = this.home0
    const on = !!c && this.touched && (Math.abs(this.zoom - c.zoom) > 0.04 || Math.hypot(...this.xy(c.center).map((v, i) => v - (i ? this.h : this.w) / 2)) > 6)
    if (on !== this.wasAway) this.port.away((this.wasAway = on))
  }
  /** Measure (the card asks for it once when it is new, without waiting for the ResizeObserver) */
  sized(): void {
    const w = this.box.clientWidth
    const h = this.box.clientHeight
    if (!w || !h || (w === this.w && h === this.h)) return
    this.w = w
    this.h = h
    this.still?.remove()
    this.still = null
    this.map?.resize()
    if (this.touched) this.port.moved()
    else this.settle(0)
  }

  // Routes

  setWay(P: readonly Pos[]): void {
    this.way = P
    this.adopt()
    this.source('way', P.length > 1 ? lineOf(P) : many([]))
  }
  setAlt(L: (readonly Pos[])[]): void {
    this.alt = L
    this.adopt()
    this.source('alt', many(L.filter((c) => c.length > 1).map(lineOf)))
  }
  /** The other routes fade in once the first is drawn */
  showAlt(L: (readonly Pos[])[], ms: number): void {
    const m = this.map
    const fade = !!m?.getLayer('alt') && motionOn()
    const set = (k: string, v: unknown): void => void m!.setPaintProperty('alt', k as never, v as never)
    if (fade) {
      set('line-opacity-transition', { duration: 0, delay: 0 })
      set('line-opacity', 0)
    }
    this.setAlt(L)
    if (!fade) return
    requestAnimationFrame(() => {
      if (this.map !== m || !m!.getLayer('alt')) return
      set('line-opacity-transition', { duration: ms, delay: 0 })
      set('line-opacity', ALT)
    })
  }
  /** Where our own names are: those of the base map make room */
  setSpots(P: readonly Pos[]): void {
    this.spots = P
    this.source('spot', many(P.map((p) => ({ type: 'Feature' as const, properties: {}, geometry: { type: 'Point' as const, coordinates: [p[0], p[1]] } }))))
  }
  private source(id: string, data: object): void {
    (this.map?.getSource(id) as GeoJSONSource | undefined)?.setData(data as never)
  }

  /** Colours by shown, at and mix */
  shade(): void {
    const m = this.map
    if (!m?.getLayer('way')) return
    const c = this.ink
    const s = this.shown
    const cut = Math.max(s, 2e-5)
    const line = (id: string, color: string): void => void m.setPaintProperty(id, 'line-gradient', ['step', ['line-progress'], color, cut, s < 1 ? NONE : color])
    const st: unknown[] = ['step', ['line-progress']]
    if (s <= 0) st.push(NONE, 2, NONE)
    else if (this.mix?.length) {
      st.push(this.mix[0]![1])
      let at = 0
      for (const [p, color] of this.mix.slice(1)) if (p > at && p < s) st.push((at = p), color)
      if (s < 1) st.push(cut, NONE)
      else if (st.length < 5) st.push(2, NONE)
    } else {
      st.push(c.route)
      const a = this.at
      if (a !== null && a < s) st.push(Math.max(a, 1e-5), c.rest)
      if (s < 1) st.push(cut, NONE)
      else if (st.length < 5) st.push(2, NONE)
    }
    m.setPaintProperty('way', 'line-gradient', st as never)
    line('fall', this.dark ? 'rgba(0,0,0,.6)' : 'rgba(60,40,20,.34)')
    line('under', c.case)
  }
  /** Other colours: they change from the start to the end */
  recolor(to: Mix | null, ms: number): void {
    const was = this.dyes
    this.mix = to
    if (!was || !to || !motionOn() || !this.near || this.shown < 1 || JSON.stringify(was) === JSON.stringify(to)) return this.shade()
    const me = this.dyeing
    let t0 = 0
    const tick = (n: number): void => {
      if (this.dead || me !== this.dyeing) return
      t0 ||= n
      const k = clamp((n - t0) / ms, 0, 1)
      this.dyes = k < 1 ? blend(was, to, io(k)) : to
      this.shade()
      if (k < 1) requestAnimationFrame(tick)
    }
    this.dyes = was
    requestAnimationFrame(tick)
  }
  /** Draw the route; at once when nobody sees it. Called again, the last call is off */
  draw(ms: number, step?: (s: number) => void): Promise<boolean> {
    const me = ++this.pen
    return new Promise((ok) => {
      let t0 = 0
      const tick = (n: number): void => {
        if (this.dead || me !== this.pen) return ok(false)
        t0 ||= n
        const k = motionOn() && this.near && n > this.calm ? clamp((n - t0) / ms, 0, 1) : 1
        this.shown = io(k)
        this.shade()
        step?.(this.shown)
        if (k < 1) requestAnimationFrame(tick)
        else ok(true)
      }
      requestAnimationFrame(tick)
    })
  }
  /** Take the route away */
  wipe(): void {
    this.pen++
    this.shown = 0
    this.shade()
  }

  // Awake, at rest

  get visible(): boolean {
    return this.near
  }
  seen(on: boolean): void {
    this.near = on
    clearTimeout(this.restTimer)
    if (on && this.map) this.map.triggerRepaint()
    else if (on) void this.wake()
    else this.restTimer = setTimeout(() => this.rest(), REST_MS)
  }

  private async wake(): Promise<void> {
    if (this.map || this.waking || this.dead || !this.near || !this.home0 || !this.w) return
    this.waking = true
    let g: Gl
    try {
      g = await gl(this.port.setup.worker)
    } catch {
      this.waking = false
      return this.port.trouble('gl')
    }
    this.waking = false
    if (this.map || this.dead || !this.near) return
    for (const a of awake) if (awake.size >= AWAKE_MAX && !a.near) a.rest()
    try {
      this.map = new g.Map({
        container: this.box,
        style: mapStyle(this.dark, this.port.locale, this.port.setup.tiles),
        attributionControl: false,
        cooperativeGestures: true,
        locale: { 'CooperativeGesturesHandler.WindowsHelpText': this.port.hints[0], 'CooperativeGesturesHandler.MacHelpText': this.port.hints[1] },
        center: [this.center[0], this.center[1]],
        zoom: this.zoom,
        minZoom: 2,
        maxZoom: 17,
        pitchWithRotate: false,
        dragRotate: false,
        localIdeographFontFamily: SANS,
        pixelRatio: Math.min(2, Math.max(devicePixelRatio, 1.5)),
        canvasContextAttributes: { antialias: true },
        fadeDuration: motionOn() ? 200 : 0,
      })
    } catch {
      return this.port.trouble('gl')
    }
    awake.add(this)
    const m = this.map
    m.touchZoomRotate.disableRotation()
    m.keyboard.disableRotation()
    m.on('error', (e) => {
      // Without heights there are no hills, and a tile that does not exist is no trouble
      if (this.map === m && (e as { sourceId?: string }).sourceId === 'v' && (!this.listed || (e.error as { status?: number } | undefined)?.status !== 404)) this.port.trouble('tiles')
    })
    m.once('style.load', () => {
      if (this.map !== m) return
      this.setWay(this.way)
      this.setAlt(this.alt)
      this.setSpots(this.spots)
      this.shade()
    })
    m.on('move', () => {
      if (this.map !== m) return
      const c = m.getCenter()
      this.center = [c.lng, c.lat]
      this.zoom = m.getZoom()
      this.port.moved()
      this.told()
    })
    // Somebody moved it by hand: it does not move by itself any more
    for (const k of ['dragstart', 'zoomstart', 'movestart'] as const) m.on(k, (e) => (e as { originalEvent?: unknown }).originalEvent && (this.touched = true))
    m.getCanvas().addEventListener('webglcontextlost', () => this.map === m && this.rest())
    const shown = (): void => {
      if (this.map !== m) return
      const s = this.still
      this.still = null
      if (s) {
        // What is below looks the same already: the one on top fades, and nothing shows through
        this.box.style.transition = 'none'
        requestAnimationFrame(() => requestAnimationFrame(() => (this.box.style.transition = '')))
        const a = motionOn() && s.isConnected ? s.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, fill: 'forwards' }) : null
        if (a) a.onfinish = () => s.remove()
        else s.remove()
      }
      this.box.dataset.on = ''
      delete this.nook.was
    }
    m.once('idle', shown)
    if (!this.still) m.once('render', shown)
  }

  /** Swap it for a still picture and give the canvas back */
  rest(): void {
    const m = this.map
    if (!m) return
    // Nothing is kept that was not finished
    if (this.w && this.box.dataset.on !== undefined) {
      try {
        const from = m.getCanvas()
        if ((from.getContext('webgl2') as WebGL2RenderingContext | null)?.isContextLost()) throw 0
        const c = document.createElement('canvas')
        c.width = from.width
        c.height = from.height
        c.className = 'still'
        m.redraw()
        c.getContext('2d')!.drawImage(from, 0, 0)
        this.still?.remove()
        this.box.after((this.still = c))
      } catch {
        /* the context is gone: drawn again when it comes back */
      }
    }
    this.map = null
    awake.delete(this)
    m.remove()
    delete this.box.dataset.on
    // Lost while in view (the graphics card was reset)
    if (this.near && !this.dead) void this.wake()
  }

  /** The base map has said where its tiles are */
  private get listed(): boolean {
    return !!(this.map?.getSource('v') as { tiles?: string[] } | undefined)?.tiles?.length
  }
  /** Load the tiles again */
  retry(): void {
    this.port.trouble(null)
    if (!this.map) return void this.wake()
    // Not even the list of tiles is there: start over
    if (!this.listed) return this.rest()
    this.map.refreshTiles('v')
  }

  dress(dark: boolean, tint: Atlas['tint']): void {
    const same = this.dark === dark
    this.dark = dark
    this.tint = tint
    const m = this.map
    if (!m) {
      // The still picture has the old colours: drawn again when it is seen
      if (!same) {
        this.still?.remove()
        this.still = null
      }
      return
    }
    if (!m.getLayer('way')) return void m.once('style.load', () => this.dress(dark, tint))
    if (!same) {
      for (const l of baseLayers(dark, this.port.locale, !!this.port.setup.tiles.height)) for (const [k, v] of Object.entries(l.paint ?? {})) if (/color|exaggeration/.test(k)) m.setPaintProperty(l.id, k as never, v as never)
      m.setPaintProperty('alt', 'line-color', inkOf(dark).soft)
    }
    this.shade()
  }

  dispose(): void {
    this.dead = true
    this.pen++
    clearTimeout(this.restTimer)
    seer().unobserve(this.box)
    this.ro.disconnect()
    this.rest()
    this.leave()
    this.still?.remove()
  }
}
