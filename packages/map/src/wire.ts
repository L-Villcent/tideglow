// Asks the server (../server) where places are and how to get there. Answers are only kept as long as the page is open: AMap does not allow
// its results to be stored, and what may be stored the server stores itself.
import { type Hop, type Jam, type Leg, type Step, unpack } from './geo'
import type { Answers, Ask, By, Go, Pos, Reply } from './protocol'
import { type Spot, spotKey, whoKey } from './spec'

export type AskServer = <K extends keyof Answers>(body: Extract<Ask, { ask: K }>, signal: AbortSignal) => Promise<Reply<K>>
/** Names wait in a queue, one a second, and a card may have a dozen */
const LONG_MS = 90_000
const OSM_MS = 30 * 60_000
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

export interface Photo {
  url: string
  title?: string
}
export interface Found {
  pos: Pos
  area?: string
  open?: [number, number]
  hours?: string
  address?: string
  rating?: number
  cost?: number
  photos?: Photo[]
  /** AMap: when it was asked */
  at?: number
}
/** Could not be asked right now, which is not the same as "there is none" */
export class Unready extends Error {}
/** AMap cannot be used at the moment: the whole card changes over to OpenStreetMap */
export class Gone extends Error {}

const isPos = (v: unknown): v is Pos => Array.isArray(v) && v.length === 2 && Number.isFinite(v[0]) && Number.isFinite(v[1]) && Math.abs(v[0] as number) <= 180 && Math.abs(v[1] as number) <= 85
const word = (v: unknown, n: number): string | undefined => (typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : undefined)
const over0 = (v: unknown, most: number): number | undefined => (typeof v === 'number' && v > 0 && v <= most ? v : undefined)
const bare = (s: Spot) => ({ name: s.name, ...(s.local ? { local: s.local } : {}), ...(s.city ? { city: s.city } : {}) })
const https = (v: unknown): v is string => typeof v === 'string' && /^https:\/\/[^\s"']+$/.test(v)
/** Missing and empty are the same */
const many = <T>(v: unknown, f: (x: unknown) => T[]): T[] | undefined => {
  const L = Array.isArray(v) ? v.slice(0, 2000).flatMap(f) : []
  return L.length ? L : undefined
}
const step = (v: unknown): Step[] => (Array.isArray(v) && Number.isFinite(v[1]) ? [[word(v[0], 60) ?? '', v[1] as number, Number.isFinite(v[2]) ? (v[2] as number) : 0]] : [])
const jam = (v: unknown): Jam[] => (Array.isArray(v) && ['ok', 'slow', 'jam', ''].includes(v[0] as string) && (v[1] as number) > 0 ? [[v[0] as Jam[0], v[1] as number]] : [])
const hop = (v: unknown): Hop[] => {
  const o = v as Record<string, unknown> | null
  if (!o || (o.k !== 'walk' && o.k !== 'ride') || !Number.isFinite(o.s)) return []
  const one = { m: Number(o.m) || 0, s: o.s as number, line: typeof o.line === 'string' ? unpack(o.line) : [] }
  if (o.k === 'walk') return [{ ...one, k: 'walk', name: '', way: 'metro', halts: [] }]
  const halts = [o.from, ...(Array.isArray(o.via) ? (o.via as unknown[]).slice(0, 60) : []), o.to].map((x) => word(x, 30) ?? '')
  return [{ ...one, k: 'ride', name: word(o.name, 40) ?? '', way: o.way === 'bus' || o.way === 'rail' ? o.way : 'metro', halts, exit: word(o.exit, 20) }]
}

/** What was asked stays; what failed is asked again next time. anew: ask again although it is known ("Update"), and only replace it once there is an answer */
function once<K, T>(f: (k: K) => Promise<T>, key: (k: K) => string, most: number): (k: K, anew?: boolean) => Promise<T> {
  const had = new Map<string, Promise<T>>()
  return (k, anew = false) => {
    const id = key(k)
    let p = had.get(id)
    if (p && anew) {
      const now = f(k)
      now.then(() => had.set(id, now), () => {})
      return now
    }
    if (!p) {
      had.set(id, (p = f(k)))
      p.catch(() => had.delete(id))
      if (had.size > most) had.delete(had.keys().next().value!)
    }
    return p
  }
}
/** The usual way to the server: POST with JSON */
export const post = (url: string | URL): AskServer => async (body, signal) => {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal })
  if (!r.ok) throw new Error(`maps: ${r.status}`)
  return r.json()
}

interface RouteAsk {
  by: By
  go: Go
  P: Pos[]
}
const routeKey = (a: RouteAsk): string => JSON.stringify([a.by, a.go, a.P])

export class Wire {
  /** Known already: cards that come back need not ask, and are complete at once */
  private readonly whose = new Map<string, number>()
  constructor(private readonly server: AskServer, private readonly locale: () => string, private readonly onError: (why: string) => void) {}

  /** Three times at most, after as long as the server says */
  private async ask<K extends keyof Answers>(body: Extract<Ask, { ask: K }>): Promise<Answers[K]> {
    for (let i = 0; ; i++) {
      const r = await this.server(body, AbortSignal.timeout(LONG_MS)).catch((e: unknown): null => {
        this.onError(e instanceof Error ? e.message : String(e))
        return null
      })
      if (r?.ok) return r
      if (r && 'gone' in r) throw new Gone(body.ask)
      if (i >= 2) throw new Unready(body.ask)
      await sleep(r?.wait ? Math.min(30_000, Math.max(500, r.wait)) : 3000 * (i + 1))
    }
  }

  /** null: not found, or not certain */
  readonly place = once(
    async ({ s, by }: { s: Spot; by: By }): Promise<Found | null> => {
      const { place: p } = await this.ask<'place'>({ ask: 'place', ...bare(s), by, locale: this.locale() })
      if (!p || !isPos(p.pos)) return null
      const open = Array.isArray(p.open) && p.open.length === 2 && p.open.every(Number.isFinite) ? p.open : undefined
      const photos = many(p.photos, (x) => { const o = x as Photo | null; return https(o?.url) ? [{ url: o!.url, title: word(o!.title, 40) }] : [] })?.slice(0, 6)
      return { pos: p.pos, area: word(p.area, 60), open, hours: word(p.hours, 60), address: word(p.address, 80), rating: over0(p.rating, 5), cost: over0(p.cost, 1e6), photos, ...(by === 'amap' ? { at: Date.now() } : {}) }
    },
    ({ s, by }) => by + this.locale() + spotKey(s),
    400,
  )
  /** By way of these points, one leg after the other; null: no way between two of them */
  readonly route = once(
    async ({ by, go, P }: RouteAsk): Promise<(Leg | null)[]> => {
      const { legs } = await this.ask<'route'>({ ask: 'route', by, go, points: P })
      const at = Date.now()
      return P.slice(1).map((_, i) => {
        const l = Array.isArray(legs) ? legs[i] : null
        if (!l || !Number.isFinite(l.m) || !Number.isFinite(l.s) || typeof l.line !== 'string') return null
        const line = unpack(l.line)
        return line.length > 1 ? { m: l.m, s: l.s, line, steps: Array.isArray(l.steps) ? l.steps.flatMap(step) : [], at, jam: many(l.jam, jam), parts: many(l.parts, hop), toll: over0(l.toll, 1e5), lights: over0(l.lights, 1e4), taxi: over0(l.taxi, 1e6), fare: over0(l.fare, 1e5) } : null
      })
    },
    routeKey,
    200,
  )
  /** How long and how far from the first point to each of the others */
  readonly table = once(
    async ({ by, go, P }: RouteAsk): Promise<({ m: number; s: number } | null)[]> => {
      const { to } = await this.ask<'table'>({ ask: 'table', by, go, points: P })
      return P.slice(1).map((_, i) => {
        const l = Array.isArray(to) ? to[i] : null
        return l && Number.isFinite(l.m) && Number.isFinite(l.s) ? { m: l.m, s: l.s } : null
      })
    },
    routeKey,
    200,
  )
  async who(L: readonly Spot[]): Promise<By> {
    const S = L.slice(0, 40)
    const places = S.map(bare)
    // AMap goes for a whole city. OpenStreetMap only for this list and for a while: AMap may work again
    const [city, one] = [whoKey(S), JSON.stringify(places)]
    if (this.whose.has(city)) return 'amap'
    const had = this.whose.get(one)
    if (had && Date.now() - had < OSM_MS) return 'osm'
    const by: By = (await this.ask<'who'>({ ask: 'who', places })).by === 'amap' ? 'amap' : 'osm'
    this.whose.set(by === 'amap' ? city : one, Date.now())
    if (this.whose.size > 200) this.whose.delete(this.whose.keys().next().value!)
    return by
  }
  forget(): void {
    this.whose.clear()
  }
}
