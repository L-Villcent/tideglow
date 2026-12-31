// Where to break a formula that does not fit into one line. No DOM in here.

export interface Piece {
  op: string
  b: string
}
const OP = /^(?:=|\+|-|\\approx|\\le|\\leq|\\ge|\\geq|\\equiv|\\Rightarrow|\\to)$/
const REL = /^(?:=|\\approx|\\le|\\leq|\\ge|\\geq|\\equiv|\\Rightarrow|\\to)$/
/** The gap between two formulas side by side */
const GAP = '\\qquad'
const UP = /^(?:\{|\(|\[|\\left|\\begin|\\[bB]igg?l|\\lbrace|\\langle|\\lfloor|\\lceil)$/
const DOWN = /^(?:\}|\)|\]|\\right|\\end|\\[bB]igg?r|\\rbrace|\\rangle|\\rfloor|\\rceil)$/

/** Cut at the outermost equals, plus and minus signs; null: has its own lines, or a number */
export function pieces(s: string): Piece[] | null {
  const out: Piece[] = [{ op: '', b: '' }]
  let d = 0
  let last = ''
  for (let i = 0; i < s.length; ) {
    const m = /^\\(?:[a-zA-Z]+|[^])|^[^]/.exec(s.slice(i, i + 40))![0]
    i += m.length
    if (d === 0 && /^(?:\\\\|&|\\tag|\\color|\\displaystyle|\\textstyle|\\over)$/.test(m)) return null
    // \left( is one opening bracket, not two
    const fence = /^\\(?:left|right|[bB]igg?[lr])$/.test(last)
    if (!fence && UP.test(m)) d++
    if (d === 0 && !fence && m === GAP) out.push({ op: GAP, b: '' })
    else if (d === 0 && !fence && OP.test(m) && last && !OP.test(last) && !/^[_^]$/.test(last)) out.push({ op: m, b: '' })
    else out[out.length - 1]!.b += m
    if (!fence && DOWN.test(m)) d = Math.max(0, d - 1)
    // A sign in an index is no operation: after x^- a plus can still be a place to break
    if (m.trim()) last = /^[_^]$/.test(last) && m !== '{' ? 'x' : m
  }
  return out
}

/** Lines that fit into w: broken at equals signs, and at plus and minus only if a piece is still too long. If the last line would be very short, the
 * others get narrower. width: how wide a piece is. Returns the lines and how far they are indented from the second one on; null: does not work */
export function breakLines(p: readonly Piece[], w: number, width: (tex: string) => number, em: number): { rows: string[]; pad: number } | null {
  // Formulas side by side: one line for each, if they fit
  if (p.some((x) => x.op === GAP)) {
    const each = p.reduce<string[]>((l, x) => (x.op === GAP ? l.push(x.b) : (l[l.length - 1] += x.op + x.b), l), ['']).filter((t) => t.trim())
    if (each.length > 1 && each.every((t) => width(t) <= w)) return { rows: each, pad: 0 }
  }
  const first = p.findIndex((x) => REL.test(x.op))
  const rel = p.some((x, i) => i > 0 && REL.test(x.op))
  // The pieces of a line add up to its width, no need to measure every combination
  const of = (x: Piece) => (x.op || x.b ? width(`{}${x.op}${x.b}`) : 0)
  for (const only of rel ? [true, false] : [false]) {
    const parts: (Piece & { w: number })[] = []
    for (const x of p) {
      const prev = parts[parts.length - 1]
      if (prev && only && !REL.test(x.op)) (prev.b += x.op + x.b), (prev.w += of(x))
      else parts.push({ ...x, w: of(x) })
    }
    const lead = first > 0 ? p.slice(0, first).reduce((n, x) => n + of(x), 0) : 0
    const pad = lead > 0 && lead < w * 0.3 ? lead : 1.8 * em
    const lay = (lim: number) => {
      const rows = [{ t: parts[0]!.b, w: parts[0]!.w }]
      const start = first > 0 ? 2 : 1
      if (first > 0 && parts[1]) (rows[0]!.t += parts[1].op + parts[1].b), (rows[0]!.w += parts[1].w)
      for (const x of parts.slice(start)) {
        const at = rows[rows.length - 1]!
        if (at.w + x.w + (rows.length > 1 ? pad : 0) <= lim && !(only && rows.length > 1)) (at.t += x.op + x.b), (at.w += x.w)
        else rows.push({ t: `{}${x.op}${x.b}`, w: x.w })
      }
      return rows
    }
    let rows = lay(w)
    for (const k of [0.9, 0.8, 0.7, 0.6]) {
      if (rows.length < 2 || rows[rows.length - 1]!.w > w * 0.3) break
      const t = lay(w * k)
      if (t.length > rows.length) break
      rows = t
    }
    if (rows.length > 1 && rows.every((r, i) => r.w + (i ? pad : 0) <= w)) return { rows: rows.map((r) => r.t), pad }
  }
  return null
}

/** Left side, sign and right side at the first outermost equals sign (or similar); null: there is none */
export function breakAt(s: string): [string, string, string] | null {
  const p = pieces(s)
  const i = p?.findIndex((x) => REL.test(x.op)) ?? -1
  if (p && i >= 0) return [text(p.slice(0, i)), p[i]!.op, p[i]!.b + text(p.slice(i + 1))]
  const m = /^\s*(=|\\(?:approx|leq?|geq?|equiv|Rightarrow|to|Leftrightarrow|iff|implies)(?![a-zA-Z]))\s*([^]+)$/.exec(s)
  return m && p ? ['', m[1]!, m[2]!] : null
}
const text = (p: readonly Piece[]): string => p.map((x) => x.op + x.b).join('')
