// Calculations: the numbers in a formula card come from here, not from code the model wrote. Only numbers, the four operations, powers, brackets
// and the functions listed below. Anything else gives null, and whatever needs it is not drawn. No DOM in here.

const LONG = 400
const DEEP = 60
const FN: Record<string, [least: number, most: number, f: (...x: number[]) => number]> = {
  sqrt: [1, 1, Math.sqrt],
  cbrt: [1, 1, Math.cbrt],
  abs: [1, 1, Math.abs],
  exp: [1, 1, Math.exp],
  ln: [1, 1, Math.log],
  log: [1, 2, (x, b) => (b === undefined ? Math.log10(x) : Math.log(x) / Math.log(b))],
  lg: [1, 1, Math.log10],
  log10: [1, 1, Math.log10],
  log2: [1, 1, Math.log2],
  sin: [1, 1, Math.sin],
  cos: [1, 1, Math.cos],
  tan: [1, 1, Math.tan],
  asin: [1, 1, Math.asin],
  acos: [1, 1, Math.acos],
  atan: [1, 1, Math.atan],
  arcsin: [1, 1, Math.asin],
  arccos: [1, 1, Math.acos],
  arctan: [1, 1, Math.atan],
  atan2: [2, 2, Math.atan2],
  sinh: [1, 1, Math.sinh],
  cosh: [1, 1, Math.cosh],
  tanh: [1, 1, Math.tanh],
  min: [1, 8, Math.min],
  max: [1, 8, Math.max],
  pow: [2, 2, Math.pow],
  round: [1, 1, Math.round],
  floor: [1, 1, Math.floor],
  ceil: [1, 1, Math.ceil],
  sign: [1, 1, Math.sign],
}
const CONST: Record<string, number> = { pi: Math.PI, PI: Math.PI, π: Math.PI, e: Math.E, E: Math.E }
const SAME: Record<string, string> = { '×': '*', '·': '*', '⋅': '*', '∗': '*', '÷': '/', '−': '-', '–': '-', '（': '(', '）': ')', '，': ',', '［': '(', '］': ')', '[': '(', ']': ')' }
const TOKEN = /\s*(?:((?:\d+(?:_\d+)*(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)|([\p{L}_][\p{L}\p{N}_]*)|(\*\*|[-+*/^(),]))/uy

type Env = Readonly<Record<string, number>>
export type Fn = (env: Env) => number

/** Makes a function of it. names: what may be used, any other name gives null */
export function compile(src: string | number | undefined, names: Iterable<string>): Fn | null {
  if (typeof src === 'number') return Number.isFinite(src) ? () => src : null
  if (typeof src !== 'string' || !src.trim() || src.length > LONG) return null
  const s = src
    .replace(/\bMath\s*\.\s*/g, '')
    .replace(/[²³]/g, (c) => (c === '²' ? '^2' : '^3'))
    .replace(/[×·⋅∗÷−–（），［］[\]]/g, (c) => SAME[c]!)
  const known = new Set(names)
  const toks: { k: 'n' | 'id' | 'op'; v: string }[] = []
  TOKEN.lastIndex = 0
  while (TOKEN.lastIndex < s.trimEnd().length) {
    const m = TOKEN.exec(s)
    if (!m) return null
    toks.push(m[1] !== undefined ? { k: 'n', v: m[1].replace(/_/g, '') } : m[2] !== undefined ? { k: 'id', v: m[2] } : { k: 'op', v: m[3] === '**' ? '^' : m[3]! })
  }
  let i = 0
  let deep = 0
  const is = (v: string) => toks[i]?.k === 'op' && toks[i]!.v === v
  const eat = (v: string) => is(v) && !!++i
  class Bad extends Error {}
  const need = (v: string) => {
    if (!eat(v)) throw new Bad()
  }
  const sum = (): Fn => {
    if (++deep > DEEP) throw new Bad()
    let a = product()
    for (;;) {
      const l = a
      if (eat('+')) {
        const r = product()
        a = (e) => l(e) + r(e)
      } else if (eat('-')) {
        const r = product()
        a = (e) => l(e) - r(e)
      } else break
    }
    deep--
    return a
  }
  const product = (): Fn => {
    let a = unary()
    for (;;) {
      const l = a
      if (eat('*')) {
        const r = unary()
        a = (e) => l(e) * r(e)
      } else if (eat('/')) {
        const r = unary()
        a = (e) => l(e) / r(e)
      } else if (toks[i] && (toks[i]!.k !== 'op' || is('(')) && !(toks[i]!.k === 'n' && toks[i - 1]!.k === 'n')) {
        // Without a sign: 2x, 3(a+b), (a)(b)
        const r = power()
        a = (e) => l(e) * r(e)
      } else return a
    }
  }
  const unary = (): Fn => {
    if (++deep > DEEP) throw new Bad()
    let f: Fn
    if (eat('-')) {
      const x = unary()
      f = (e) => -x(e)
    } else f = eat('+') ? unary() : power()
    deep--
    return f
  }
  const power = (): Fn => {
    const a = atom()
    if (!eat('^')) return a
    const b = unary()
    return (e) => Math.pow(a(e), b(e))
  }
  const atom = (): Fn => {
    const t = toks[i++]
    if (!t) throw new Bad()
    if (t.k === 'n') {
      const n = Number(t.v)
      return () => n
    }
    if (t.k === 'id') {
      if (known.has(t.v)) return (e) => e[t.v] ?? NaN
      const call = Object.hasOwn(FN, t.v) ? FN[t.v]! : null
      if (call && is('(')) {
        i++
        const args = [sum()]
        while (eat(',')) args.push(sum())
        need(')')
        if (args.length < call[0] || args.length > call[1]) throw new Bad()
        return (e) => call[2](...args.map((f) => f(e)))
      }
      if (Object.hasOwn(CONST, t.v)) return () => CONST[t.v]!
      throw new Bad()
    }
    if (t.v !== '(') throw new Bad()
    const f = sum()
    need(')')
    return f
  }
  try {
    const f = sum()
    return i === toks.length ? f : null
  } catch (e) {
    if (e instanceof Bad) return null
    throw e
  }
}

/** Quantities in between. They may use each other, in any order; a wrong one does not count, nor does what needs it */
export function lets(defs: Readonly<Record<string, string | number>>, names: readonly string[]): { names: string[]; fill: (env: Record<string, number>) => void } {
  const known = [...names]
  const steps: [string, Fn][] = []
  let left = Object.entries(defs).filter(([k]) => !names.includes(k)).slice(0, 12)
  for (let some = true; some && left.length; ) {
    some = false
    left = left.filter(([k, s]) => {
      const f = compile(s, known)
      if (!f) return true
      steps.push([k, f])
      known.push(k)
      return !(some = true)
    })
  }
  return { names: known, fill: (env) => steps.forEach(([k, f]) => (env[k] = f(env))) }
}

/** Where f(x) = 0 in [a, b], the one closest to near; null: nowhere */
export function root(f: (x: number) => number, a: number, b: number, near: number): number | null {
  const N = 80
  // Ends far apart (0.0001 to 100): steps that multiply, or all of the small end would be in one of them
  const log = a > 0 && b / a > 200
  const at = (i: number) => (log ? a * Math.pow(b / a, i / N) : a + ((b - a) * i) / N)
  let best: number | null = null
  let x0 = at(0)
  let y0 = f(x0)
  const take = (x: number) => {
    if (best === null || Math.abs(x - near) < Math.abs(best - near)) best = x
  }
  if (y0 === 0) take(x0)
  for (let i = 1; i <= N; i++) {
    const x1 = at(i)
    const y1 = f(x1)
    if (y1 === 0) take(x1)
    else if (y0 * y1 < 0) {
      let [l, r, yl] = [x0, x1, y0]
      for (let k = 0; k < 70; k++) {
        const m = (l + r) / 2
        const y = f(m)
        if (y * yl > 0) (l = m), (yl = y)
        else r = m
      }
      const x = (l + r) / 2
      // Where it only jumps across (1/x around 0), there is no solution
      if (Math.abs(f(x)) <= Math.abs(y0) + Math.abs(y1)) take(x)
    }
    x0 = x1
    y0 = y1
  }
  return best
}

/** Solves backwards: first within the range of the slider, then further out. What cannot be negative is not looked for there */
export function solveFor(f: (x: number) => number, min: number, max: number, near: number): number | null {
  const wide = max - min || 1
  const lows = min > 0 ? [min / 10, min / 1000, min / 1e6] : min === 0 ? [0, 0, 0] : [min - wide * 2, min - wide * 20, min - wide * 1000]
  const highs = [max + wide * 2, max + wide * 20, max + wide * 1000]
  let x = root(f, min, max, near)
  for (let i = 0; x === null && i < 3; i++) x = root(f, lows[i]!, highs[i]!, near)
  return x
}

// —— as text ——

/** Decimal places: 0.05 has two */
export const places = (step: number): number => {
  for (let d = 0; d < 6; d++) if (Math.abs(step * 10 ** d - Math.round(step * 10 ** d)) < 1e-9) return d
  return 6
}
export const fmt = (n: number, d: number): string => {
  const s = Math.abs(n).toFixed(d)
  const [i, f] = s.split('.')
  const t = i!.replace(/\B(?=(\d{3})+$)/g, ',') + (f ? `.${f}` : '')
  return n < 0 && /[1-9]/.test(s) ? `−${t}` : t
}
/** How many places a result gets: none for whole numbers, more for small ones */
export function digits(v: number): number {
  const a = Math.abs(v)
  if (Math.abs(v - Math.round(v)) < 1e-9 * Math.max(1, a)) return 0
  if (a >= 1000) return 0
  if (a >= 10) return 1
  if (a >= 1) return 2
  return Math.min(6, 1 - Math.floor(Math.log10(a)))
}
/** none: what to write if there is no such number */
export const auto = (v: number, none = '—'): string => (Number.isFinite(v) ? (Math.abs(v) >= 1e13 ? v.toExponential(2).replace(/e\+?(-?)(\d+)/, ' × 10^$1$2') : fmt(v, digits(v))) : none)

/** 'Interest {M*k-P:0} €': calculations in curly brackets, places after the colon. If one of them is wrong, the sentence is left out */
export function template(s: string | undefined, names: Iterable<string>): ((env: Env) => string | null) | null {
  if (!s) return null
  const all = [...names]
  const parts: (string | { f: Fn; d: number | null })[] = []
  let at = 0
  for (const m of s.matchAll(/\$?\{([^{}]*?)(?::\s*(\d))?\}/g)) {
    parts.push(s.slice(at, m.index))
    const f = compile(m[1], all)
    if (!f) return null
    parts.push({ f, d: m[2] === undefined ? null : Number(m[2]) })
    at = m.index + m[0].length
  }
  parts.push(s.slice(at))
  return (env) => {
    let out = ''
    for (const p of parts) {
      if (typeof p === 'string') out += p
      else {
        const v = p.f(env)
        if (!Number.isFinite(v)) return null
        out += p.d === null ? auto(v) : fmt(v, Math.min(6, p.d))
      }
    }
    return out
  }
}

/** Marks that read well: multiples of 1, 2, 2.5, 5 */
export function ticks(lo: number, hi: number, want: number): number[] {
  if (!(hi > lo)) return [lo]
  const raw = (hi - lo) / want
  const p = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((k) => k * p).find((s) => s >= raw * 0.999)!
  const out: number[] = []
  for (let i = Math.ceil(lo / step - 1e-9); i * step <= hi + step * 1e-9; i++) out.push(+(i * step).toPrecision(10))
  return out
}
