// What in a text is a formula: $…$, $$…$$, \(…\) and \[…\]. No DOM in here.
//
// Money and variables have dollar signs as well ($5 to $10, $HOME), so $…$ has the strictest rules, and when in doubt it is text:
//   - no space after the first $ or before the last one, no letter or digit right before the first or after the last one, all in one line;
//   - no backticks inside, no sentences (Chinese punctuation outside of brackets, several words with spaces between), no names like HOME/.
// Code is taken out before (text.ts).

export interface MathHit {
  /** Up to here, not included */
  end: number
  tex: string
  /** On a line of its own */
  block: boolean
  /** Not finished yet, still being written */
  open?: true
}

/** Longer than this: not a formula */
export const MATH_MAX = 4000

const TEXTY = /\\(?:text(?:rm|bf|it|sf|tt|normal)?|mathrm|mathbf|mathsf|mathtt|operatorname|mbox|hbox|tag|label|begin|end)\*?\s*\{[^{}]*\}/g
const CJK = /[\u3040-\u30ff\u3400-\u9fff]/
const CJK_MARK = /[\u3001\u3002\u300a-\u3011\uff01\uff0c\uff1a\uff1b\uff1f\u201c\u201d]/

/** What stands outside of curly brackets */
function outside(s: string): string {
  let d = 0
  let out = ''
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!
    if (c === '\\') {
      if (!d) out += s.slice(i, i + 2)
      i++
    } else if (c === '{') d++
    else if (c === '}') d = Math.max(0, d - 1)
    else if (!d) out += c
  }
  return out
}

/** Is it a sentence and not a formula? */
function prose(body: string): boolean {
  const s = body.replace(TEXTY, ' ')
  const top = outside(s)
  if (CJK_MARK.test(top)) return true
  if (CJK.test(top) && (/^\s*\d/.test(s) || !/[\\=^_]/.test(s))) return true
  const words = s.replace(/\\[a-zA-Z]+/g, '\u0001')
  if (/(?:^|\s)[a-zA-Z]{3,}(?=\s)/.test(words) && !/[=^_\u0001]/.test(words)) return true
  if (/(?:^|\s)[a-zA-Z]{3,}\s+[a-zA-Z]{2,}(?=\s)/.test(words)) return true
  return /^\s*\d/.test(words) && /\s[a-zA-Z]{2,}(?=\s|$)/.test(words)
}

/** Money, environment variables, paths */
const notMath = (s: string): boolean => /^\d[\d.,]*\s*[-–~,.;:/]$/.test(s) || /^[A-Za-z_]\w*[/:]$|^[A-Za-z_]\w{2,}(?::\S|[/:][^\\]*$)/.test(s) || /^[A-Z][A-Z0-9]*_[A-Z0-9_]{2,}$/.test(s) || /^(?:HOME|PATH|USER|PWD|SHELL|TEMP)$/.test(s)

const opened = (s: string, tex: string, block: boolean): MathHit => ({ end: s.length, tex, block, open: true })

/** Does a formula start at i? writing: more is coming, so unfinished ones count (open). before: the letter before it */
export function mathAt(s: string, i: number, writing = false, before: string = s[i - 1] ?? ''): MathHit | null {
  const c = s[i]
  if (c === '\\') {
    const o = s[i + 1]
    if (o === undefined) return writing ? opened(s, '', false) : null
    return o === '(' || o === '[' ? slash(s, i, o, writing) : null
  }
  if (c !== '$') return null
  return s[i + 1] === '$' ? double(s, i, writing) : single(s, i, writing, before)
}

/** Looks for the end. -1: there will not be one, -2: not written yet */
function closeAt(s: string, from: number, close: string, line: boolean): number {
  const to = Math.min(s.length, from + MATH_MAX)
  for (let j = from; j < to; j++) {
    const c = s[j]!
    if (c === '\\') {
      if (s.startsWith(close, j)) return j
      j++
    } else if (c === '$' && close[0] === '$' && s.startsWith(close, j)) return j
    else if (c === '\n' && (line || (close === '\\)' && /^[ \t]*\n/.test(s.slice(j + 1, j + 80))))) return -1
  }
  return to === s.length ? -2 : -1
}

function slash(s: string, i: number, o: string, writing: boolean): MathHit | null {
  const block = o === '['
  const j = closeAt(s, i + 2, block ? '\\]' : '\\)', false)
  const tex = s.slice(i + 2, j < 0 ? undefined : j)
  if (j === -1 || tex.includes('```')) return null
  if (j === -2) return writing ? opened(s, tex.trim(), block) : null
  const t = tex.trim()
  // Brackets that were only escaped: \[note\], \[TODO\](link), \[ \]
  if (!/[\w=+\\^]/.test(t) || s[j + 2] === '(' || /^[A-Za-z]{2,}(?:\s+[A-Za-z]+)*$/.test(t) || (/\n[ \t]*\n/.test(tex) && CJK.test(outside(t.replace(TEXTY, ' '))))) return null
  if (!block && prose(t)) return null
  return { end: j + 2, tex: t, block }
}

function double(s: string, i: number, writing: boolean): MathHit | null {
  const j = closeAt(s, i + 2, '$$', false)
  const tex = s.slice(i + 2, j < 0 ? undefined : j)
  if (j === -1 || tex.includes('```')) return null
  const t = tex.trim()
  const out = outside(t.replace(TEXTY, ' '))
  // kill $$: the number of a process
  if (t && CJK.test(out) && (CJK_MARK.test(out) || !/[\\=^_]/.test(t))) return null
  if (j === -2) return writing ? opened(s, t, true) : null
  if (!/[\w\\]/.test(t) || (/\n[ \t]*\n/.test(tex) && CJK.test(out))) return null
  return { end: j + 2, tex: t, block: true }
}

function single(s: string, i: number, writing: boolean, before: string): MathHit | null {
  const first = s[i + 1]
  if (first === undefined) return writing && !/[A-Za-z0-9$]/.test(before) ? opened(s, '', false) : null
  if (/\s/.test(first)) return null
  // Starts with a command ($\times$): cannot be money, letters around it do not matter
  const sure = first === '\\' && /[a-zA-Z]/.test(s[i + 2] ?? 'a')
  if (!sure && /[A-Za-z0-9$]/.test(before)) return null
  const j = closeAt(s, i + 1, '$', true)
  if (j === -1) return null
  const tex = s.slice(i + 1, j < 0 ? undefined : j)
  if (tex.includes('`') || prose(tex)) return null
  if (j === -2) return writing ? opened(s, tex, false) : null
  const after = s[j + 1] ?? ''
  if (/\s$/.test(tex) || notMath(tex)) return null
  if (!sure && /[0-9{$]/.test(after)) return null
  // '$n$th' yes, '$HOME/$USER' no
  if (!sure && /[A-Za-z_]/.test(after) && !(tex.length === 1 || /[\\^]|_\{/.test(tex))) return null
  return { end: j + 1, tex, block: false }
}

/** The next place where a formula could start; -1: none */
export function nextMath(s: string, from = 0): number {
  for (let i = from; ; i++) {
    const a = s.indexOf('$', i)
    const b = s.indexOf('\\', i)
    if (a < 0 && b < 0) return -1
    if (b < 0 || (a >= 0 && a < b)) return a
    const o = s[b + 1]
    if (o === '(' || o === '[' || o === undefined) return b
    i = b + 1
  }
}

/** All formulas in a text, code is not looked at */
export function spansOf(s: string, from = 0): (MathHit & { start: number })[] {
  const out: (MathHit & { start: number })[] = []
  for (let i = nextMath(s, from); i >= 0; ) {
    const h = mathAt(s, i)
    if (h) out.push({ ...h, start: i })
    i = nextMath(s, h ? h.end : i + (s.startsWith('$$', i) ? 2 : 1))
  }
  return out
}

/** A formula that has the line to itself, up to the end of that line. At most three spaces before it, and nothing but punctuation after it */
export function blockAt(s: string, i: number, writing = false): (MathHit & { mark: string }) | null {
  const [lead, at] = /^ {0,3}(\$\$|\\\[)/.exec(s.slice(i, i + 6)) ?? []
  if (!lead) return null
  const h = mathAt(s, i + lead.length - at!.length, writing)
  if (!h) return null
  if (h.open) return { ...h, mark: '' }
  const [tail, mark] = /^[ \t]*([，。；：、,.;:]?)[ \t]*(?:\n|$)/.exec(s.slice(h.end, h.end + 40)) ?? []
  return tail === undefined ? null : { ...h, end: h.end + tail.length, mark: mark! }
}

/** Punctuation right after a formula: stays on the same line */
export const markAfter = (s: string, i: number): string => /^[，。；：、！？）」』】》”’,.;:!?)\]]{1,3}/.exec(s.slice(i, i + 3))?.[0] ?? ''
