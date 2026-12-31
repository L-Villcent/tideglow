// The server half of the map: looks up places and ways for the page, so that no key and no address of a user gets to the services.
// Plain web standards: Node 20, Bun, Deno, route handlers of Next.js. For Express and node:http there is ./node
import type { Ask, Go, Pos, Reply } from '../src/protocol'
import type { AMap } from './amap'
import { memoryCache, type MapCache } from './cache'
import { localeOf } from './names'
import { Gone, Later, readAll, within } from './net'
import type { Look, OpenStreetMap } from './osm'
import { cleanPlace } from './places'

export { amap, type AMap, type AMapKind, type AMapOptions } from './amap'
export { memoryCache, type MapCache } from './cache'
export { openStreetMap, type OpenStreetMap, type OpenStreetMapOptions } from './osm'
export type * from '../src/protocol'

export interface MapServerOptions {
  /** openStreetMap({ app: 'YourApp/1.0 (https://your.app)' }) */
  osm?: OpenStreetMap
  /** amap({ key }), for mainland China */
  amap?: AMap
  /** Default: in memory. AMap's answers never get in there */
  cache?: MapCache
  /** What went wrong, for your log: never with names of places, positions, addresses or keys in it */
  onError?: (message: string) => void
}
/** Answers POST requests of the page. Anybody who can reach it can use it: check who it is first, if your app has users */
export interface MapServer {
  (req: Request): Promise<Response>
  /** The same without HTTP: from the parsed body to the answer. Rejects with a TypeError if it is no question */
  ask(body: unknown): Promise<Reply<Ask['ask']>>
}

const BODY_MAX = 20 << 10
/** Longer than this and the page is told to ask again. The search goes on, and is mostly done by then */
const PATIENCE = 25_000
const PLACES_MAX = 40
const ROUTE_MAX = 14
const TABLE_MAX = 21
const GOES: readonly unknown[] = ['foot', 'bike', 'car', 'transit'] satisfies Go[]

/** Rounded to a metre, or null if anything is wrong with them */
function cleanPoints(go: unknown, points: unknown, max: number): Pos[] | null {
  if (!GOES.includes(go) || !Array.isArray(points) || points.length < 2 || points.length > max) return null
  const good = points.every((q) => Array.isArray(q) && q.length === 2 && q.every(Number.isFinite) && Math.abs(q[0]) <= 180 && Math.abs(q[1]) <= 85)
  return good ? points.map((q) => q.map((v: number) => Math.round(v * 1e5) / 1e5)) as Pos[] : null
}
const blanks = (points: unknown, max: number) => Array<null>(Math.min(max, Math.max(1, Array.isArray(points) ? points.length : 0)) - 1).fill(null)
const json = (body: unknown, status = 200, more?: Record<string, string>) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...more } })

export function mapServer({ osm, amap, cache = memoryCache(), onError }: MapServerOptions): MapServer {
  if (!osm && !amap) throw new Error('mapServer: give it openStreetMap(…), amap(…) or both')

  // —— each thing once ——
  const going = new Map<string, Promise<unknown>>()
  function once<T>(key: string, find: () => Promise<T>): Promise<T> {
    let p = going.get(key) as Promise<T> | undefined
    if (!p) {
      p = find().finally(() => going.delete(key))
      going.set(key, p)
    }
    return p
  }
  /** A cache that fails is only slower */
  async function safely<T>(f: () => T | Promise<T>): Promise<T | undefined> {
    try {
      return await f()
    } catch {
      onError?.('The cache failed')
      return undefined
    }
  }
  const look: Look = (what, find) => {
    const key = `tideglow-map:1:${JSON.stringify(what)}`
    return once(key, async () => {
      const had = await safely(async () => {
        const s = await cache.get(key)
        return typeof s === 'string' ? { value: JSON.parse(s) } : undefined
      })
      if (had) return had.value
      const { value, ms } = await find()
      await safely(() => cache.set(key, JSON.stringify(value), ms))
      return value
    })
  }

  // —— the questions ——
  async function whose(places: unknown): Promise<'osm' | 'amap'> {
    if (!osm) return 'amap'
    if (!amap?.ready('search', 'other')) return 'osm'
    if (!osm.names) return 'amap'
    const asks = (Array.isArray(places) ? places : []).slice(0, PLACES_MAX).map(cleanPlace).filter((a) => a !== null)
    const cities = asks.map((a) => a.city).filter(Boolean)
    // No city at all: the first two places tell
    const votes = cities.length
      ? await Promise.all(cities.map(async (c) => (await osm.city(c, look))?.cn))
      : await Promise.all(asks.slice(0, 2).map(async (a) => (await osm.place(a, localeOf(null, a.name || a.local), look))?.cn))
    return votes.filter(Boolean).length > votes.length / 2 ? 'amap' : 'osm'
  }
  /** Who answers: AMap, OpenStreetMap, or (asked for AMap, and there is none) nobody */
  const by = (b: unknown) => (b === 'amap' || (b === undefined && !osm) ? 'amap' : 'osm')
  function viaAMap<T>(kinds: Parameters<AMap['ready']>, what: unknown[], find: (a: AMap) => Promise<T>): Promise<T> {
    if (!amap?.ready(...kinds)) return Promise.reject(new Gone())
    return once(`amap:${JSON.stringify(what)}`, () => find(amap))
  }

  async function find(q: Record<string, unknown>): Promise<Record<string, unknown>> {
    if (q.ask === 'who') return { by: await whose(q.places) }
    if (q.ask === 'place') {
      const ask = cleanPlace(q)
      if (!ask) return { place: null }
      if (by(q.by) === 'amap') {
        return { place: await viaAMap(['search', 'other'], ['place', ask], async (a) => {
          // They only know cities by their Chinese names. This one is known from before, or found where the others are
          const zh = osm && ask.city && !/\p{Script=Han}/u.test(ask.city) ? await osm.city(ask.city, look).catch(() => null) : null
          return a.place({ ...ask, city: zh?.zh ?? ask.city })
        }) }
      }
      const { cn: _, ...place } = (await osm?.place(ask, localeOf(q.locale, ask.name || ask.local), look)) ?? { cn: false }
      return { place: 'pos' in place ? place : null }
    }
    const route = q.ask === 'route'
    const max = route ? ROUTE_MAX : TABLE_MAX
    const points = cleanPoints(q.go, q.points, max)
    const go = q.go as Go
    const kind = route ? 'route' : 'table'
    const got = !points ? null : by(q.by) === 'amap' ? await viaAMap(['other'], [kind, go, points], (a): Promise<unknown> => a[kind](go, points)) : await osm?.[kind](go, points, look)
    return { [route ? 'legs' : 'to']: got ?? blanks(q.points, max) }
  }

  async function ask(body: unknown): Promise<Reply<Ask['ask']>> {
    const q = (body ?? {}) as Record<string, unknown>
    if (!['who', 'place', 'route', 'table'].includes(q.ask as string)) throw new TypeError('Not a question for the map')
    try {
      return (await within(find(q).then((r) => ({ ok: true, ...r })), PATIENCE, () => ({ ok: false, retry: true, wait: 1000 }))) as Reply<Ask['ask']>
    } catch (e) {
      // Errors of our own say nothing about what was asked; of others, only the kind is safe
      const known = e instanceof Later || e instanceof Gone
      const message = known ? e.message : `Failed (${e instanceof Error ? e.name : typeof e})`
      if (message) onError?.(`${q.ask as string}: ${message}`)
      if (e instanceof Gone) return { ok: false, gone: true }
      return { ok: false, retry: true, ...(e instanceof Later && e.wait > 0 && { wait: Math.round(e.wait) }) }
    }
  }

  async function serve(req: Request): Promise<Response> {
    if (req.method !== 'POST') return json({ error: 'POST only' }, 405, { Allow: 'POST' })
    let body: unknown
    try {
      const b = await readAll(req.body, BODY_MAX)
      if (!b) return json({ error: 'Too long' }, 413)
      body = JSON.parse(new TextDecoder().decode(b))
    } catch {
      return json({ error: 'Not JSON' }, 400)
    }
    try {
      return json(await ask(body))
    } catch {
      return json({ error: 'Not a question for the map' }, 400)
    }
  }
  return Object.assign(serve, { ask })
}
