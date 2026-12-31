// AMap (高德) for mainland China: places, ways, public transport. Only https://restapi.amap.com is asked, only from the server: the key is in the address.
// Their terms do not allow to keep results, so nothing here is. What stays in memory is only about positions: how far theirs are off, and which city code is where.
// Fields without a value come as [], which counts as nothing.
import type { Go, HopSent, JamSent, LegSent, PlaceFound, Pos } from '../src/protocol'
import { join, metres, pack, thin } from './line'
import { fold, hoursOf } from './names'
import { get, Gone, Later, parse, sleep } from './net'
import type { Wanted } from './places'

export type AMapKind = 'search' | 'other'
export interface AMapOptions {
  /** Key of the type "Web 服务", from https://console.amap.com. Keep it on the server, and give it no signature (数字签名) */
  key: string
  /** From the start of one request to the next. Default: 350, for the 3 a second of a personal key */
  gapMs?: number
  /** Asked before each request. false: AMap is not used now, the page goes on with OpenStreetMap. For your own limits */
  allow?: () => boolean
  /** After each request, also those that failed: AMap counts them, too. 'search' (places) has a quota of its own, much smaller */
  onUse?: (kind: AMapKind) => void
}
export interface AMap {
  /** Can it be asked now? */
  ready(...kinds: AMapKind[]): boolean
  /** @internal */
  place(ask: Wanted): Promise<PlaceFound | null>
  /** @internal */
  route(go: Go, points: Pos[]): Promise<(LegSent | null)[]>
  /** @internal */
  table(go: Go, points: Pos[]): Promise<({ m: number; s: number } | null)[]>
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Raw = any
type Request_ = (kind: AMapKind, path: string, params: Record<string, string>) => Promise<Raw>

// —— requests ——
const AT = 'https://restapi.amap.com'
const WAIT_MAX = 40_000
/** After the quota is used up or the key is refused, nobody asks for so long */
const CLOSED_MS = 3600_000
// https://lbs.amap.com/api/webservice/guide/tools/info
/** Quota or balance used up */
const OVER = new Set(['10003', '10044', '10045', '40000', '40003'])
/** The key does not work: wrong, for another platform, address not on the list, signature, switched off */
const BAD = new Set(['10001', '10002', '10005', '10006', '10007', '10008', '10009', '10010', '10012', '10013', '10026', '10041', '40002'])
const BUSY = new Set(['10004', '10014', '10015', '10016', '10017', '10019', '10020', '10021', '10029'])
/** A question they cannot answer, no way there, not in China: there is none */
const NONE = new Set(['20000', '20001', '20002', '20011', '20012', '20800', '20801', '20802', '20803'])

function requests({ key, gapMs = 350, allow, onUse }: AMapOptions) {
  const closed = { search: 0, other: 0 }
  const ready = (...kinds: AMapKind[]) => kinds.every((k) => closed[k] <= Date.now()) && (allow?.() ?? true)
  let next = 0
  async function once(kind: AMapKind, path: string, params: Record<string, string>): Promise<{ code: string; data?: Raw }> {
    // Several may be on the way at the same time; only the starts are apart
    const now = Date.now()
    const at = Math.max(now, Math.min(next, now + WAIT_MAX + gapMs))
    if (at - now > WAIT_MAX) throw new Later('Too many are waiting for AMap', 10_000)
    next = at + gapMs
    if (at > now) await sleep(at - now)
    if (!ready(kind)) throw new Gone()
    let body
    try {
      body = await get(`${AT}${path}?${new URLSearchParams({ ...params, key })}`, { who: 'AMap', max: 8 << 20 })
    } finally {
      onUse?.(kind)
    }
    if (!body) throw new Later('AMap did not answer')
    const data = parse(body, 'AMap') as Raw
    if (String(data?.status) === '1') return { code: '', data }
    // Only their code goes on, never their text
    return { code: /^\d{5}$/.test(data?.infocode) ? String(data.infocode) : '?' }
  }
  const ask: Request_ = async (kind, path, params) => {
    for (let i = 1; ; i++) {
      const { code, data } = await once(kind, path, params)
      if (data) return data
      if (NONE.has(code)) return null
      if (OVER.has(code)) {
        closed[kind] = Date.now() + CLOSED_MS
        throw new Gone(`AMap: the quota is used up (${code})`)
      }
      if (BAD.has(code)) {
        closed.search = closed.other = Date.now() + CLOSED_MS
        throw new Gone(`AMap refuses the key (${code})`)
      }
      if (!BUSY.has(code)) throw new Later(`AMap answered ${code}`)
      if (i > 2) throw new Later(`AMap is busy (${code})`, 5000)
      await sleep(gapMs * 3 * i)
    }
  }
  return { ask, ready }
}

// —— positions ——
// AMap's are some hundred metres off. They only have a service for one direction (GPS → AMap), so it is asked at the corners of a grid how far,
// and in between it is interpolated: taken away from theirs, added to ours. Cells fit together, so long lines do not jump.
// The shift has waves of about a third of a degree: with cells of 0.05 degrees it is about two metres wrong, with 0.2 up to eighteen.
const FINE = 0.05
const ROUGH = 0.2
/** More corners than this: the rough grid */
const FINE_MAX = 120
/** Points in one request. If there is room, neighbours go along: one request is often enough for a city */
const BATCH = 40
const CORNERS_KEPT = 4000
/** More than this (degrees) is a wrong answer */
const SANE = 0.03
const CONVERT = '/v3/assistant/coordinate/convert'
type Corner = [column: number, row: number]
const six = (v: number) => Math.round(v * 1e6) / 1e6
const cornersOf = ([x, y]: Pos, size: number): Corner[] => {
  const [i, j] = [Math.floor(x / size), Math.floor(y / size)]
  return [[i, j], [i + 1, j], [i, j + 1], [i + 1, j + 1]]
}

export function shifter(ask: Request_) {
  const known = new Map<string, Pos>()
  const going = new Map<string, Promise<void>>()
  const wrong = () => new Later('AMap sent positions that cannot be')

  async function learn(size: number, corners: Corner[]): Promise<void> {
    const keyOf = ([i, j]: Corner) => `${size}/${i}/${j}`
    const waits = new Set(corners.map((c) => going.get(keyOf(c))).filter((p) => p !== undefined))
    const missing = new Map<string, Corner>()
    const add = (c: Corner) => {
      if (!known.has(keyOf(c)) && !going.has(keyOf(c))) missing.set(keyOf(c), c)
    }
    corners.forEach(add)
    const first = missing.values().next().value
    for (let r = 1; first && r <= 3; r++)
      for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) if (missing.size < BATCH && Math.max(Math.abs(a), Math.abs(b)) === r) add([first[0] + a, first[1] + b])
    const todo = [...missing]
    for (let i = 0; i < todo.length; i += BATCH) {
      const part = todo.slice(i, i + BATCH)
      const p = (async () => {
        const at = part.map(([, [a, b]]): Pos => [six(a * size), six(b * size)])
        const d = await ask('other', CONVERT, { locations: at.map((q) => q.join(',')).join('|'), coordsys: 'gps' })
        const got = String(d?.locations ?? '').split(';').map((s) => s.split(',').map(Number))
        if (got.length !== part.length) throw wrong()
        const off = got.map((q, k): Pos => [q[0]! - at[k]![0], q[1]! - at[k]![1]])
        if (!off.every((v) => v.every((n) => Math.abs(n) < SANE))) throw wrong()
        part.forEach(([k], n) => known.set(k, off[n]!))
      })().finally(() => part.forEach(([k]) => going.delete(k)))
      p.catch(() => {})
      part.forEach(([k]) => going.set(k, p))
      waits.add(p)
    }
    await Promise.all(waits)
  }
  async function move(P: Pos[], at: Pos[], sign: 1 | -1): Promise<Pos[]> {
    const need = (size: number) => new Map(at.flatMap((p) => cornersOf(p, size)).map((c) => [c.join('/'), c]))
    let size = FINE
    let corners = need(size)
    if (corners.size > FINE_MAX) corners = need((size = ROUGH))
    await learn(size, [...corners.values()])
    const out = at.map((p, n): Pos => {
      const [u, v] = [p[0] / size - Math.floor(p[0] / size), p[1] / size - Math.floor(p[1] / size)]
      let [x, y, sum] = [0, 0, 0]
      cornersOf(p, size).forEach((c, k) => {
        const d = known.get(`${size}/${c.join('/')}`)
        if (!d) throw wrong()
        // At sea and abroad nothing is off: not to be mixed with corners on land
        if (!d[0] && !d[1]) return
        const w = (k & 1 ? u : 1 - u) * (k & 2 ? v : 1 - v)
        x += d[0] * w
        y += d[1] * w
        sum += w
      })
      const [dx, dy] = sum > 1e-9 ? [x / sum, y / sum] : [0, 0]
      return [six(P[n]![0] + sign * dx), six(P[n]![1] + sign * dy)]
    })
    while (known.size > CORNERS_KEPT) known.delete(known.keys().next().value!)
    return out
  }
  return {
    /** Ours → AMap's */
    to: (P: Pos[]) => move(P, P, 1),
    /** AMap's → ours. The shift is known for our positions, so first there roughly, and from there how far it really is */
    from: async (P: Pos[]) => (P.length ? move(P, await move(P, P, -1), -1) : []),
  }
}

// —— reading ——
const word = (v: unknown, max = 60) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : typeof v === 'number' ? String(v) : '')
function number(v: unknown): number | null {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN
  return Number.isFinite(n) ? n : null
}
function posOf(v: unknown): Pos | null {
  const p = word(v).split(',').map(Number)
  return p.length === 2 && p.every(Number.isFinite) && Math.abs(p[0]!) <= 180 && Math.abs(p[1]!) <= 85 ? (p as unknown as Pos) : null
}
const list = (v: Raw): Raw[] => (Array.isArray(v) ? v : v && typeof v === 'object' ? [v] : [])
const obj = (v: Raw): Raw => (v && typeof v === 'object' && !Array.isArray(v) ? v : {})
/** Between points there is ';' or ',', and sometimes it is wrapped once more */
function pointsOf(v: Raw): Pos[] {
  const s = typeof v === 'string' ? v : typeof v?.polyline === 'string' ? v.polyline : ''
  return [...s.matchAll(/(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/g)].map((m) => [Number(m[1]), Number(m[2])])
}

// —— places ——
const PHOTOS = 6
/** Two of the same name and kind further apart than this (metres): no telling which one is meant */
const APART = 2000
const BRANCH = /[（(][^（()）]*店[^（()）]*[)）]\s*$/
const MAIN = /[（(][^（()）]*(?:总店|本店|旗舰店|老店)[^（()）]*[)）]\s*$/
/** What makes it another place: its car park, its ticket office, the hotel next to it */
const ELSE = /停车|[车站口门店路街巷弄村里桥楼厦]$|公交|地铁|售票|检票|游客|服务|卫生间|厕所|酒店|宾馆|民宿|客栈|公寓|小区|超市|银行|充电|加油|码头|社区|学校|幼儿园|医院|诊所|药房|公司|管理|派出所|餐|饭|茶|咖啡|\d/
const flatten = (s: string) => fold(s.replace(/[()（）]/g, ' '))
/** 3: the same name; 2: the same without the branch in brackets; 1: one is in the other, and the rest does not matter; 0: no */
function likeness(wants: string[], p: Raw): number {
  const alias = [p.business?.alias, p.alias].flatMap((a) => word(a, 200).split(/[;|,，、]/))
  // Province and city in front do not count. The district does: 西湖 is one, and a lake
  const local = ['pname', 'cityname'].flatMap((k) => {
    const s = fold(word(p[k]))
    return [s, s.replace(/(?:省|市|区|县)$/, '')]
  }).filter((s) => s.length > 1).sort((a, b) => b.length - a.length)
  const strip = (s: string) => local.reduce((t, w) => (t.startsWith(w) && t.length > w.length ? t.slice(w.length) : t), s)
  const name = word(p.name, 80)
  const whole = [name, ...alias].map(flatten).filter(Boolean)
  const short = fold(name)
  let best = 0
  for (const want of wants.map(flatten).filter(Boolean)) {
    const same = (a: string) => a === want || strip(a) === strip(want)
    if (whole.some(same)) return 3
    if (same(short)) best = Math.max(best, BRANCH.test(name) && !MAIN.test(name) ? 2 : 3)
    const [a, b] = [strip(short), strip(want)]
    const [s, l] = a.length < b.length ? [a, b] : [b, a]
    const more = l.replace(s, '')
    // Wanted is longer than found: most likely something inside of it
    if (s.length > 1 && l.includes(s) && (l === a ? !ELSE.test(more) : /^(?:风景名胜区|风景区|景区|旅游区)$/.test(more))) best = Math.max(best, 1)
  }
  return best
}
/** They come in good order: the first of those that are most alike */
export function choosePoi(wants: string[], pois: Raw): { p: Raw; pos: Pos } | null {
  const all = list(pois).flatMap((p) => {
    const pos = posOf(p?.location)
    const like = pos ? likeness(wants, p) : 0
    return pos && like ? [{ p, pos, like }] : []
  })
  const most = Math.max(0, ...all.map((x) => x.like))
  const same = all.filter((x) => x.like === most)
  const [best] = same
  if (!best) return null
  const kind = (x: { p: Raw }) => word(x.p.typecode).slice(0, 4)
  return most > 1 && same.some((x) => kind(x) === kind(best) && metres(x.pos, best.pos) > APART) ? null : best
}
/** Browsers load them from there: https, and only from AMap's own hosts */
function photoUrl(v: unknown): string | null {
  const s = word(v, 1000).replace(/^http:/i, 'https:')
  if (!URL.canParse(s)) return null
  const u = new URL(s)
  return u.protocol === 'https:' && !u.port && !u.username && !u.password && /(?:^|\.)(?:autonavi|amap)\.com$/.test(u.hostname) ? u.href : null
}

// —— ways ——
const PATH = { foot: 'walking', bike: 'bicycling', car: 'driving' } as const
const CODES_KEPT = 2000
/** They measure walks up to this distance only (metres) */
const WALK_MAX = 5000
const VIA_MAX = 40
const spent = (x: Raw) => number(obj(x?.cost).duration) ?? number(x?.duration)
const stepsSpent = (S: Raw[]) => (S.length && S.every((s) => spent(s) !== null) ? S.reduce((a: number, s) => a + spent(s)!, 0) : null)
const far = (x: Raw) => number(x?.step_distance) ?? number(x?.distance) ?? 0
const sum = (L: number[]) => L.reduce((a, v) => a + v, 0)

const JAM: [RegExp, JamSent[0]][] = [[/拥堵/, 'jam'], [/缓行/, 'slow'], [/畅/, 'ok']]
function jamOf(steps: Raw[]): JamSent[] {
  const out: JamSent[] = []
  for (const t of steps.flatMap((s) => list(s?.tmcs))) {
    const m = number(t?.tmc_distance) ?? number(t?.distance) ?? 0
    if (m <= 0) continue
    const say = word(t.tmc_status ?? t.status)
    const k = JAM.find(([re]) => re.test(say))?.[1] ?? ''
    const last = out.at(-1)
    if (last?.[0] === k) last[1] += m
    else out.push([k, m])
  }
  return out
}
/** 地铁1号线(湘湖--萧山国际机场) → 地铁 1 号线 */
const lineName = (v: unknown) => word(v, 80).replace(/\s*[（(][^（()）]*[)）]/g, '').replace(/(?<=\p{Script=Han})(?=[A-Za-z\d])|(?<=[A-Za-z\d])(?=\p{Script=Han})/gu, ' ').trim()
const stopName = (v: Raw) => word(obj(v).name, 40).replace(/\s*[（(](?:地铁|公交)?站[)）]$/, '')
function viaOf(stops: Raw[]): { via?: string[] } {
  const via = stops.map(stopName).filter(Boolean).slice(0, VIA_MAX)
  return via.length ? { via } : {}
}
type HopRaw = (Omit<Extract<HopSent, { k: 'walk' }>, 'line'> | Omit<Extract<HopSent, { k: 'ride' }>, 'line'>) & { P: Pos[] }
/** A journey by public transport, hop by hop. Positions are still AMap's */
export function hopsOf(segments: Raw): HopRaw[] {
  const out: HopRaw[] = []
  for (const g of list(segments)) {
    const w = obj(g?.walking)
    const walk = list(w.steps)
    const m = number(w.distance) ?? sum(walk.map(far))
    if (m > 0) out.push({ k: 'walk', m, s: spent(w) ?? stepsSpent(walk) ?? Math.round(m / 1.2), P: join(walk.map((s) => pointsOf(s?.polyline))) })
    // Several lines go this way: they recommend the first
    const bus = list(obj(g?.bus).buslines)[0]
    if (bus) {
      const name = lineName(bus.name)
      const exit = word(obj(g.exit).name, 20)
      out.push({
        k: 'ride', name, way: /地铁|轻轨|磁悬浮|磁浮|有轨|轨道/.test(word(bus.type) + name) ? 'metro' : 'bus', from: stopName(bus.departure_stop), to: stopName(bus.arrival_stop),
        m: number(bus.distance) ?? 0, s: spent(bus) ?? 0, P: pointsOf(bus.polyline), ...viaOf(list(bus.via_stops)), ...(exit && { exit }),
      })
    }
    const rail = obj(g?.railway)
    if (word(rail.name) || word(rail.trip)) {
      const via = list(rail.via_stops ?? rail.via_stop)
      const P = [rail.departure_stop, ...via, rail.arrival_stop].map((x) => posOf(obj(x).location)).filter((p) => p !== null)
      out.push({ k: 'ride', name: lineName(rail.trip) || lineName(rail.name), way: 'rail', from: stopName(rail.departure_stop), to: stopName(rail.arrival_stop), m: number(rail.distance) ?? 0, s: number(rail.time) ?? spent(rail) ?? 0, P, ...viaOf(via) })
    }
  }
  return out
}

export function amap(o: AMapOptions): AMap {
  if (typeof o?.key !== 'string' || !/^[\da-z]{16,64}$/i.test(o.key.trim())) throw new Error('amap: `key` is missing, or is no key')
  const { ask, ready } = requests({ ...o, key: o.key.trim() })
  const shift = shifter(ask)
  const at = (p: Pos) => p.map((v) => v.toFixed(6)).join(',')

  /** Position → city code, for public transport. Places that were searched bring their own; others are asked for, once for each 0.05 degrees */
  const codes = new Map<string, string>()
  const spot = (p: Pos) => p.map((v) => v.toFixed(5)).join()
  const cell = (p: Pos) => p.map((v) => Math.floor(v * 20)).join('/')
  function note(k: string, code: string): void {
    codes.delete(k)
    if (code) codes.set(k, code)
    if (codes.size > CODES_KEPT) codes.delete(codes.keys().next().value!)
  }
  async function codeOf(p: Pos, theirs: Pos): Promise<string> {
    const had = codes.get(spot(p)) ?? codes.get(cell(p))
    if (had) return had
    const d = await ask('other', '/v3/geocode/regeo', { location: at(theirs) })
    const code = word(obj(obj(d?.regeocode).addressComponent).citycode)
    note(cell(p), code)
    return code
  }

  /** Our positions, fewer points, encoded */
  async function lines(all: Pos[][]): Promise<string[]> {
    const few = all.map((P) => thin(P)).map((P): Pos[] => (P.length === 1 ? [P[0]!, P[0]!] : P))
    const ours = await shift.from(few.flat())
    let i = 0
    return few.map((P) => pack(ours.slice(i, (i += P.length))))
  }
  async function ride(a: Pos, b: Pos, A: Pos, B: Pos): Promise<LegSent | null> {
    const [city1, city2] = [await codeOf(a, A), await codeOf(b, B)]
    if (!city1 || !city2) return null
    const d = await ask('other', '/v5/direction/transit/integrated', { origin: at(A), destination: at(B), city1, city2, AlternativeRoute: '3', show_fields: 'cost,polyline' })
    // Not one with a taxi in between: there is no line for it
    const t = list(obj(d?.route).transits).find((x) => list(x?.segments).length && !list(x.segments).some((g) => (number(obj(g?.taxi).distance) ?? number(obj(g?.taxi).price) ?? 0) > 0))
    const hops = hopsOf(t?.segments)
    if (!hops.some((p) => p.k === 'ride')) return null
    const [line, ...each] = await lines([join(hops.map((p) => p.P)), ...hops.map((p) => p.P)])
    // The fare is in the total according to one table, and only in the segments according to another
    const fares = list(t.segments).map((g) => number(obj(g?.cost).transit_fee) ?? number(obj(obj(g?.bus).cost).transit_fee)).filter((v) => v !== null)
    const fare = number(obj(t.cost).transit_fee) ?? number(t.cost) ?? sum(fares)
    return {
      m: Math.round(number(t.distance) ?? sum(hops.map((p) => p.m))), s: Math.round(spent(t) ?? sum(hops.map((p) => p.s))), line: line!,
      steps: hops.map((p) => [p.k === 'ride' ? p.name : '', p.m, 0]), ...(fare > 0 && { fare }), parts: hops.map(({ P: _, ...p }, i): HopSent => ({ ...p, line: each[i]! })),
    }
  }
  async function road(go: keyof typeof PATH, A: Pos, B: Pos): Promise<LegSent | null> {
    const car = go === 'car'
    const d = await ask('other', `/v5/direction/${PATH[go]}`, { origin: at(A), destination: at(B), show_fields: car ? 'cost,tmcs,polyline' : 'cost,polyline' })
    const path = list(obj(d?.route).paths)[0]
    const steps = list(path?.steps)
    const P = join(steps.map((s) => pointsOf(s?.polyline)))
    const s = spent(path) ?? stepsSpent(steps)
    if (!P.length || s === null) return null
    const [line] = await lines([P])
    const leg: LegSent = {
      m: Math.round(number(path.distance) ?? sum(steps.map(far))), s: Math.round(s), line: line!,
      steps: steps.filter((x) => far(x) > 0).map((x) => [word(x.road_name) || word(x.road), far(x), 0]),
    }
    if (!car) return leg
    const cost = obj(path.cost)
    const [jam, toll, lights] = [jamOf(steps), number(cost.tolls), number(cost.traffic_lights)]
    const taxi = number(d.route.taxi_cost) ?? number(cost.taxi) ?? number(cost.taxi_fee)
    return { ...leg, ...(jam.length && { jam }), ...(toll && { toll }), ...(lights !== null && { lights }), ...(taxi && { taxi }) }
  }

  return {
    ready,
    async place({ name, local, city }) {
      const wants = [name, local].filter(Boolean)
      // Searches are few, so only one: with the Chinese name
      const keywords = wants.find((w) => /\p{Script=Han}/u.test(w)) ?? wants[0]!
      const d = await ask('search', '/v5/place/text', { keywords, ...(city && { region: city, city_limit: 'true' }), page_size: '5', show_fields: 'business,photos' })
      const hit = choosePoi(wants, d?.pois)
      if (!hit) return null
      const { p } = hit
      const [pos] = await shift.from([hit.pos])
      note(spot(pos!), word(p.citycode))
      const b = obj(p.business)
      const [over, down] = [word(p.cityname) || word(p.pname), word(p.adname)]
      const area = over === down ? over : over + down
      const address = word(p.address, 120)
      const hours = word(b.opentime_today, 120)
      const open = hoursOf(hours)
      const [rating, cost] = [number(b.rating), number(b.cost)]
      const photos = list(p.photos).flatMap((x) => {
        const url = photoUrl(x?.url)
        const title = word(x?.title)
        return url ? [{ url, ...(title && { title }) }] : []
      }).slice(0, PHOTOS)
      return { pos: pos!, ...(area && { area }), ...(address && { address }), ...(open ? { open } : hours && { hours }), ...(rating && { rating }), ...(cost && { cost }), ...(photos.length && { photos }) }
    },
    async route(go, points) {
      const Q = await shift.to(points)
      if (go !== 'transit') return Promise.all(points.slice(1).map((_, i) => road(go, Q[i]!, Q[i + 1]!)))
      // One after the other: the next leg knows the city from the one before
      const legs = []
      for (let i = 1; i < points.length; i++) legs.push(await ride(points[i - 1]!, points[i]!, Q[i - 1]!, Q[i]!))
      return legs
    },
    async table(go, points) {
      const to: ({ m: number; s: number } | null)[] = points.slice(1).map(() => null)
      // They measure from many to one, so it is asked the other way round. None for bikes and public transport
      const type = go === 'car' ? '1' : go === 'foot' ? '3' : ''
      const wanted = to.map((_, i) => i).filter((i) => type && (go === 'car' || metres(points[0]!, points[i + 1]!) <= WALK_MAX))
      if (!wanted.length) return to
      const [one, ...many] = await shift.to([points[0]!, ...wanted.map((i) => points[i + 1]!)])
      const d = await ask('other', '/v3/distance', { origins: many.map(at).join('|'), destination: at(one!), type })
      for (const r of list(d?.results)) {
        const i = wanted[(number(r?.origin_id) ?? 0) - 1]
        const [m, s] = [number(r?.distance), number(r?.duration)]
        if (i !== undefined && m !== null && s !== null && !word(r.info) && !word(r.code)) to[i] = { m: Math.round(m), s: Math.round(s) }
      }
      return to
    },
  }
}
