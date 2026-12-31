// Name → where it is, with Nominatim. With a city, its bounds are looked up first, and the place is only looked for in there.
// All comparing is done with the names in all languages, so it does not matter in which one the city was written, or the answer is.
import type { PlaceFound, Pos } from '../src/protocol'
import { metres } from './line'
import { areaOf, bareCity, headOf, hoursOf, inCity, isAdmin, isRail, matches, namesOf, withoutStation, type Found } from './names'

const WORDS_MAX = 80
/** Two of the same name further apart than this (metres) are not the same place */
const APART = 2000
const round = (v: number, n: number) => Math.round(v * n) / n

const words = (v: unknown) => (typeof v === 'string' ? v.normalize('NFKC').replace(/[\p{C}<>[\]{}|]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, WORDS_MAX).trim() : '')
export interface Wanted {
  name: string
  local: string
  city: string
}
export function cleanPlace(p: unknown): Wanted | null {
  const { name, local, city } = (p ?? {}) as Record<string, unknown>
  const ask = { name: words(name), local: words(local), city: words(city) }
  return ask.name || ask.local ? ask : null
}

type Box = [west: number, south: number, east: number, north: number]
/** `cn`: in mainland China. For the server only */
export type Place = PlaceFound & { cn: boolean }
export interface City {
  box: Box
  /** Country */
  cc: string
  cn: boolean
  /** Its Chinese name, for AMap */
  zh?: string
  /** All its names, if the state around it is called the same (Kyoto, New York): what is not in the city may be there */
  wide?: string[]
}

function posOf(r: Found): Pos | null {
  if (r.lon == null || r.lat == null) return null
  const p: Pos = [Number(r.lon), Number(r.lat)]
  return Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 85 ? p : null
}
/** A little wider, so that the edge of the city is in it. Nominatim gives south, north, west, east */
function boxOf(r: Found): Box | null {
  const [s, n, w, e] = (r.boundingbox ?? []).map(Number) as Partial<[number, number, number, number]>
  if (s === undefined || n === undefined || w === undefined || e === undefined || ![s, n, w, e].every(Number.isFinite)) return null
  const x = Math.max(0.03, (e - w) * 0.1)
  const y = Math.max(0.03, (n - s) * 0.1)
  return [Math.max(-180, w - x), Math.max(-85, s - y), Math.min(180, e + x), Math.min(85, n + y)].map((v) => round(v, 1e4)) as Box
}
const inside = (p: Pos, b: Box) => p[0] >= b[0] && p[0] <= b[2] && p[1] >= b[1] && p[1] <= b[3]

/** AMap has data for mainland China only. Hong Kong, Macao and Taiwan are sometimes under cn: the code of the region tells */
export function isMainland(address: Found['address']): boolean {
  const a = address ?? {}
  return a.country_code === 'cn' && !Object.entries(a).some(([k, v]) => k.startsWith('ISO3166-2') && /^(?:CN-)?(?:HK|MO|TW)\b/.test(String(v)))
}
const isState = (r: Found) => /^(?:state|province)$/.test(r.addresstype ?? '')
export function chooseCity(city: string, list: Found[]): City | null {
  // It was called a city: one that is almost as well known as the state of the same name goes first
  const weight = (r: Found) => (Number(r.importance) || 0) - (isState(r) ? 0.2 : 0)
  const [best] = list.filter((r) => isAdmin(r) && posOf(r) && boxOf(r) && matches([city, headOf(city)], r) === 2).sort((a, b) => weight(b) - weight(a))
  if (!best) return null
  const { address: a = {}, namedetails: n } = best
  const names = namesOf(best)
  const zh = [n?.['name:zh-Hans'], n?.['name:zh'], n?.name].map((s) => s?.split(/[;/]/)[0]!.trim()).find((s) => s && /\p{Script=Han}/u.test(s))
  const cn = isMainland(a)
  return { box: boxOf(best)!, cc: a.country_code ?? '', cn, ...(cn && zh && { zh }), ...(!isState(best) && inCity(`,${a.province ?? a.state ?? ''}`, names) && { wide: names }) }
}

const isStop = (r: Found) => /^(?:bus_stop|platform|stop|stop_position|tram_stop|bus_station)$/.test(r.type ?? '')
export interface Within {
  /** Only in these bounds */
  area?: City | null
  /** Only with one of these names in the address */
  names?: string[]
  /** Only in this country */
  cc?: string
  /** Only stations */
  rail?: boolean
  locale?: string
}
/** One of those found. None if it is not certain: the names do not fit, or several that are about as well known are far from each other */
export function choosePlace(wants: string[], list: Found[], { area, names, cc = area?.cc, rail, locale }: Within = {}): Place | null {
  const fit = list.flatMap((r) => {
    const pos = posOf(r)
    const tier = pos && (!rail || isRail(r)) ? matches(wants, r) : 0
    if (!pos || !tier || (area && !inside(pos, area.box)) || (cc && r.address?.country_code && r.address.country_code !== cc)) return []
    if (names && !inCity(r.display_name ?? '', names)) return []
    return [{ r, pos, rank: tier * 2 + (isStop(r) ? 0 : 1), fame: Number(r.importance) || 0 }]
  }).sort((a, b) => b.rank - a.rank || b.fame - a.fame)
  const [best] = fit
  if (!best) return null
  // Branches of a chain, a Central Park in every town: without a city it has to be much better known than the others
  const close = area || names ? 0.05 : 0.1
  if (fit.some((c) => c.rank === best.rank && c.fame > best.fame - close && metres(c.pos, best.pos) > APART)) return null
  const where = areaOf(best.r.address, best.r.display_name, locale)
  const open = hoursOf(best.r.extratags?.opening_hours)
  return { pos: [round(best.pos[0], 1e6), round(best.pos[1], 1e6)], ...(where && { area: where }), ...(open && { open }), cn: isMainland(best.r.address) }
}

/** search: one request to Nominatim. cityOf: lookCity, remembered */
export type Search = (params: Record<string, string>) => Promise<Found[]>
export async function lookCity(city: string, search: Search): Promise<City | null> {
  const settle = async (q: string) => chooseCity(city, await search({ q, featureType: 'settlement' }))
  const head = headOf(city)
  // 京都 only finds Tokyo (東京都): over there it is 京都市. And what is neither city nor state may still be an island or a park
  return (await settle(city)) ?? (bareCity(head) ? await settle(`${head}市`) : null) ?? chooseCity(city, await search({ q: city }))
}
export async function lookPlace({ name, local, city }: Wanted, locale: string, search: Search, cityOf: (city: string) => Promise<City | null>): Promise<Place | null> {
  const wants = [name, local].filter(Boolean)
  const area = city ? await cityOf(city) : null
  // The name as it is written there goes first. 银阁寺 and 銀閣寺 are not the same to Nominatim, so both are tried
  const asks = [...new Map([local, name].filter(Boolean).map((q) => [q.toLowerCase(), q])).values()]
  const station = asks.map(withoutStation).find(Boolean)
  const speak = { 'accept-language': locale }
  async function look(where: Within, params: Record<string, string>, more = ''): Promise<Place | null> {
    if (station) {
      // Without the city: 'Kyoto, Kyoto' finds nothing
      const got = choosePlace(wants, await search({ q: station, layer: 'poi', ...speak, ...params }), { ...where, locale, rail: true })
      if (got) return got
    }
    for (const q of asks) {
      const got = choosePlace(wants, await search({ q: q + more, ...speak, ...params }), { ...where, locale })
      if (got) return got
    }
    return null
  }
  if (!city) return look({}, {})
  const got = area && (await look({ area }, { viewbox: area.box.join(','), bounded: '1' }))
  if (got || (area && !area.wide)) return got
  // Not in the bounds of the city, but the state has the same name; or no such city: it goes into the question, and has to be in the address
  return look(area ? { names: [headOf(city), ...area.wide!], cc: area.cc } : { names: [headOf(city)] }, {}, `, ${city}`)
}
