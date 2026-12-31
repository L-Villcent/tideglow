// How far up and down each step of a way goes, from pictures of heights ("terrarium": height = red × 256 + green + blue / 256 − 32768)
import type { Pos } from '../src/protocol'
import { apart } from './line'
import { readAll } from './net'

/** Pixels of a tile */
const PX = 256
/** A height every so many metres, and further apart on very long ways */
const GAP = 50
const SPOTS_MAX = 6000
const TILES_MAX = 12

/** A leg: its points, and at which of them each step ends */
export interface Track {
  line: Pos[]
  ends: number[]
}
/** What is needed to know the climbs: `tiles` ('x/y') at zoom z */
export interface Probe {
  z: number
  tiles: string[]
  paths: ({ spots: Pos[]; ends: number[] } | null)[]
}

function pixel([lon, lat]: Pos, z: number): Pos {
  const n = 2 ** z * PX
  return [(lon / 360 + 0.5) * n - 0.5, (0.5 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI / 2) * n - 0.5]
}
const mod = (a: number, n: number) => ((a % n) + n) % n
const tileOf = (x: number, y: number, z: number) => `${mod(Math.floor(x / PX), 2 ** z)}/${Math.min(2 ** z - 1, Math.max(0, Math.floor(y / PX)))}`
/** The four pixels around a point, with their weights */
function around(p: Pos, z: number): [x: number, y: number, weight: number][] {
  const [X, Y] = pixel(p, z)
  const [x, y] = [Math.floor(X), Math.floor(Y)]
  const [f, g] = [X - x, Y - y]
  return [[x, y, (1 - f) * (1 - g)], [x + 1, y, f * (1 - g)], [x, y + 1, (1 - f) * g], [x + 1, y + 1, f * g]]
}

export function probeOf(tracks: (Track | null)[]): Probe | null {
  const sums = tracks.map((t) => {
    const c = [0]
    for (let i = 1; t && i < t.line.length; i++) c.push(c[i - 1]! + apart(t.line[i - 1]!, t.line[i]!))
    return c
  })
  const gap = Math.max(GAP, sums.reduce((a, c) => a + c.at(-1)!, 0) / SPOTS_MAX)
  const paths = tracks.map((t, k) => {
    if (!t) return null
    const sum = sums[k]!
    const len = sum.at(-1)!
    const n = Math.max(1, Math.round(len / gap))
    const spots: Pos[] = []
    for (let i = 0, j = 0; i <= n; i++) {
      const m = (len * i) / n
      while (j < sum.length - 2 && sum[j + 1]! < m) j++
      const f = Math.min(1, (m - sum[j]!) / (sum[j + 1]! - sum[j]! || 1))
      const [a, b] = [t.line[j]!, t.line[j + 1]!]
      spots.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f])
    }
    return { spots, ends: t.ends.map((e) => (len ? (sum[e]! / len) * n : 0)) }
  })
  // At zoom 12 a tile is about 8 km wide. Too many of them: a coarser one
  for (let z = 12; z >= 8; z--) {
    const tiles = [...new Set(paths.flatMap((p) => (p?.spots ?? []).flatMap((s) => around(s, z).map(([x, y]) => tileOf(x, y, z)))))]
    if (tiles.length <= TILES_MAX) return tiles.length ? { z, tiles, paths } : null
  }
  return null
}

/** Metres up for each step of each leg, from its start to its end; down is negative */
export function climbs({ z, paths }: Probe, tiles: Map<string, Uint8Array>): (number[] | null)[] {
  const one = (x: number, y: number) => {
    const rgb = tiles.get(tileOf(x, y, z))!
    const i = (mod(y, PX) * PX + mod(x, PX)) * 3
    return rgb[i]! * 256 + rgb[i + 1]! + rgb[i + 2]! / 256 - 32768
  }
  return paths.map((p) => {
    if (!p) return null
    let E = p.spots.map((s) => around(s, z).reduce((a, [x, y, w]) => a + one(x, y) * w, 0))
    // Neighbouring pixels are some thirty metres apart and often jump by a few: smoothed twice
    for (let k = 0; k < 2; k++) E = E.map((e, i) => (E[Math.max(0, i - 1)]! + 2 * e + E[Math.min(E.length - 1, i + 1)]!) / 4)
    const level = (t: number) => {
      const i = Math.min(E.length - 2, Math.floor(t))
      return E[i]! + (E[i + 1]! - E[i]!) * (t - i)
    }
    let last = level(0)
    return p.ends.map((t) => {
      const e = level(t)
      const up = Math.round((e - last) * 10) / 10
      last = e
      return up
    })
  })
}

const MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
/** The pixels of a PNG with 256 × 256 pixels, 8 bit RGB, not interlaced: the only kind that heights come in */
export async function readPng(b: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  const bad = () => new Error('Not a picture of heights')
  if (b.length < 33 || MAGIC.some((v, i) => b[i] !== v)) throw bad()
  const view = new DataView(b.buffer, b.byteOffset, b.length)
  const data: Uint8Array<ArrayBuffer>[] = []
  let good = false
  for (let i = 8; i + 12 <= b.length; ) {
    const n = view.getUint32(i)
    const kind = String.fromCharCode(...b.subarray(i + 4, i + 8))
    const at = i + 8
    if (at + n > b.length) throw bad()
    if (kind === 'IHDR') good = n === 13 && view.getUint32(at) === PX && view.getUint32(at + 4) === PX && b[at + 8] === 8 && b[at + 9] === 2 && !b[at + 12]
    else if (kind === 'IDAT') data.push(b.subarray(at, at + n))
    else if (kind === 'IEND') break
    i += 12 + n
  }
  if (!good) throw bad()
  const row = PX * 3
  const raw = await readAll(new Blob(data).stream().pipeThrough(new DecompressionStream('deflate')), (row + 1) * PX)
  if (raw?.length !== (row + 1) * PX) throw bad()
  const rgb = new Uint8Array(row * PX)
  for (let y = 0; y < PX; y++) {
    const filter = raw[y * (row + 1)]!
    if (filter > 4) throw bad()
    for (let x = 0, o = y * row; x < row; x++, o++) {
      const left = x > 2 ? rgb[o - 3]! : 0
      const up = y ? rgb[o - row]! : 0
      let guess = 0
      if (filter === 1) guess = left
      else if (filter === 2) guess = up
      else if (filter === 3) guess = (left + up) >> 1
      else if (filter === 4) {
        const corner = x > 2 && y ? rgb[o - row - 3]! : 0
        const [a, c, d] = [Math.abs(up - corner), Math.abs(left - corner), Math.abs(left + up - 2 * corner)]
        guess = a <= c && a <= d ? left : c <= d ? up : corner
      }
      rgb[o] = raw[y * (row + 1) + 1 + x]! + guess
    }
  }
  return rgb
}
