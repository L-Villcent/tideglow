// Points and lines: distances, thinning, encoded polylines
import type { Pos } from '../src/protocol'

const EARTH = 6_371_000
export function metres(a: Pos, b: Pos): number {
  const r = Math.PI / 180
  const h = Math.sin(((b[1] - a[1]) * r) / 2) ** 2 + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin(((b[0] - a[0]) * r) / 2) ** 2
  return 2 * EARTH * Math.asin(Math.min(1, Math.sqrt(h)))
}

const DEGREE = 111_320
const flat = (p: Pos, q: Pos): [number, number] => [(q[0] - p[0]) * DEGREE * Math.cos((p[1] * Math.PI) / 180), (q[1] - p[1]) * DEGREE]
/** In metres, for points close to each other */
export const apart = (p: Pos, q: Pos) => Math.hypot(...flat(p, q))
/** Drops points which are less than `off` metres from the line without them (Douglas–Peucker) */
export function thin(P: Pos[], off = 4): Pos[] {
  if (P.length < 3) return P
  const keep = new Uint8Array(P.length)
  keep[0] = keep[P.length - 1] = 1
  const todo: [number, number][] = [[0, P.length - 1]]
  for (let next; (next = todo.pop()); ) {
    const [a, b] = next
    const [ex, ey] = flat(P[a]!, P[b]!)
    const len = ex * ex + ey * ey
    let most = off
    let mid = 0
    for (let i = a + 1; i < b; i++) {
      const [x, y] = flat(P[a]!, P[i]!)
      const t = len ? Math.min(1, Math.max(0, (x * ex + y * ey) / len)) : 0
      const d = Math.hypot(x - ex * t, y - ey * t)
      if (d > most) {
        most = d
        mid = i
      }
    }
    if (mid) {
      keep[mid] = 1
      todo.push([a, mid], [mid, b])
    }
  }
  return P.filter((_, i) => keep[i])
}
/** One after the other, without the same point twice in a row. Into `out` */
export function join(parts: Pos[][], out: Pos[] = []): Pos[] {
  for (const P of parts) for (const p of P) if (p[0] !== out.at(-1)?.[0] || p[1] !== out.at(-1)?.[1]) out.push(p)
  return out
}

/** Encoded polyline, precision 5, latitude first */
export function unpack(s: string): Pos[] {
  const out: Pos[] = []
  let [i, x, y] = [0, 0, 0]
  const one = () => {
    let [r, k, c] = [0, 0, 0]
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
export function pack(P: Pos[]): string {
  let out = ''
  let last = [0, 0]
  for (const [x, y] of P) {
    const now = [Math.round(y * 1e5), Math.round(x * 1e5)]
    for (const i of [0, 1]) {
      let v = now[i]! - last[i]!
      v = v < 0 ? ~(v << 1) : v << 1
      for (; v >= 32; v >>= 5) out += String.fromCharCode((32 | (v & 31)) + 63)
      out += String.fromCharCode(v + 63)
    }
    last = now
  }
  return out
}
