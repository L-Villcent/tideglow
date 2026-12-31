// Source of a formula → typeset HTML. KaTeX is loaded with the first formula, and that only counts as done once its fonts are there: measured before,
// widths would be wrong.
// Formulas come from a model and are not trusted: the only extra command let through is \htmlData (which quantity a letter is, written as \v{id}{…}),
// and there are limits for length, depth and how far macros are expanded. What does not work gives null, and the source is shown instead.
// What was typeset once is remembered, so that a formula is not typeset again and again while the text around it is written.
import { BASE, facesIn, fonts, tellFaces } from './fonts'
import { MATH_MAX } from './scan'

type Lib = typeof import('./katex')
let lib: Lib | null = null
let loading: Promise<void> | null = null
let sheet: CSSStyleSheet | null = null
const roots = new Set<WeakRef<Document | ShadowRoot>>()
const dressed = new WeakSet<Document | ShadowRoot>()

export const mathReady = (): boolean => !!lib
export function loadMath(): Promise<void> {
  loading ??= import('./katex').then(async (m) => {
    ;(sheet = new CSSStyleSheet()).replaceSync(m.css)
    for (const r of [document, ...[...roots].map((x) => x.deref())]) if (r) wear(r)
    await fonts(BASE)
    lib = m
  })
  loading.catch(() => (loading = null))
  return loading
}
const wear = (r: Document | ShadowRoot): void => {
  if (sheet && !r.adoptedStyleSheets.includes(sheet)) r.adoptedStyleSheets = [...r.adoptedStyleSheets, sheet]
}
/** Formulas will be shown in there: styles of a page do not reach into a shadow root */
export function dressRoot(r: Document | ShadowRoot): void {
  if (!dressed.has(r)) {
    dressed.add(r)
    for (const x of roots) if (!x.deref()) roots.delete(x)
    roots.add(new WeakRef(r))
  }
  wear(r)
}

const KEEP = 1500
const memo = new Map<string, string | null>()
/** Brackets in brackets: deeper than this, browsers take long */
const DEEP = 40
const HTML_MAX = 400_000
const LIMITS = { strict: false, maxExpand: 300, maxSize: 20 } as const

function deep(s: string): boolean {
  let d = 0
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (c === '\\') i++
    else if (c === '{') {
      if (++d > DEEP) return true
    } else if (c === '}') d--
  }
  return false
}

/** Without the marks for quantities: what is copied */
export function plainTex(s: string): string {
  for (let p = ''; p !== s; ) (p = s), (s = s.replace(/\\v\{\w+\}\{((?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*)\}/g, '$1'))
  return s
}

/** null: cannot be typeset, or KaTeX is not there yet (mathReady) */
export function tex(s: string, block = false): string | null {
  if (!lib) return null
  const k = (block ? '1' : '0') + s
  const had = memo.get(k)
  if (had !== undefined) return had
  let h: string | null = null
  if (s.trim() && s.length <= MATH_MAX && !deep(s))
    try {
      h = lib.katex.renderToString(s, { ...LIMITS, displayMode: block, output: 'html', macros: { '\\v': '\\htmlData{s=#1}{#2}' }, trust: (c) => c.command === '\\htmlData' })
      if (h.length > HTML_MAX) h = null
    } catch {
      h = null
    }
  if (memo.size >= KEEP) memo.delete(memo.keys().next().value!)
  memo.set(k, h)
  if (h) void fonts(facesIn(h))?.then(tellFaces)
  return h
}
/** Loads what this formula needs; null: it can be shown right now */
export function wait(s: string, block = false): Promise<void> | null {
  if (!lib) return loadMath().then(() => wait(s, block) ?? undefined)
  const h = tex(s, block)
  return h ? fonts(facesIn(h)) : null
}

/** How Word understands it (MathML) */
export function mathml(s: string): string | null {
  try {
    const h = lib?.katex.renderToString(plainTex(s), { ...LIMITS, displayMode: true, output: 'mathml', trust: false })
    return h?.replace(/^<span class="katex">|<\/span>$/g, '').replace(/<annotation[^]*?<\/annotation>/, '') ?? null
  } catch {
    return null
  }
}
/** The source of a formula in the page, in one line */
export const texOf = (e: HTMLElement): string => plainTex(e.dataset.tex ?? '').replace(/^\\displaystyle /, '').replace(/\s*\n\s*/g, ' ').trim()
