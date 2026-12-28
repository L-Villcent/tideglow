// What is read from the page around the interface: dark or light, colours that come from its variables, its fonts.
import { rgba } from '../kit/ground'
import type { Side, Vars } from './theme'

/** The colour an element shows as its background: its own, or that of the nearest parent that has one */
export function groundBehind(el: Element): string {
  for (let e: Element | null = el; e; e = e.parentElement) {
    const c = getComputedStyle(e).backgroundColor
    if ((rgba(c)?.[3] ?? 0) > 0.5) return c
  }
  return '#fff'
}
export function sideOf(color: string): Side {
  const [r, g, b] = rgba(color) ?? [1, 1, 1]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.45 ? 'dark' : 'light'
}

/** `var(--of-the-page)` means nothing inside a frame: put in what it stands for here */
export function resolve(vars: Vars, el: Element): Vars {
  if (!Object.values(vars).some((v) => v.includes('var('))) return vars
  const probe = document.createElement('i')
  probe.style.display = 'none'
  el.append(probe)
  const out = { ...vars }
  for (const [k, v] of Object.entries(vars) as [keyof Vars, string][]) {
    if (!v.includes('var(')) continue
    const prop = k === 'number-weight' ? 'font-weight' : /^(?:font|heading|number|mono)$/.test(k) ? 'font-family' : 'color'
    probe.style.cssText = `display:none;${prop}:${v}`
    out[k] = getComputedStyle(probe).getPropertyValue(prop)
  }
  probe.remove()
  return out
}

// —— Fonts: a frame may not load any itself. Take the page's own @font-face rules for the families in use and hand them over ——
const docs = new Set<Document>()
const faces = new Map<string, FontFace[]>()
const bare = (s: string) => s.replace(/['"]/g, '').trim()

function facesOf(family: string): FontFace[] {
  const had = faces.get(family)
  if (had) return had
  const out: FontFace[] = []
  const walk = (rules: CSSRuleList, base: string) => {
    for (const r of rules) {
      if (r instanceof CSSFontFaceRule) {
        const p = (n: string) => r.style.getPropertyValue(n).trim()
        const src = p('src')
        if (bare(p('font-family')).toLowerCase() !== family || !/url\(/.test(src)) continue
        const face = new FontFace(bare(p('font-family')), src.replace(/url\(\s*(["']?)([^"')]+)\1\s*\)/g, (_, _q, u: string) => `url("${new URL(u, base).href}")`), {
          weight: p('font-weight') || 'normal',
          style: p('font-style') || 'normal',
          ...(p('unicode-range') ? { unicodeRange: p('unicode-range') } : {}),
          display: 'swap',
        })
        // A face that finished loading for another document does not make this one lay out again, but adding it once more does
        face.loaded.then(() => { for (const d of docs) if (d.defaultView && d.fonts.delete(face)) d.fonts.add(face) }, () => {})
        out.push(face)
      } else if ('cssRules' in r) walk((r as CSSGroupingRule).cssRules, base)
    }
  }
  for (const s of document.styleSheets) {
    try {
      walk(s.cssRules, s.href ?? document.baseURI)
    } catch {
      // from another site: may not be read
    }
  }
  if (out.length) faces.set(family, out)
  return out
}
export function lendFonts(doc: Document, vars: Vars): void {
  for (const d of docs) if (!d.defaultView) docs.delete(d)
  docs.add(doc)
  const names = new Set([vars.font, vars.heading, vars.number, vars.mono].join(',').split(',').map((s) => bare(s).toLowerCase()).filter(Boolean))
  for (const n of names) for (const f of facesOf(n)) doc.fonts.add(f)
}

/** Tells when the page may have changed between dark and light */
export function onPageChange(f: () => void): () => void {
  const mo = new MutationObserver(f)
  for (const e of [document.documentElement, document.body]) mo.observe(e, { attributes: true, attributeFilter: ['class', 'style', 'data-theme', 'data-color-scheme', 'data-mode'] })
  const dark = matchMedia('(prefers-color-scheme: dark)')
  dark.addEventListener('change', f)
  return () => {
    mo.disconnect()
    dark.removeEventListener('change', f)
  }
}

const still = matchMedia('(prefers-reduced-motion: reduce)')
export const motionOn = (): boolean => !still.matches
