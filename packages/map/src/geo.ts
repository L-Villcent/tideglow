// The arithmetic of maps: Mercator, framing, where on its route a day is, roads in pieces. Does not touch the page.
import type { Go, Pos } from './protocol'
import type { Spot } from './spec'
import type { Say } from './words'

export type { Pos }
export const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x))
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t

/** The world is a square from 0 to 1 */
export const merc = ([x, y]: Pos): [number, number] => [x / 360 + 0.5, 0.5 - Math.log(Math.tan(Math.PI / 4 + (clamp(y, -85, 85) * Math.PI) / 360)) / Math.PI / 2]
export const unmerc = (x: number, y: number): Pos => [(x - 0.5) * 360, (Math.atan(Math.sinh((0.5 - y) * 2 * Math.PI)) * 180) / Math.PI]

/** Metres between two points */
export function metres(a: Pos, b: Pos): number {
  const r = Math.PI / 180
  const h = Math.sin(((b[1] - a[1]) * r) / 2) ** 2 + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin(((b[0] - a[0]) * r) / 2) ** 2
  return 12_742_000 * Math.asin(Math.min(1, Math.sqrt(h)))
}

export interface Pad {
  l: number
  r: number
  t: number
  b: number
}
/** The view that just holds these points: centre and zoom */
export function frame(P: readonly Pos[], w: number, h: number, p: Pad, most: number): { center: [number, number]; zoom: number } {
  const M = P.map(merc)
  const xs = M.map((q) => q[0])
  const ys = M.map((q) => q[1])
  const x0 = Math.min(...xs)
  const x1 = Math.max(...xs)
  const y0 = Math.min(...ys)
  const y1 = Math.max(...ys)
  // Less room at the sides when it is narrow, or the route shrinks to a dot
  const k = Math.min(1, (w * 0.45) / (p.l + p.r || 1))
  const l = p.l * k
  const iw = Math.max(40, w - l - p.r * k)
  const ih = Math.max(40, h - p.t - p.b)
  const s = Math.min(iw / (x1 - x0 || 1e-9), ih / (y1 - y0 || 1e-9), 512 * 2 ** most)
  const c = unmerc((x0 + x1) / 2 + (w / 2 - (l + iw / 2)) / s, (y0 + y1) / 2 + (h / 2 - (p.t + ih / 2)) / s)
  return { center: [c[0], c[1]], zoom: Math.log2(s / 512) }
}

/** Encoded polyline, precision 5 */
export function unpack(s: string): Pos[] {
  const out: Pos[] = []
  let i = 0
  let x = 0
  let y = 0
  const one = (): number => {
    let r = 0
    let k = 0
    let c: number
    do {
      c = s.charCodeAt(i++) - 63
      r |= (c & 31) << k
      k += 5
    } while (c >= 32 && i < s.length)
    return r & 1 ? ~(r >> 1) : r >> 1
  }
  while (i < s.length) {
    y += one()
    x += one()
    out.push([x / 1e5, y / 1e5])
  }
  return out
}

/** A piece of road: its name, how long, how far up (metres) */
export type Step = readonly [name: string, m: number, up: number]
export interface Leg {
  m: number
  s: number
  line: Pos[]
  steps: Step[]
  /** When it was asked */
  at?: number
  /** AMap: traffic, toll, traffic lights, what a taxi costs; for public transport the fare and the pieces of the way */
  jam?: Jam[]
  toll?: number
  lights?: number
  taxi?: number
  fare?: number
  parts?: Hop[]
}
export type Jam = readonly [k: 'ok' | 'slow' | 'jam' | '', m: number]
/** A piece of a way by public transport: a walk or a ride */
export interface Hop {
  k: 'walk' | 'ride'
  m: number
  s: number
  line: Pos[]
  /** Which line; empty for a walk */
  name: string
  way: 'metro' | 'bus' | 'rail'
  /** On, by way of, off */
  halts: string[]
  exit?: string
}

/** A line, and where on it a share of the way is */
export class Path {
  readonly line: Pos[] = []
  private readonly cum: number[] = [0]
  add(P: readonly Pos[]): void {
    for (const p of P) {
      const q = this.line.at(-1)
      if (q && q[0] === p[0] && q[1] === p[1]) continue
      if (q) {
        const a = merc(q)
        const b = merc(p)
        this.cum.push(this.cum.at(-1)! + Math.hypot(a[0] - b[0], a[1] - b[1]))
      }
      this.line.push(p)
    }
  }
  get len(): number {
    return this.cum.at(-1)!
  }
  point(k: number): Pos | null {
    if (this.line.length < 2) return this.line[0] ?? null
    const c = clamp(k, 0, 1) * this.len
    let lo = 1
    let hi = this.cum.length - 1
    while (lo < hi) {
      const m = (lo + hi) >> 1
      if (this.cum[m]! >= c) hi = m
      else lo = m + 1
    }
    const a = this.cum[lo - 1]!
    const t = (c - a) / (this.cum[lo]! - a || 1)
    const A = this.line[lo - 1]!
    const B = this.line[lo]!
    return [lerp(A[0], B[0], t), lerp(A[1], B[1], t)]
  }
}

export interface Halt {
  spot: Spot
  /** null: not found */
  pos: Pos | null
  stay: number
  /** From the last place that was found */
  leg: Leg | null
  in: number
  out: number
  /** Share of the route up to here */
  at: number
}
const STAY = 60
/** One day: times, route, where it is when. A place that was not found takes its time too, the route leaves it out */
export class Day {
  readonly halts: Halt[] = []
  readonly path = new Path()
  readonly t0: number
  readonly t1: number
  readonly m: number
  readonly s: number
  constructor(list: readonly Spot[], start: number, pos: (s: Spot) => Pos | null, leg: (a: Pos, b: Pos) => Leg | null) {
    let t = start
    let last: Pos | null = null
    for (const spot of list) {
      const p = pos(spot)
      let l: Leg | null = null
      if (p && last) {
        l = leg(last, p)
        if (l) {
          t += l.s / 60
          this.path.add([last, ...l.line, p])
        } else this.path.add([last, p])
      } else if (p) this.path.add([p])
      const stay = spot.stay ?? STAY
      this.halts.push({ spot, pos: p, stay, leg: l, in: t, out: t + stay, at: this.path.len })
      t += stay
      last = p ?? last
    }
    for (const h of this.halts) h.at = this.path.len ? h.at / this.path.len : 0
    this.t0 = start
    this.t1 = t
    this.m = this.halts.reduce((a, h) => a + (h.leg?.m ?? 0), 0)
    this.s = this.halts.reduce((a, h) => a + (h.leg?.s ?? 0), 0)
  }
  /** At t: share of the route, and which stop (-1: on the way) */
  where(t: number): { k: number; i: number } {
    const H = this.halts
    if (t <= this.t0) return { k: 0, i: 0 }
    for (const [i, h] of H.entries()) {
      const n = H[i + 1]
      if (t <= h.out) return { k: h.at, i }
      if (n && t < n.in) return { k: lerp(h.at, n.at, (t - h.out) / (n.in - h.out)), i: -1 }
    }
    return { k: 1, i: H.length - 1 }
  }
}

/** A piece of the time bar: a stay (i: which stop) or on the way (i: -1) */
export interface Slice {
  i: number
  a: number
  b: number
  x: number
  w: number
}
/** Across: stays get 40 % by time, ways 60 % by distance; without ways the stays get everything */
export function slices(d: Day): Slice[] {
  const stay = d.halts.reduce((a, h) => a + h.stay, 0) || 1
  const way = d.m
  const part = way ? 0.4 : 1
  const out: Slice[] = []
  let x = 0
  for (const [i, h] of d.halts.entries()) {
    if (i && way) {
      const w = (0.6 * (h.leg?.m ?? 0)) / way
      if (w) out.push({ i: -1, a: d.halts[i - 1]!.out, b: h.in, x, w })
      x += w
    }
    const w = (part * h.stay) / stay
    out.push({ i, a: h.in, b: h.out, x, w })
    x += w
  }
  return out
}
export function toX(S: readonly Slice[], t: number): number {
  const g = S.find((q) => t <= q.b + 1e-6) ?? S.at(-1)!
  return g.x + g.w * clamp((t - g.a) / (g.b - g.a || 1), 0, 1)
}
export function toT(S: readonly Slice[], x: number): number {
  const g = S.find((q) => x <= q.x + q.w) ?? S.at(-1)!
  return g.a + (g.b - g.a) * clamp((x - g.x) / (g.w || 1), 0, 1)
}

/** A piece of the strip that shows a way */
export interface Road {
  /** Share */
  w: number
  k: 'line' | 'up' | 'walk' | 'ok' | 'slow' | 'jam'
  name: string
  say: string
}
/** Roads in pieces: less than 5 % of the way goes with its neighbour, and what was put together is called after its longest road. Uphill: more than 6 m and 2.5 % */
export function roads(steps: readonly Step[], go: Go, w: Say): Road[] {
  const steep = (m: number, up: number): boolean => go !== 'car' && up > 6 && up / m > 0.025
  const sum = steps.reduce((a, x) => a + x[1], 0)
  interface Q {
    n: string
    mix: boolean
    m: number
    up: number
    big: [string, number]
  }
  const out: Q[] = []
  for (const [raw, m, up] of steps) {
    if (m <= 0) continue
    const n = raw.replace(/（.*?）|\(.*?\)/g, '').trim()
    const l = out.at(-1)
    const small = m < sum * 0.05
    if (l && ((n && l.n === n) || (l.mix && (small || (!n && steep(m, up) === steep(l.m, l.up)))))) {
      l.m += m
      l.up += up
      if (n && m > l.big[1]) l.big = [n, m]
    } else out.push({ n: small ? '' : n, mix: small || !n, m, up, big: n ? [n, m] : ['', 0] })
  }
  for (let k = out.length - 1; k > 0; k--)
    if (out[k]!.m < sum * 0.035) {
      out[k - 1]!.m += out[k]!.m
      out[k - 1]!.up += out[k]!.up
      out.splice(k, 1)
    }
  const hill = out.some((x) => steep(x.m, x.up))
  return out.map((x) => {
    const up = steep(x.m, x.up)
    const some = x.big[1] > x.m * 0.08 && !!x.big[0]
    return { w: x.m / sum, k: up ? 'up' : 'line', name: x.n || (some ? w.t('around', { road: x.big[0] }) : ''), say: up ? w.t('uphill', { d: w.far(x.m) }) : hill && !x.n && !some ? w.t('flat', { d: w.far(x.m) }) : w.far(x.m) }
  })
}
/** Metres up on the whole way */
export const climb = (d: Day): number => d.halts.reduce((a, h) => a + (h.leg?.steps.reduce((s, x) => s + Math.max(0, x[2]), 0) ?? 0), 0)

/** Far away from all the others is most likely the wrong place: counts as not found. limit: as far as it may be (metres) */
export function strays(P: readonly Pos[], limit: number): Set<number> {
  const out = new Set<number>()
  if (P.length < 3) return out
  const mid = (v: number[]): number => v.sort((a, b) => a - b)[v.length >> 1]!
  const c: Pos = [mid(P.map((p) => p[0])), mid(P.map((p) => p[1]))]
  P.forEach((p, i) => metres(p, c) > limit && out.add(i))
  return out
}

export const clock = (t: number): string => {
  const m = Math.round(t)
  return `${Math.floor(m / 60) % 24}:${String(m % 60).padStart(2, '0')}`
}
