// OpenStreetMap: names with Nominatim, ways with OSRM, heights from the terrain tiles on AWS
import type { Go, LegSent, Pos } from '../src/protocol'
import { climbs, probeOf, readPng, type Probe, type Track } from './climb'
import { join, pack, thin, unpack } from './line'
import { simple, type Found } from './names'
import { get, Later, parse, turn, within } from './net'
import { lookCity, lookPlace, type City, type Place, type Search, type Wanted } from './places'

export interface OpenStreetMapOptions {
  /**
   * Your app and an address, such as 'MyChat/1.0 (https://my.chat; maps@my.chat)'. Sent as the User-Agent, as it is.
   * The public servers are run on donations and want to know who is asking; they block what does not say so.
   * https://operations.osmfoundation.org/policies/nominatim/
   */
  app: string
  /**
   * Where names are looked up. Default: the public server, https://nominatim.openstreetmap.org. Another address (your own Nominatim, or a paid one):
   * that is asked instead; false: names are not looked up.
   *
   * Using the public server has to be a deliberate, informed decision, so read its policy: https://operations.osmfoundation.org/policies/nominatim/
   * - At most 1 request per second for your whole app, all its users together. This module queues them, but only within one process:
   *   with several, or on serverless, use a server of your own.
   * - Results have to be cached: give `cache` to mapServer if your processes do not live long.
   * - You must be able to switch to another server without a new release: read this option from your configuration.
   */
  nominatim?: string | false
  /**
   * Where ways come from. Default: https://routing.openstreetmap.de (FOSSGIS), also at most 1 request per second, https://routing.openstreetmap.de/about.html.
   * An address: a server with the same three paths, /routed-foot, /routed-bike and /routed-car. An object: one OSRM server for each, those left out have no ways.
   * false: no ways.
   */
  routing?: string | false | Partial<Record<'foot' | 'bike' | 'car', string>>
  /** Tiles with heights (terrarium PNG, 256 pixels) for climbs on foot and by bike, or false */
  height?: string | false
  /** From the start of one request to the next, for each host. Default: 1100 */
  gapMs?: number
}
/** Looks in the cache, else finds it and keeps it for `ms` */
export type Look = <T>(key: unknown[], find: () => Promise<{ value: T; ms: number }>) => Promise<T>
export interface OpenStreetMap {
  /** Are names looked up? */
  readonly names: boolean
  /** @internal */
  city(city: string, look: Look): Promise<City | null>
  /** @internal */
  place(ask: Wanted, locale: string, look: Look): Promise<Place | null>
  /** @internal */
  route(go: Go, points: Pos[], look: Look): Promise<(LegSent | null)[]>
  /** @internal */
  table(go: Go, points: Pos[], look: Look): Promise<({ m: number; s: number } | null)[]>
}

const HOUR = 3600_000
const DAY = 24 * HOUR
const PLACE_MS = 90 * DAY
const NONE_MS = 3 * DAY
const ROUTE_MS = 30 * DAY
/** On foot or by bike, a point this far from the next way (metres) cannot be reached */
const OFF_ROAD = 1500
/** The way is shown without climbs if they take longer */
const HEIGHT_MS = 12_000
const TILES_KEPT = 16
const WHO = 'OpenStreetMap'
const ROUTES = 'The route service'
const OSRM = { foot: ['routed-foot', 'foot'], bike: ['routed-bike', 'bike'], car: ['routed-car', 'driving'] } as const

function base(raw: string, what: string): string {
  if (!/^https?:\/\//i.test(raw) || !URL.canParse(raw)) throw new Error(`openStreetMap: ${what} has to be an address such as https://example.org`)
  return raw.replace(/\/+$/, '')
}

interface Osrm {
  code?: string
  routes?: { legs?: { distance?: number; duration?: number; steps?: { name?: string; ref?: string; distance?: number; geometry?: string }[] }[] }[]
  waypoints?: { distance?: number }[]
  distances?: (number | null)[][]
  durations?: (number | null)[][]
  sources?: { distance?: number }[]
  destinations?: { distance?: number }[]
}
const offRoad = (go: Go, p?: { distance?: number }) => go !== 'car' && !((p?.distance ?? Infinity) <= OFF_ROAD)
/** Legs with climbs of 0, and what is needed to know them */
export function readRoute(r: Osrm | null, go: Go, count: number): { legs: (LegSent | null)[]; probe: Probe | null } {
  const got = r?.code === 'Ok' ? r.routes?.[0]?.legs : null
  if (!Array.isArray(got) || got.length !== count) return { legs: Array<null>(count).fill(null), probe: null }
  const tracks: (Track | null)[] = []
  const legs = got.map((leg, i): LegSent | null => {
    tracks[i] = null
    if (offRoad(go, r?.waypoints?.[i]) || offRoad(go, r?.waypoints?.[i + 1]) || !Number.isFinite(leg?.distance) || !Number.isFinite(leg.duration)) return null
    const line: Pos[] = []
    const ends: number[] = []
    const steps: LegSent['steps'] = []
    for (const s of leg.steps ?? []) {
      join([unpack(String(s.geometry ?? ''))], line)
      if (!(s.distance! > 0)) continue
      ends.push(Math.max(0, line.length - 1))
      steps.push([String(s.name || s.ref || '').slice(0, 60), Math.round(s.distance! * 10) / 10, 0])
    }
    if (!line.length) return null
    // From a place to itself: still a line
    if (line.length === 1) line.push(line[0]!)
    tracks[i] = { line, ends }
    return { m: Math.round(leg.distance!), s: Math.round(leg.duration!), line: pack(thin(line)), steps }
  })
  return { legs, probe: go === 'car' ? null : probeOf(tracks) }
}

export function openStreetMap(o: OpenStreetMapOptions): OpenStreetMap {
  const app = typeof o?.app === 'string' ? o.app.trim() : ''
  if (app.length < 3 || /^(?:mozilla|node|undici|bun|deno|curl|axios|got|python|java|okhttp|wget|mapserver|mappreview|tideglow|myapp|mychat|example)(?![a-z\d])/i.test(app) || /[^\x20-\x7e]/.test(app))
    throw new Error("openStreetMap: `app` has to name your own app and an address, such as 'YourApp/1.0 (https://your.app)'. The public servers block requests that do not say who is asking: https://operations.osmfoundation.org/policies/nominatim/")
  const { gapMs = 1100 } = o
  const nominatim = o.nominatim === false ? null : base(o.nominatim ?? 'https://nominatim.openstreetmap.org', 'nominatim')
  const height = o.height === false ? null : (o.height ?? 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png')
  if (height) base(height, 'height')
  const { routing = 'https://routing.openstreetmap.de' } = o
  const roads: Partial<Record<Go, string>> = {}
  for (const go of ['foot', 'bike', 'car'] as const) {
    const at = typeof routing === 'object' ? routing[go] : routing
    if (at) roads[go] = base(at, 'routing') + (typeof routing === 'object' ? '' : `/${OSRM[go][0]}`)
  }

  async function ask(url: string, who: string, max: number): Promise<unknown> {
    const body = await turn(url, gapMs, () => get(url, { who, agent: app, max }))
    return body && parse(body, who)
  }
  const search: Search = async (params) => {
    const q = new URLSearchParams({ format: 'jsonv2', namedetails: '1', extratags: '1', addressdetails: '1', 'accept-language': 'en', limit: '10', ...params })
    const list = await ask(`${nominatim}/search?${q}`, WHO, 2 << 20)
    return Array.isArray(list) ? (list as Found[]).filter((r) => r && typeof r === 'object') : []
  }
  const kept = <T>(value: T) => ({ value, ms: value ? PLACE_MS : NONE_MS })
  const city = async (name: string, look: Look) => (nominatim ? look(['city', simple(name.toLowerCase())], async () => kept(await lookCity(name, search))) : null)

  // —— ways ——
  const osrm = (kind: 'route' | 'table', go: 'foot' | 'bike' | 'car', points: Pos[], params: string) =>
    ask(`${roads[go]}/${kind}/v1/${OSRM[go][1]}/${points.map((p) => p.join(',')).join(';')}?${params}`, ROUTES, 12 << 20) as Promise<Osrm | null>
  async function ways(go: 'foot' | 'bike' | 'car', points: Pos[]): Promise<ReturnType<typeof readRoute>[]> {
    const count = points.length - 1
    const r = await osrm('route', go, points, 'overview=false&steps=true&geometries=polyline')
    // No way for one leg: they give none for all. Asked one by one, it shows for which
    if (r || count === 1) return [readRoute(r, go, count)]
    const all = []
    for (let i = 0; i < count; i++) all.push(...(await ways(go, points.slice(i, i + 2))))
    return all
  }

  const tiles = new Map<string, Promise<Uint8Array>>()
  function heights(z: number, at: string): Promise<Uint8Array> {
    const [x, y] = at.split('/') as [string, string]
    const url = height!.replace('{z}', String(z)).replace('{x}', x).replace('{y}', y)
    let p = tiles.get(url)
    if (!p) {
      p = get(url, { who: 'The height service', agent: app, accept: 'image/png', max: 1 << 20, ms: HEIGHT_MS }).then((b) => {
        if (!b) throw new Later('There are no heights')
        return readPng(b)
      })
      p.catch(() => tiles.delete(url))
    } else tiles.delete(url)
    tiles.set(url, p)
    if (tiles.size > TILES_KEPT) tiles.delete(tiles.keys().next().value!)
    return p
  }
  /** Fills in the climbs. false: they could not be had */
  async function rise({ legs, probe }: ReturnType<typeof readRoute>): Promise<boolean> {
    if (!probe || !height) return true
    try {
      const got = await within(Promise.all(probe.tiles.map(async (k) => [k, await heights(probe.z, k)] as const)), HEIGHT_MS, () => null)
      if (!got) return false
      climbs(probe, new Map(got)).forEach((ups, i) => legs[i]?.steps.forEach((s, k) => (s[2] = ups?.[k] ?? 0)))
      return true
    } catch {
      return false
    }
  }

  return {
    names: !!nominatim,
    city,
    place: async (wanted, locale, look) =>
      nominatim ? look(['place', locale, ...[wanted.name, wanted.local, wanted.city].map((s) => s.toLowerCase())], async () => kept(await lookPlace(wanted, locale, search, (c) => city(c, look)))) : null,
    async route(go, points, look) {
      if (go === 'transit' || !roads[go]) return points.slice(1).map(() => null)
      return look(['route', go, points], async () => {
        const all = await ways(go, points)
        const whole = (await Promise.all(all.map(rise))).every(Boolean)
        return { value: all.flatMap((r) => r.legs), ms: whole ? ROUTE_MS : HOUR }
      })
    },
    async table(go, points, look) {
      const none = points.slice(1).map(() => null)
      if (go === 'transit' || !roads[go]) return none
      return look(['table', go, points], async () => {
        const r = await osrm('table', go, points, 'sources=0&annotations=duration,distance')
        const value = none.map((_, i) => {
          const [m, s] = [r?.distances?.[0]?.[i + 1], r?.durations?.[0]?.[i + 1]]
          return r?.code === 'Ok' && typeof m === 'number' && typeof s === 'number' && !offRoad(go, r.sources?.[0]) && !offRoad(go, r.destinations?.[i + 1]) ? { m: Math.round(m), s: Math.round(s) } : null
        })
        return { value, ms: ROUTE_MS }
      })
    },
  }
}
