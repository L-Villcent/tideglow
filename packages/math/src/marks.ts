// The quantities in a formula. The model writes ordinary LaTeX and how each quantity is written; here they are found in it and wrapped in
// \v{id}{…} (a macro of tex.ts, which leaves data-s in the page), so that they can light up. Putting numbers in happens here, too. No DOM.

export interface Sign {
  id: string
  /** How it is written in the formula */
  sym: string
}
const CMD = /\\(?:[a-zA-Z]+|[^])|[^]/y
/** What stands in their brackets is a name, not a formula */
const NAMES = /^\\(?:text|textbf|textit|textrm|mathrm|operatorname|begin|end|label|tag|color|mathbf|mathbb|mathcal|mathfrak|mathsf|hspace|v)$/
const LETTERS = /^\\[a-zA-Z]+$/
/** Functions and large operators: no multiplication sign before what follows */
const FUNC = /^\\(?:sin|cos|tan|cot|sec|csc|arcsin|arccos|arctan|sinh|cosh|tanh|ln|log|lg|exp|min|max|lim|sum|prod|int|iint|oint|partial|nabla|Delta|det|deg|dim|gcd|arg)$/
const OPER = /^(?:[-+=<>,;:|&/]|\\(?:cdot|times|div|pm|mp|le|leq|ge|geq|ne|neq|approx|equiv|to|rightarrow|Rightarrow|sim|propto|in|circ|\\|left|right|bigl|bigr|Bigl|Bigr|quad|qquad|cdots|ldots|dots|mid))$/
const BLANK = /^(?:\s|~|\\[,;:! ]|\\displaystyle|\\textstyle|\\limits|\\nolimits)$/

const group = (s: string, i: number): number => {
  let d = 0
  for (let k = i; k < s.length; k++) {
    if (s[k] === '\\') k++
    else if (s[k] === '{') d++
    else if (s[k] === '}' && !--d) return k + 1
  }
  return s.length
}
const token = (s: string, i: number): string => {
  CMD.lastIndex = i
  return CMD.exec(s)![0]
}
const tidy = (s: string) => s.replace(/\s+/g, ' ').trim()

/** Wraps them. whole: pieces that light up as one (A e^{-γt}); the quantities inside are found as well. numbers: written instead of the
 * quantities, with multiplication signs between neighbours, and brackets around negative numbers and around powers of a percentage */
export function compose(tex: string, signs: readonly Sign[], whole: readonly Sign[] = [], numbers?: ReadonlyMap<string, string>): string {
  const list = signs.map((x) => ({ ...x, sym: tidy(x.sym) })).filter((x) => x.sym && /^\w+$/.test(x.id)).sort((a, b) => b.sym.length - a.sym.length)
  const spans = whole.map((x) => ({ ...x, sym: tidy(x.sym) })).filter((x) => x.sym && /^\w+$/.test(x.id))
  const s = tidy(tex)

  type Prev = 'none' | 'open' | 'eq' | 'op' | 'func' | 'digit' | 'atom' | 'num' | 'script'
  const run = (s: string, first: Prev, used: ReadonlySet<Sign>): [string, Prev] => {
    let out = ''
    let prev: Prev = first
    const atom = (t: string, kind: Prev) => {
      const joins = kind === 'num' ? prev === 'digit' || prev === 'atom' || prev === 'num' : prev === 'num' && kind !== 'open'
      out += (joins ? '\\times ' : '') + t
    }
    for (let i = 0; i < s.length; ) {
      const t = token(s, i)
      const full = spans.find((x) => !used.has(x) && fits(s, i, x.sym))
      if (full) {
        const inner = run(full.sym, prev, new Set([...used, full]))
        out += `\\v{${full.id}}{${inner[0]}}`
        prev = inner[1]
        i += full.sym.length
        continue
      }
      const hit = list.find((x) => fits(s, i, x.sym) && !/^\s*_/.test(s.slice(i + x.sym.length)))
      if (hit) {
        i += hit.sym.length
        const n = numbers?.get(hit.id)
        const script = prev === 'script'
        const power = /^\s*\^/.test(s.slice(i))
        if (n === undefined) {
          const v = `\\v{${hit.id}}{${hit.sym}}`
          atom(script ? `{${v}}` : v, 'atom')
          prev = 'atom'
        } else {
          const wrap = (n.startsWith('-') && (power || !['none', 'open', 'eq', 'script'].includes(prev))) || (power && /[%\\^]/.test(n.replace(/\{,\}/g, '')))
          const v = `\\v{${hit.id}}{${wrap ? `(${n})` : n}}`
          atom(script ? `{${v}}` : v, 'num')
          prev = script ? 'atom' : 'num'
        }
        continue
      }
      i += t.length
      if (NAMES.test(t)) {
        // Names stay as they are
        let end = i
        while (s[end] === ' ') end++
        if (s[end] === '{') end = group(s, end)
        if (t === '\\v' && s[end] === '{') end = group(s, end)
        const kind: Prev = /^\\(?:operatorname|begin|end|color|hspace)$/.test(t) ? 'func' : 'atom'
        if (kind === 'atom') atom(t + s.slice(i, end), 'atom')
        else out += t + s.slice(i, end)
        prev = kind
        i = end
      } else if (t === '{') {
        const end = group(s, i - 1)
        const inner = run(s.slice(i, end - 1), 'open', used)
        out += `{${inner[0]}}`
        prev = 'atom'
        i = end
      } else if (BLANK.test(t)) out += t
      else if (t === '^' || t === '_') (out += t), (prev = 'script')
      else if (t === '(' || t === '[') (out += t), (prev = 'open')
      else if (t === ')' || t === ']') (out += t), (prev = 'atom')
      else if (t === '=' || t === '&') (out += t), (prev = 'eq')
      else if (OPER.test(t)) (out += t), (prev = 'op')
      else if (FUNC.test(t)) atom(t, 'atom'), (prev = 'func')
      else if (/\d|\./.test(t)) {
        if (prev === 'num') out += '\\times '
        out += t
        prev = prev === 'script' ? 'atom' : 'digit'
      } else {
        atom(t, 'atom')
        // What follows \frac and \sqrt belongs to them
        prev = /^\\(?:d?frac|t?frac|sqrt|binom|overline|bar|hat|vec|dot|ddot|tilde|underbrace|overbrace)$/.test(t) ? 'script' : 'atom'
      }
    }
    return [out, prev]
  }
  return run(s, 'none', new Set())[0]
}

/** Does s go on like this at i? Not halfway into a command: \pi is not \p */
function fits(s: string, i: number, sym: string): boolean {
  if (!s.startsWith(sym, i)) return false
  const last = /\\[a-zA-Z]+$/.exec(sym)
  if (last && /[a-zA-Z]/.test(s[i + sym.length] ?? '')) return false
  return !(LETTERS.test(sym) === false && /^[a-zA-Z]/.test(sym) && s[i - 1] === '\\')
}

/** A number as LaTeX: no gap after the commas, percent signs escaped */
export const texNumber = (s: string): string => s.replace(/[−]/g, '-').replace(/,/g, '{,}').replace(/\s*%/g, '\\%').replace(/ × 10\^(-?\d+)/, '\\times 10^{$1}')

/** Escaped twice ("\\\\frac"): back to once */
export function unslash(s: string): string {
  return /\\\\[a-zA-Z]/.test(s) && !/(?:^|[^\\])\\[a-zA-Z]/.test(s) ? s.replace(/\\\\/g, '\\') : s
}
