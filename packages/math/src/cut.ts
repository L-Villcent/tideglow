// Takes the formulas out of a Markdown text before it is rendered, and leaves a mark for each. That way they work with any renderer: none of them
// sees a \( or an underscore of a formula, and nothing has to be plugged in. text.ts puts the formulas in place of the marks. No DOM in here.
import { blockAt, mathAt } from './scan'

export interface Item {
  tex: string
  /** On a line of its own */
  block: boolean
  /** Punctuation that belongs behind it */
  mark: string
  /** As it was written: for places where it is no formula after all (code, addresses) */
  src: string
}
export interface Cut {
  markdown: string
  items: Item[]
  /** Something at the end was left out, because it is not complete yet */
  held: boolean
}
// Two letters from the private area of Unicode. For Markdown they are letters like any other
const OPEN = '\uE7A1'
const FIRST = 0xe800
const MOST = 3000
export const MARK = /\uE7A1([\uE800-\uF3B7])/g
export const indexOf = (c: string): number => c.charCodeAt(0) - FIRST

const FENCE = /^[ \t]*(?:>[ \t]*)*(?:(?:[-*+]|\d{1,9}[.)])[ \t]+)*(`{3,}|~{3,})/
const QUOTE = /^[ \t]*>[ \t>]*/

/** writing: more is coming. A formula that has only begun is left out until it is complete */
export function cut(s: string, writing = false): Cut {
  const items: Item[] = []
  if (!/[$\\]/.test(s) || s.includes(OPEN)) return { markdown: s, items, held: false }
  let out = ''
  let i = 0
  let start = true
  let quote = false
  const line = (at: number): string => s.slice(at, (s.indexOf('\n', at) + 1 || s.length + 1) - 1)
  while (i < s.length) {
    if (start) {
      start = false
      const row = line(i)
      quote = QUOTE.test(row)
      const f = FENCE.exec(row)?.[1]
      if (f && (f[0] === '~' || !row.slice(row.indexOf(f) + f.length).includes('`'))) {
        // Code: up to the line that closes it
        const close = new RegExp(`\\n[ \\t]*(?:>[ \\t]*)*${f[0] === '~' ? '~' : '`'}{${f.length},}[ \\t]*(?=\\n|$)`, 'g')
        close.lastIndex = i + row.length
        const end = close.exec(s) ? close.lastIndex : s.length
        out += s.slice(i, end)
        i = end
        continue
      }
      const b = items.length < MOST ? blockAt(s, i, writing) : null
      if (b?.open) return { markdown: out, items, held: true }
      if (b) {
        const eol = s[b.end - 1] === '\n' ? 1 : 0
        // Stays as far in as it is: it may belong to a list
        const lead = /^ */.exec(s.slice(i, i + 4))![0]
        out += lead + put({ tex: b.tex, block: true, mark: b.mark, src: s.slice(i + lead.length, b.end - eol) })
        i = b.end - eol
        continue
      }
    }
    const c = s[i]!
    if (c === '\n') {
      start = true
      out += c
      i++
    } else if (c === '`') {
      const run = /^`+/.exec(s.slice(i, i + 40))![0]
      // Code within a line. Without an end, these are only backticks
      const para = s.indexOf('\n\n', i)
      const end = closing(s, i + run.length, run.length, para < 0 ? s.length : para)
      out += s.slice(i, end ?? i + run.length)
      i = end ?? i + run.length
    } else if (c === '$' || c === '\\') {
      const h = items.length < MOST ? mathAt(s, i, writing) : null
      if (h?.open) return { markdown: out, items, held: true }
      if (h) {
        out += put({ tex: quote && h.tex.includes('\n') ? h.tex.replace(/(^|\n)[ \t]*>[ \t]?/g, '$1').trim() : h.tex, block: h.block, mark: '', src: s.slice(i, h.end) })
        i = h.end
      } else {
        // An escaped sign, or two dollar signs that are none
        const n = c === '\\' || s[i + 1] === '$' ? 2 : 1
        out += s.slice(i, i + n)
        if (s[i + n - 1] === '\n') start = true
        i += n
      }
    } else {
      const next = /[`$\\\n]/g
      next.lastIndex = i
      const to = next.exec(s)?.index ?? s.length
      out += s.slice(i, to)
      i = to
    }
  }
  return { markdown: out, items, held: false }

  function put(x: Item): string {
    items.push(x)
    return OPEN + String.fromCharCode(FIRST + items.length - 1)
  }
}
/** Where the run of n backticks ends that closes this code */
function closing(s: string, from: number, n: number, to: number): number | null {
  const r = /`+/g
  r.lastIndex = from
  for (let m = r.exec(s); m && m.index < to; m = r.exec(s)) if (m[0].length === n) return m.index + n
  return null
}
