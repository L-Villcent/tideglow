// Models write formulas in the strings of their code and forget that a backslash has to be written twice there: of '\frac' only a form feed and
// 'rac' would be left. Put right before the code is read: only in strings right after tex, why and the like, where every single backslash is
// taken to be meant for the formula.
// While the code is being written, what was handed on already must not change (the engine recognises a text that goes on by its beginning): so this
// only looks back, never ahead, and a lone backslash at the end waits.
const KEY = /(?:\b(?:tex|latex|formula|math|eq|sym|symbol|why|note|reason|of)\s*:\s*|\b(?:tex|latex|formula|note)\s*=\s*\{\s*|[[,]\s*)(['"`])/g
/** Sentences: only what is inside $…$ is a formula */
const PROSE = /(?:why|note|reason)/

/** In the steps of a Derive a formula may stand without a name: ['formula', 'why'] or just 'formula' */
const inSteps = (code: string, i: number): boolean => code.lastIndexOf('<Derive', i) > code.lastIndexOf('/>', i)

export function texSafe(code: string): string {
  if (!code.includes('\\')) return code
  let out = ''
  let at = 0
  KEY.lastIndex = 0
  for (let m = KEY.exec(code); m; m = KEY.exec(code)) {
    const q = m[1]!
    const bare = m[0][0]
    if ((bare === '[' || bare === ',') && !inSteps(code, m.index)) continue
    // After a comma it is the reason or the next step, nobody can tell: there only what means nothing to JavaScript is taken to be a formula
    const either = bare === ','
    const prose = either || PROSE.test(m[0])
    let i = m.index + m[0].length
    let inside = !prose
    out += code.slice(at, i)
    for (; i < code.length && code[i] !== q; i++) {
      const c = code[i]!
      if (c === '$' && prose) inside = !inside
      if (c !== '\\') {
        out += c
        continue
      }
      const n = code[i + 1]
      // Just written: nobody knows yet what follows
      if (n === undefined) return out
      out += (inside || (either && !/[ntrbfvux\d\n\r]/.test(n))) && !/[\\'"`]/.test(n) ? `\\\\${n}` : c + n
      i++
    }
    at = i
    KEY.lastIndex = i + 1
  }
  return out + code.slice(at)
}
