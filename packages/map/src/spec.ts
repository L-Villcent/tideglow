// What a card is about: the JSON in data-tg-map, written by the components Trip, Nearby, Directions and Place of @tideglow/ui.
// Only names, how long to stay and a sentence. It comes from the model: whatever does not have the right form counts as missing.
import type { Go } from './protocol'
import type { Say } from './words'

export type Kind = 'eat' | 'cafe' | 'see'
export interface Spot {
  name: string
  /** As it is written there: looked for first */
  local?: string
  city?: string
  text?: string
  /** Minutes */
  stay?: number
  tag?: string
  hours?: string
  /** A web page with a photo */
  page?: string
  kind: Kind
  /** Still being written */
  wip?: 1
}
export interface DaySpec {
  name: string
  /** Start, in minutes after midnight */
  start: number
  list: Spot[]
}
interface Common {
  title: string
  wip: boolean
}
export type Spec = Common & ({ kind: 'trip'; mode: Go; days: DaySpec[] } | { kind: 'near'; mode: Go; home: Spot; list: Spot[] } | { kind: 'way'; a: Spot; b: Spot; modes: Go[] } | { kind: 'one'; x: Spot })

const GO = new Set<unknown>(['foot', 'bike', 'car', 'transit'])
const KIND = new Set<unknown>(['eat', 'cafe', 'see'])
const str = (v: unknown, n: number): string | undefined => (typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : undefined)
const num = (v: unknown, a: number, b: number): number | undefined => (typeof v === 'number' && v >= a && v <= b ? v : undefined)
const go = (v: unknown): Go => (GO.has(v) ? (v as Go) : 'foot')
const list = <T>(v: unknown, f: (x: unknown) => T | null, n: number): T[] => (Array.isArray(v) ? v.slice(0, n).flatMap((x) => f(x) ?? []) : [])

function spot(v: unknown): Spot | null {
  const o = v as Record<string, unknown> | null
  const name = str(o?.name, 80)
  if (!o || !name) return null
  return { name, local: str(o.local, 80), city: str(o.city, 40), text: str(o.text, 160), stay: num(o.stay, 0, 1440), tag: str(o.tag, 48), hours: str(o.hours, 40), page: str(o.page, 500), kind: KIND.has(o.kind) ? (o.kind as Kind) : 'see', ...(o.wip ? { wip: 1 as const } : {}) }
}

export function parseSpec(raw: string | undefined, say: Say): Spec | null {
  let o: Record<string, unknown> | null
  try {
    o = JSON.parse(raw ?? '') as Record<string, unknown> | null
  } catch {
    return null
  }
  if (!o || typeof o !== 'object') return null
  const c = { title: str(o.title, 60) ?? '', wip: !!o.wip }
  switch (o.kind) {
    case 'trip': {
      const days = list(o.days, (d) => {
        const x = d as Record<string, unknown> | null
        const l = list(x?.list, spot, 14)
        return l.length ? { name: str(x?.name, 14) ?? '', start: num(x?.start, 0, 1439) ?? 540, list: l } : null
      }, 10)
      return days.length ? { ...c, kind: 'trip', mode: go(o.mode), days: days.map((d, i) => ({ ...d, name: d.name || say.t('day', { n: i + 1 }) })) } : null
    }
    case 'near': {
      const home = spot(o.home)
      const l = list(o.list, spot, 20)
      return home && l.length ? { ...c, kind: 'near', mode: go(o.mode), home, list: l } : null
    }
    case 'way': {
      const a = spot(o.a)
      const b = spot(o.b)
      const modes = [...new Set(list(o.modes, (m) => (GO.has(m) ? (m as Go) : null), 4))]
      return a && b ? { ...c, kind: 'way', a, b, modes: modes.length ? modes : ['transit', 'car', 'bike', 'foot'] } : null
    }
    case 'one': {
      const x = spot(o.x)
      return x ? { ...c, kind: 'one', x } : null
    }
    default:
      return null
  }
}

/** The same place is only looked up once */
export const spotKey = (s: Spot): string => JSON.stringify([s.name, s.local ?? '', s.city ?? ''])
/** What a card remembers (which day, which source) goes with what it is about, not with where it stands */
export const specKey = (s: Spec): string => JSON.stringify(s.kind === 'trip' ? [s.title, s.days[0]!.list[0]!.name] : s.kind === 'near' ? [s.home.name] : s.kind === 'way' ? [s.a.name, s.b.name] : [s.x.name])
/** Who looks these up only depends on the city, if there is one: other places in the same city need not be asked about */
export function whoKey(L: readonly Spot[]): string {
  const C = L.flatMap((s) => (s.city ? [s.city] : []))
  if (!C.length) return JSON.stringify(L.slice(0, 2).map((s) => [s.name, s.local]))
  return new Set(C).size > 1 ? `=${JSON.stringify(C.sort())}` : `=${C[0]}`
}
/** Something else took this place (another tab), not the same with a few changes. While it is written a name may only be half there */
export function another(a: Spec, b: Spec): boolean {
  if (a.kind !== b.kind) return true
  if (a.wip || b.wip) return false
  if (a.kind !== 'trip' || b.kind !== 'trip') return specKey(a) !== specKey(b)
  const had = new Set(a.days.flatMap((d) => d.list.map((x) => x.name)))
  return !b.days.some((d) => d.list.some((x) => had.has(x.name)))
}
