// What a formula card is about: the JSON which the components Derive, Formula and FormulaChart of @tideglow/ui leave at data-tg-sum.
// It comes from the model, so nothing in it is trusted: wrong shapes are ignored, what is missing is filled in, a mistake costs only
// the part it is in. No DOM in here.
import { compile, digits, lets, places, ticks } from './calc'
import { unslash } from './marks'

export interface Step {
  tex: string
  why: string
}
export interface Quantity {
  id: string
  sym: string
  name: string
  /** Its name on the button that solves for it */
  short: string
  unit: string
  value?: number
  min: number
  max: number
  step: number
  /** Decimal places */
  d: number
  /** What is written into the formula in its place: a calculation, or text with calculations in curly brackets */
  sub?: string
}
/** Something marked in the graph. of: which quantity, or which piece of the formula; it lights up when that is pointed at */
export interface Mark {
  of: string
  /** A band, the same above and below zero */
  band?: string
  span?: [string, string]
  point?: [string, string]
  label?: string
}
interface Common {
  title: string
  note: string
  wip: boolean
}
export interface DeriveSpec extends Common {
  kind: 'derive'
  steps: Step[]
}
interface Sums extends Common {
  tex: string
  vars: Quantity[]
  lets: Record<string, string | number>
}
export interface FormulaSpec extends Sums {
  kind: 'formula'
  calc?: string
  out: Quantity | null
  /** What to solve for at first */
  solve?: string
  detail?: string
}
export interface ChartSpec extends Sums {
  kind: 'chart'
  y: string
  x: Quantity
  yUnit: string
  range?: [number, number]
  marks: Mark[]
  /** Pieces of the formula that light up as one */
  whole: { id: string; sym: string }[]
}
export type Spec = DeriveSpec | FormulaSpec | ChartSpec

type Raw = Record<string, unknown>
const obj = (v: unknown): Raw | null => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Raw) : null)
const str = (v: unknown, n: number): string => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '').trim().slice(0, n)
const num = (v: unknown): number | undefined => {
  const x = typeof v === 'string' && v.trim() ? Number(v.replace(/[,，_\s]/g, '')) : v
  return typeof x === 'number' && Number.isFinite(x) ? x : undefined
}
const sum = (v: unknown): string | undefined => (typeof v === 'number' ? String(v) : str(v, 400) || undefined)
/** A single backslash turned into a control character ('\frac' → form feed and rac). Formulas have none of those */
const escaped = (s: string): string => s.replace(/[\f\t\v\x08\r]/g, (c) => `\\${{ '\f': 'f', '\t': 't', '\v': 'v', '\b': 'b', '\r': 'r' }[c]!}`)
/** Without $…$ or \[…\] around it */
export const bareTex = (v: unknown, n = 1200): string =>
  unslash(
    str(typeof v === 'string' ? escaped(v) : v, n)
      .replace(/^(\$\$?)([^]*)\1$/, '$2')
      .replace(/^\\\[([^]*)\\\]$|^\\\(([^]*)\\\)$/, (_, a?: string, b?: string) => a ?? b ?? '')
      .trim(),
  )

const nice = (x: number): number => {
  const p = 10 ** Math.floor(Math.log10(x))
  return [1, 2, 5, 10].map((k) => k * p).find((s) => s >= x * 0.999)!
}

/** A name for calculations, taken from the LaTeX */
const idOf = (s: string): string => s.replace(/\\(?:text|mathrm)\{([^{}]*)\}/g, '$1').replace(/[^\w]/g, '').slice(0, 24)

function quantity(v: unknown, key?: string): Quantity | null {
  const o = obj(v) ?? (num(v) !== undefined ? { value: v } : null)
  if (!o) return null
  const sym = bareTex(o.sym ?? o.symbol ?? o.tex ?? o.latex ?? o.id ?? o.key ?? key, 60)
  const id = str(o.id ?? o.key ?? key, 24).replace(/[^\w]/g, '') || idOf(sym)
  if (!id || !/^[A-Za-z_]/.test(id)) return null
  const name = str(o.name ?? o.label ?? o.title ?? o.desc ?? o.text, 60)
  const value = num(o.value ?? o.default ?? o.initial)
  const abs = Math.abs(value ?? 1) || 1
  let min = num(o.min) ?? (Array.isArray(o.range) ? num(o.range[0]) : undefined) ?? (value !== undefined && value < 0 ? -nice(abs * 2) : 0)
  let max = num(o.max) ?? (Array.isArray(o.range) ? num(o.range[1]) : undefined) ?? Math.max(nice(abs * 2), min + abs)
  if (min > max) [min, max] = [max, min]
  if (value !== undefined) (min = Math.min(min, value)), (max = Math.max(max, value))
  if (max - min < 1e-12) max = min + 1
  let step = num(o.step) ?? nice((max - min) / 100)
  if (!(step > 0)) step = nice((max - min) / 100)
  const d = num(o.digits ?? o.d ?? o.decimals)
  return { id, sym: sym || id, name: name || '', short: str(o.short, 24) || name.split(/[，,（(]/)[0]! || sym || id, unit: str(o.unit, 24), value, min, max, step, d: Math.min(6, Math.max(0, Math.round(d ?? Math.max(places(step), value === undefined ? 0 : Math.min(places(value), 4))))), sub: sum(o.sub ?? o.show ?? o.inFormula) }
}
const quantities = (v: unknown): Quantity[] => {
  const list = Array.isArray(v) ? v.map((x) => quantity(x)) : Object.entries(obj(v) ?? {}).map(([k, x]) => quantity(x, k))
  const seen = new Set<string>()
  return list.filter((x): x is Quantity => !!x && !seen.has(x.id) && !!seen.add(x.id)).slice(0, 7)
}
const pair = (v: unknown): [string, string] | undefined => {
  if (!Array.isArray(v) || v.length < 2) return undefined
  const [a, b] = [sum(v[0]), sum(v[1])]
  return a && b ? [a, b] : undefined
}
const defs = (v: unknown): Record<string, string | number> => {
  const out: Record<string, string | number> = {}
  for (const [k, x] of Object.entries(obj(v) ?? {})) if (/^[A-Za-z_]\w{0,23}$/.test(k) && k !== '__proto__' && (typeof x === 'string' || typeof x === 'number')) out[k] = x
  return out
}

/** result: what to call a result that has no name */
export function parseSpec(raw: string | undefined, result = 'Result'): Spec | null {
  let o: Raw | null
  try {
    o = obj(JSON.parse(raw ?? ''))
  } catch {
    return null
  }
  if (!o) return null
  const c = { title: str(o.title, 90), note: str(o.note, 160), wip: !!o.wip }
  if (o.kind === 'derive') {
    const steps = (Array.isArray(o.steps) ? o.steps : []).slice(0, 16).flatMap((s): Step[] => {
      const x = Array.isArray(s) ? { tex: s[0] as unknown, why: s[1] as unknown } : typeof s === 'string' ? { tex: s, why: '' } : obj(s)
      const t = bareTex(x && ((x as Raw).tex ?? (x as Raw).latex ?? (x as Raw).formula ?? (x as Raw).math ?? (x as Raw).eq))
      return t ? [{ tex: t, why: unslash(str((x as Raw).why ?? (x as Raw).text ?? (x as Raw).note ?? (x as Raw).reason ?? (x as Raw).desc ?? (x as Raw).title, 300)) }] : []
    })
    return steps.length ? { ...c, kind: 'derive', steps } : null
  }
  const tex = bareTex(o.tex)
  const vars = quantities(o.vars)
  if (o.kind === 'formula') {
    if (!tex) return null
    let out = quantity(o.out)
    if (out && vars.some((x) => x.id === out!.id)) out = null
    const calc = sum(o.calc)
    if (!out && calc && !c.wip) {
      // Not said what the result is: it is on the left
      const l = /^\s*(\\?[A-Za-z]+(?:_(?:\w|\{[^{}]*\}))?)\s*=/.exec(tex)?.[1]
      if (l && !vars.some((x) => x.sym === l)) out = quantity({ sym: l, id: idOf(l), name: result })
    }
    return { ...c, kind: 'formula', tex, vars, lets: defs(o.lets), calc, out, solve: str(o.solve, 24) || undefined, detail: str(o.detail, 200) || undefined }
  }
  if (o.kind === 'chart') {
    const y = sum(o.y)
    const x = quantity(o.x, 'x') ?? quantity({ id: 'x', min: 0, max: 10 })
    if (!y || !x) return null
    const raw = o.x as Raw | undefined
    // Nothing said about the range: 0 to 10
    if (num(raw?.min) === undefined && num(raw?.max) === undefined && !Array.isArray(raw?.range)) (x.min = 0), (x.max = 10)
    const whole: { id: string; sym: string }[] = []
    const marks = (Array.isArray(o.marks) ? o.marks : []).slice(0, 12).flatMap((m): Mark[] => {
      const r = obj(m)
      const of = str(r?.of ?? r?.id ?? r?.for, 200)
      if (!r || !of) return []
      let id = vars.find((v) => v.id === of || v.sym === of)?.id
      if (!id) {
        const sym = bareTex(of, 200)
        id = whole.find((w) => w.sym === sym)?.id
        if (!id) whole.push({ id: (id = `part${whole.length}`), sym })
      }
      const k = { band: sum(r.band ?? r.envelope), span: pair(r.span), point: pair(r.point), label: str(r.label ?? r.text, 100) || undefined }
      return k.band || k.span || k.point ? [{ of: id, ...k }] : []
    })
    const r = Array.isArray(o.range) ? [num(o.range[0]), num(o.range[1])] : []
    return { ...c, kind: 'chart', tex, vars: vars.slice(0, 6), lets: defs(o.lets), y, x, yUnit: str(o.yUnit, 24), marks, whole, ...(r[0] !== undefined && r[1] !== undefined && r[1] > r[0] ? { range: [r[0], r[1]] as [number, number] } : {}) }
  }
  return null
}

// —— how high and low the graph goes ——

/** It stays the same while sliders move, so that one sees the curve grow. Taken from the curve as it is now and with each slider at both ends;
 * if those are far off (powers, tangent), at most three times what it is now */
export function rangeOf(s: ChartSpec): [number, number] {
  if (s.range) return s.range
  const ids = [...s.vars.map((v) => v.id), s.x.id]
  const l = lets(s.lets, ids)
  const f = compile(s.y, l.names)
  if (!f) return [-1, 1]
  const base = Object.fromEntries(s.vars.map((v) => [v.id, v.value ?? v.min]))
  const scan = (env: Record<string, number>): [number, number] => {
    const ys: number[] = []
    for (let i = 0; i <= 120; i++) {
      const e = { ...env, [s.x.id]: s.x.min + ((s.x.max - s.x.min) * i) / 120 }
      l.fill(e)
      const y = f(e)
      if (Number.isFinite(y)) ys.push(y)
    }
    ys.sort((a, b) => a - b)
    if (!ys.length) return [0, 0]
    // A few points shooting off do not count
    const q = (p: number) => ys[Math.round((ys.length - 1) * p)]!
    const mid = q(0.95) - q(0.05) || Math.abs(q(0.5)) || 1
    return [Math.max(ys[0]!, q(0.05) - mid * 2), Math.min(ys.at(-1)!, q(0.95) + mid * 2)]
  }
  let [lo, hi] = scan(base)
  const size = Math.max(hi - lo, Math.abs(hi), Math.abs(lo)) || 1
  const [a, b] = [lo - size * 2, hi + size * 2]
  for (const v of s.vars)
    for (const at of [v.min, v.max]) {
      const [x, y] = scan({ ...base, [v.id]: at })
      lo = Math.min(lo, Math.max(a, x))
      hi = Math.max(hi, Math.min(b, y))
    }
  if (lo > 0 && lo < hi * 0.5) lo = 0
  if (hi < 0 && hi > lo * 0.5) hi = 0
  if (hi - lo < 1e-9) (lo -= 1), (hi += 1)
  const room = (hi - lo) * 0.04
  return [lo === 0 ? 0 : lo - room, hi === 0 ? 0 : hi + room]
}
/** Which numbers stand at the vertical axis */
export const yTicks = (lo: number, hi: number): number[] => ticks(lo, hi, 5)
export const tickText = (v: number, all: readonly number[]): number => Math.max(...all.map((x) => Math.min(6, places(x))), Math.abs(v) < 1e6 ? 0 : digits(v))
