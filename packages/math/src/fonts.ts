// The fonts of KaTeX. They are part of this package as code, one file for each, loaded when a formula needs it. So there is no address to
// configure, bundlers need no settings, and a strict Content-Security-Policy has nothing to allow: nothing is fetched as a font.
type Load = () => Promise<{ default: Uint8Array<ArrayBuffer> }>
const FACES = {
  'Main-Regular': () => import('katex/dist/fonts/KaTeX_Main-Regular.woff2'),
  'Math-Italic': () => import('katex/dist/fonts/KaTeX_Math-Italic.woff2'),
  'Size1-Regular': () => import('katex/dist/fonts/KaTeX_Size1-Regular.woff2'),
  'Size2-Regular': () => import('katex/dist/fonts/KaTeX_Size2-Regular.woff2'),
  'Size3-Regular': () => import('katex/dist/fonts/KaTeX_Size3-Regular.woff2'),
  'Size4-Regular': () => import('katex/dist/fonts/KaTeX_Size4-Regular.woff2'),
  'AMS-Regular': () => import('katex/dist/fonts/KaTeX_AMS-Regular.woff2'),
  'Main-Bold': () => import('katex/dist/fonts/KaTeX_Main-Bold.woff2'),
  'Main-Italic': () => import('katex/dist/fonts/KaTeX_Main-Italic.woff2'),
  'Main-BoldItalic': () => import('katex/dist/fonts/KaTeX_Main-BoldItalic.woff2'),
  'Math-BoldItalic': () => import('katex/dist/fonts/KaTeX_Math-BoldItalic.woff2'),
  'Caligraphic-Regular': () => import('katex/dist/fonts/KaTeX_Caligraphic-Regular.woff2'),
  'Caligraphic-Bold': () => import('katex/dist/fonts/KaTeX_Caligraphic-Bold.woff2'),
  'Fraktur-Regular': () => import('katex/dist/fonts/KaTeX_Fraktur-Regular.woff2'),
  'Fraktur-Bold': () => import('katex/dist/fonts/KaTeX_Fraktur-Bold.woff2'),
  'SansSerif-Regular': () => import('katex/dist/fonts/KaTeX_SansSerif-Regular.woff2'),
  'SansSerif-Bold': () => import('katex/dist/fonts/KaTeX_SansSerif-Bold.woff2'),
  'SansSerif-Italic': () => import('katex/dist/fonts/KaTeX_SansSerif-Italic.woff2'),
  'Script-Regular': () => import('katex/dist/fonts/KaTeX_Script-Regular.woff2'),
  'Typewriter-Regular': () => import('katex/dist/fonts/KaTeX_Typewriter-Regular.woff2'),
} satisfies Record<string, Load>
type Face = keyof typeof FACES
/** Nearly every formula needs these */
export const BASE: readonly Face[] = ['Main-Regular', 'Math-Italic', 'Size1-Regular', 'Size2-Regular', 'Size3-Regular', 'Size4-Regular']

/** Class names in typeset formulas → the font they need */
const BY: readonly [RegExp, Face][] = [
  [/^(?:amsrm|mathbb|textbb)$/, 'AMS-Regular'],
  [/^(?:mathbf|textbf)$/, 'Main-Bold'],
  [/^(?:mathit|textit)$/, 'Main-Italic'],
  [/^boldsymbol$/, 'Math-BoldItalic'],
  [/^mathcal$/, 'Caligraphic-Regular'],
  [/^(?:mathfrak|textfrak)$/, 'Fraktur-Regular'],
  [/^(?:mathboldfrak|textboldfrak)$/, 'Fraktur-Bold'],
  [/^(?:mathsf|textsf)$/, 'SansSerif-Regular'],
  [/^(?:mathboldsf|textboldsf)$/, 'SansSerif-Bold'],
  [/^(?:mathsfit|mathitsf|textitsf)$/, 'SansSerif-Italic'],
  [/^(?:mathscr|textscr)$/, 'Script-Regular'],
  [/^(?:mathtt|texttt)$/, 'Typewriter-Regular'],
]
export function facesIn(html: string): Face[] {
  const out = new Set<Face>()
  for (const [, list] of html.matchAll(/class="([^"]*)"/g)) {
    const names = list!.split(' ')
    for (const n of names) for (const [r, f] of BY) if (r.test(n)) out.add(f)
    // Both at once is a font of its own
    if (names.includes('textbf') && names.includes('textit')) out.add('Main-BoldItalic')
    if (names.includes('mathcal') && names.includes('mathbf')) out.add('Caligraphic-Bold')
  }
  return [...out]
}

const here = new Set<Face>()
const coming = new Map<Face, Promise<void>>()
const late = new Set<() => void>()
/** Told when a font has come that some formula was typeset without */
export function onFace(f: () => void): () => void {
  late.add(f)
  return () => void late.delete(f)
}
function face(name: Face): Promise<void> {
  let p = coming.get(name)
  if (!p) {
    coming.set(name, (p = FACES[name]().then(async ({ default: bytes }) => {
      const [family, style] = name.split('-') as [string, string]
      const f = new FontFace(`KaTeX_${family}`, bytes, { weight: style.includes('Bold') ? '700' : '400', style: style.includes('Italic') ? 'italic' : 'normal' })
      await f.load()
      document.fonts.add(f)
    }).catch(() => {
      // Letters of another font are better than none
    }).then(() => void here.add(name))))
  }
  return p
}
/** null: all of them are there. While they load, formulas can be shown already, a little less well */
export function fonts(names: readonly Face[]): Promise<void> | null {
  const miss = names.filter((n) => !here.has(n))
  return miss.length ? Promise.all(miss.map(face)).then(() => {}) : null
}
/** After fonts that were not among the first */
export const tellFaces = (): void => late.forEach((f) => f())
