// Links to open on a phone: AMap for mainland China, Google Maps elsewhere. There is nothing in them but names and positions.
import type { Pos } from './geo'
import type { Go } from './protocol'

export interface Stop {
  name: string
  pos: Pos
}
export interface Send {
  to: 'amap' | 'google'
  /** way: from the first to the second; spots: some places */
  kind: 'way' | 'spots'
  P: Stop[]
  go?: Go
  /** The words below the code */
  say: string
}
/** At most: AMap marks 10; Google takes a start, an end and 9 in between */
const MOST = { amap: 10, google: 11 } as const

const A = 6378245
const EE = 0.00669342162296594323
const { sin, cos, sqrt, abs, PI } = Math
/** WGS 84 to the coordinates AMap uses (the well-known formula, good to a few metres) */
export function gcj([lng, lat]: Pos): Pos {
  const x = lng - 105
  const y = lat - 35
  const r = (lat / 180) * PI
  const wave = ((20 * sin(6 * x * PI) + 20 * sin(2 * x * PI)) * 2) / 3
  const a = -100 + 2 * x + 3 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * sqrt(abs(x)) + wave + ((20 * sin(y * PI) + 40 * sin((y / 3) * PI)) * 2) / 3 + ((160 * sin((y / 12) * PI) + 320 * sin((y * PI) / 30)) * 2) / 3
  const b = 300 + x + 2 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * sqrt(abs(x)) + wave + ((20 * sin(x * PI) + 40 * sin((x / 3) * PI)) * 2) / 3 + ((150 * sin((x / 12) * PI) + 300 * sin((x / 30) * PI)) * 2) / 3
  const m = 1 - EE * sin(r) ** 2
  const s = sqrt(m)
  return [lng + (b * 180) / ((A / s) * cos(r) * PI), lat + (a * 180) / (((A * (1 - EE)) / (m * s)) * PI)]
}

/** A rough outline of where AMap works well, only to choose a link and a service: a little off at the edges does not matter */
const EDGE: Pos[] = [
  [73.5, 39.4], [80, 42.2], [80.3, 45], [82.5, 47.2], [85.6, 47.2], [87.4, 49.1], [90.9, 46.8], [91.2, 45.1], [95.3, 44.2], [97.2, 42.8], [105, 41.7], [111.8, 43.6], [113.6, 44.8], [119.8, 46.8], [116, 47.9], [119.9, 50.2], [120.8, 53.3], [125.9, 53],
  [130.8, 48.9], [134.8, 48.4], [131.1, 44.8], [130.6, 42.5], [128.2, 41.9], [124.4, 39.9], [121.3, 38.5], [123, 37.2], [119.6, 35], [122.1, 31.8], [123, 30], [120.3, 26.2], [118.6, 24.4], [117.2, 23.3], [114.6, 22.56], [114.05, 22.51], [113.64, 22.23], [113.53, 22.225], [113.5, 22.1], [111.5, 21.3], [111.2, 18.2], [108.4, 18.1],
  [108.1, 21.5], [106.6, 22.2], [105.3, 23.3], [102.4, 22.5], [101.2, 21.2], [99.4, 22.1], [97.6, 24], [98.6, 27.6], [92, 26.9], [88.9, 27.4], [86, 27.9], [81, 30.1], [78.8, 31.3], [78.9, 34.2], [75.9, 36.1],
]
export function mainland([x, y]: Pos): boolean {
  let on = false
  for (let i = 0, j = EDGE.length - 1; i < EDGE.length; j = i++) {
    const [ax, ay] = EDGE[i]!
    const [bx, by] = EDGE[j]!
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) on = !on
  }
  return on
}

const f = (v: number): string => v.toFixed(5)
const am = (p: Stop): string => gcj(p.pos).map(f).join(',')
const at = (p: Stop): string => `${f(p.pos[1])},${f(p.pos[0])}`
const AM: Record<Go, string> = { foot: 'walk', bike: 'ride', car: 'car', transit: 'bus' }
const GG: Record<Go, string> = { foot: 'walking', bike: 'bicycling', car: 'driving', transit: 'transit' }

/** As many of them as fit into a link */
export const fit = (to: Send['to'], P: Stop[]): Stop[] => P.slice(0, MOST[to])
export function link({ to, kind, P: all, go = 'foot' }: Send): string {
  const P = fit(to, all)
  const enc = encodeURIComponent
  const [a] = P
  const b = P.at(-1)!
  if (!a) return ''
  if (to === 'amap') {
    if (kind === 'way') return `https://uri.amap.com/navigation?from=${am(a)},${enc(a.name)}&to=${am(b)},${enc(b.name)}&mode=${AM[go]}&callnative=1`
    return `https://uri.amap.com/marker?markers=${P.map((p) => `${am(p)},${enc(p.name)}`).join('%7C')}&callnative=1`
  }
  if (P.length === 1) return `https://www.google.com/maps/search/?api=1&query=${enc(at(a))}`
  const mid = P.slice(1, -1)
  return `https://www.google.com/maps/dir/?api=1&origin=${enc(at(a))}&destination=${enc(at(b))}${mid.length ? `&waypoints=${enc(mid.map(at).join('|'))}` : ''}&travelmode=${GG[go]}`
}
