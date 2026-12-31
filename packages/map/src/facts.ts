// What AMap knows in addition: opening hours, traffic, public transport. Only for places in China, so times are Beijing time.
import type { Hop, Jam, Leg } from './geo'
import type { Found } from './wire'
import type { Say } from './words'

/** Minutes after midnight in Beijing */
export const chinaNow = (at = Date.now()): number => Math.floor(at / 60_000 + 480) % 1440

export interface Open {
  on: boolean
  /** The sentence below the name */
  say: string
  /** On the corner of the photo; empty while it is open */
  mark: string
}
type Hours = Pick<Found, 'open' | 'hours'> | null | undefined
const hm = (t: number): string => (t % 1440 === 0 && t ? '24:00' : `${Math.floor((t % 1440) / 60)}:${String(t % 60).padStart(2, '0')}`)
export const hoursText = (f: Hours, w: Say): string | undefined => (f?.open ? (f.open[1] - f.open[0] >= 1439 ? w.t('always') : `${hm(f.open[0])} – ${hm(f.open[1])}`) : f?.hours?.replace(/\s*-\s*/g, ' – '))

/** Is it open? null: cannot be told from the text, which may be like '11:00-14:00 17:00-21:30' */
export function openAt(f: Hours, t: number, w: Say): Open | null {
  const all: Open = { on: true, say: w.t('always'), mark: '' }
  const L: [number, number][] = f?.open ? [f.open] : []
  if (!L.length) {
    if (!f?.hours) return null
    const s = f.hours.replace(/：/g, ':').replace(/\s*[-–—~～至]+\s*/g, '-')
    if (/24\s*小时|全天/.test(s)) return all
    for (const m of s.matchAll(/(\d{1,2}):(\d{2})-(?:次日)?\s*(\d{1,2}):(\d{2})/g)) {
      const a = Number(m[1]) * 60 + Number(m[2])
      let b = Number(m[3]) * 60 + Number(m[4])
      if (a >= 1440 || b > 2880) return null
      if (b <= a) b += 1440
      L.push([a, b])
    }
    if (!L.length) return /休息|歇业|停业|暂停营业/.test(s) ? { on: false, say: w.t('closedToday'), mark: w.t('closedToday') } : null
  }
  if (L.some(([a, b]) => b - a >= 1439)) return all
  const now = L.find(([a, b]) => (t >= a && t < b) || t + 1440 < b)
  if (now) return { on: true, say: w.t('closesAt', { t: hm(now[1]) }), mark: '' }
  const next = L.map(([a]) => a).filter((a) => a > t).sort((x, y) => x - y)[0]
  return { on: false, say: next !== undefined ? w.t('opensAt', { t: hm(next) }) : w.t('closedAt', { t: hm(Math.max(...L.map((x) => x[1]))) }), mark: w.t('closed') }
}

type Traffic = 'ok' | 'slow' | 'jam'
/** Traffic in pieces (very short ones go with the one before), and how much there is of each kind */
export function jams(L: readonly Jam[]): { parts: { k: Traffic | 'line'; w: number }[]; sums: { k: Traffic; m: number }[] } {
  const sum = L.reduce((a, x) => a + x[1], 0) || 1
  const parts: { k: Traffic | 'line'; w: number }[] = []
  for (const [k0, m] of L) {
    const k = k0 || 'line'
    const p = parts.at(-1)
    if (p && (p.k === k || m / sum < 0.012)) p.w += m / sum
    else parts.push({ k, w: m / sum })
  }
  return { parts, sums: (['ok', 'slow', 'jam'] as const).map((k) => ({ k, m: L.reduce((a, x) => a + (x[0] === k ? x[1] : 0), 0) })).filter((x) => x.m >= 50) }
}
/** Traffic on the map. The same as --good, --warn, --bad in map.css, which a canvas does not know */
export const jamInk = (dark: boolean): Record<Traffic, string> => (dark ? { ok: '#95af75', slow: '#d1a95e', jam: '#f66d62' } : { ok: '#6c844c', slow: '#c2923f', jam: '#c3302c' })
export const stuck = (l: Leg | null | undefined): number => l?.jam?.reduce((a, x) => a + (x[0] === 'jam' ? x[1] : 0), 0) ?? 0
/** Less than this is not worth a word */
export const STUCK_MIN = 200

/** '地铁 1 号线' → '1 号线' */
const short = (n: string): string => n.replace(/（.*?）|\(.*?\)/g, '').replace(/^.*?地铁\s*(?=\S)/, '').replace(/^(\D*?)\s*(\d+)\s*(号线|路)/, (_, a: string, d: string, b: string) => `${a}${a && !a.endsWith(' ') ? ' ' : ''}${d} ${b}`).trim()
/** Metro, bus or train: the longest ride decides */
export const rideName = (L: readonly Hop[], w: Say): string => w.t(L.filter((x) => x.k === 'ride').sort((a, b) => b.s - a.s)[0]?.way ?? 'metro')
export const lineName = (h: Hop): string => short(h.name)
/** The lines one after the other; with many of them only how often to change */
export function rideLine(L: readonly Hop[], w: Say): string {
  const R = L.filter((x) => x.k === 'ride').map(lineName)
  return R.length > 2 ? w.t('changes', { line: R[0]!, n: R.length - 1 }) : R.filter(Boolean).join(w.t('change'))
}
/** The sentence below a way to go; empty if nothing is known about it */
export const costOf = (l: Leg, w: Say): string => (l.parts ? w.list(rideLine(l.parts, w), l.fare && w.price(l.fare)) : l.taxi ? w.t('taxi', { c: w.price(Math.round(l.taxi)) }) : '')
