// A formula as an element: <span class="tg-tex">, with tg-tex-d on a line of its own. The source is kept at data-tex.
//
// - Until KaTeX is there the place is empty and about as wide as the formula will be.
// - One that is too wide for its line: broken at equals, plus and minus signs → made smaller, down to 84 % → can be scrolled sideways. A
//   ResizeObserver tells the width (before the paint). How wide a piece is, is measured once, so another width only has to be calculated.
import { breakLines, pieces } from './lines'
import { onFace } from './fonts'
import { formulaMenu } from './menu'
import { dressRoot, mathReady, tex, texOf, wait } from './tex'
import css from './text.css'
import type { Say } from './words'

const D = '\\displaystyle '
let sheet: CSSStyleSheet | null = null
/** Styles for formulas in the text, where e is */
export function dress(e: Node): void {
  const r = e.getRootNode()
  const at = r instanceof ShadowRoot ? r : document
  if (!sheet) (sheet = new CSSStyleSheet()).replaceSync(css)
  if (!at.adoptedStyleSheets.includes(sheet)) at.adoptedStyleSheets = [...at.adoptedStyleSheets, sheet]
  dressRoot(at)
  dressRoot(document)
}

export function formula(t: string, block: boolean, say: () => Say): HTMLElement {
  const e = document.createElement('span')
  e.className = block ? 'tg-tex tg-tex-d' : 'tg-tex'
  // The light of @tideglow/light treats it as one letter
  e.dataset.tideglowWhole = ''
  e.dataset.tex = t
  e.setAttribute('role', 'math')
  e.setAttribute('aria-label', t)
  e.addEventListener('contextmenu', (x) => formulaMenu(x, e, say()))
  const show = (): void => {
    fill(e, t, block, say)
    grown(e)
  }
  const late = wait(t, block)
  if (late) {
    e.dataset.wait = ''
    if (!block) e.style.minWidth = `${Math.min(12, t.replace(/\\[a-z]+/gi, 'x').replace(/[{}^_\s]/g, '').length * 0.5).toFixed(1)}em`
    late.then(show, show)
  } else fill(e, t, block, say)
  return e
}
/** Whoever measures things around it (the light) listens for this, as for a picture */
const grown = (e: HTMLElement): void => void (e.isConnected && e.dispatchEvent(new Event('load')))

function fill(e: HTMLElement, t: string, block: boolean, say: () => Say): void {
  delete e.dataset.wait
  e.style.minWidth = ''
  const h = mathReady() ? tex(t, block) : null
  if (h === null) {
    e.dataset.bad = ''
    e.title = say().bad
    const c = document.createElement('code')
    c.textContent = t
    e.replaceChildren(c)
  } else if (block) {
    e.innerHTML = `<span class="tg-tex-s"><span class="tg-tex-b">${h}</span></span>`
    e.toggleAttribute('data-tag', /\\tag\b/.test(t))
    ro.observe(e)
  } else {
    // Short ones stay on one line, long ones may break after a sign
    e.toggleAttribute('data-long', t.length > 40)
    e.innerHTML = h
  }
}

// —— how wide (in em) ——

let ruler: HTMLElement | null = null
const wide = new Map<string, number>()
const RULER_PX = 100
function measure(list: readonly string[]): number[] {
  const miss = [...new Set(list)].filter((h) => !wide.has(h))
  if (miss.length) {
    if (!ruler) {
      ruler = document.createElement('div')
      ruler.className = 'tg-tex-ruler'
      ruler.style.fontSize = `${RULER_PX}px`
      ruler.setAttribute('aria-hidden', 'true')
      dress(document.body)
    }
    document.body.append(ruler)
    ruler.innerHTML = miss.map((h) => `<span class="tg-tex tg-tex-d"><span class="tg-tex-b">${h}</span></span>`).join('')
    if (wide.size > 3000) wide.clear()
    ;[...ruler.children].forEach((c, i) => wide.set(miss[i]!, c.firstElementChild!.getBoundingClientRect().width / RULER_PX))
    ruler.remove()
  }
  return list.map((h) => wide.get(h) ?? 0)
}

interface Fit {
  rows?: { rows: string[]; pad: number }
  size?: number
  over?: true
}
/** A formula in w (em) */
function fitting(t: string, w: number): Fit {
  const h = tex(t, true)
  if (h === null) return {}
  const [full] = measure([h])
  if (full! <= w + 0.02) return {}
  const p = pieces(t)
  if (p && p.length > 1) {
    const htmls = new Map(p.map((x) => [`{}${x.op}${x.b}`, tex(`${D}{}${x.op}${x.b}`) ?? '']))
    measure([...htmls.values()])
    const got = breakLines(p, w, (s) => {
      const x = htmls.get(s) ?? tex(D + s) ?? ''
      return x ? measure([x])[0]! : Infinity
    }, 1)
    // Adding up the pieces is only close: it counts once it is typeset and fits
    if (got) {
      const rows = got.rows.map((r) => tex(D + r))
      if (rows.every((r) => r !== null)) {
        const ws = measure(rows as string[])
        if (ws.every((x, i) => x + (i ? got.pad : 0) <= w + 0.05)) return { rows: { rows: rows as string[], pad: got.pad } }
      }
    }
  }
  const k = w / full!
  return k >= 0.84 ? { size: k - 0.005 } : { over: true }
}

const at = new WeakMap<Element, number>()
function fit(e: HTMLElement, w: number, fs: number): void {
  const em = w / fs
  if (!w || e.dataset.bad !== undefined || e.dataset.tag !== undefined || at.get(e) === em) return
  at.set(e, em)
  const s = e.firstElementChild as HTMLElement
  const box = s.firstElementChild as HTMLElement
  const t = e.dataset.tex!
  const f = fitting(t, em)
  const was = e.dataset.fit ?? ''
  const now = f.rows ? `r${f.rows.rows.length}/${f.rows.pad.toFixed(2)}/${f.rows.rows.join('').length}` : f.size ? 's' : f.over ? 'o' : ''
  box.style.fontSize = f.size ? `${(f.size * 100).toFixed(1)}%` : ''
  if (was === now) return
  if (now) e.dataset.fit = now
  else delete e.dataset.fit
  box.innerHTML = f.rows ? f.rows.rows.map((r, i) => `<span class="tg-tex-r" style="padding-left:${i ? f.rows!.pad.toFixed(3) : 0}em">${r}</span>`).join('') : (tex(t, true) ?? '')
  e.toggleAttribute('data-rows', !!f.rows)
  e.toggleAttribute('data-over', !!f.over)
  for (const k of ['data-l', 'data-r']) e.removeAttribute(k)
  s.onscroll = null
  if (f.over) {
    s.onscroll = () => {
      e.toggleAttribute('data-l', s.scrollLeft > 2)
      e.toggleAttribute('data-r', s.scrollLeft < s.scrollWidth - s.clientWidth - 2)
    }
    e.setAttribute('data-r', '')
  }
  grown(e)
}

const seen = new Set<WeakRef<HTMLElement>>()
const known = new WeakSet<HTMLElement>()
const ro = new ResizeObserver((es) => {
  const todo: [HTMLElement, number, number][] = []
  for (const { target, contentRect } of es) {
    const e = target as HTMLElement
    if (!e.isConnected) continue
    if (!known.has(e)) known.add(e), seen.add(new WeakRef(e))
    todo.push([e, contentRect.width, parseFloat(getComputedStyle(e).fontSize)])
  }
  for (const x of todo) fit(...x)
})
/** A font came later: what was measured before is wrong */
onFace(() => {
  wide.clear()
  for (const r of seen) {
    const e = r.deref()
    if (!e?.isConnected) {
      if (!e) seen.delete(r)
      continue
    }
    at.delete(e)
    ro.unobserve(e)
    ro.observe(e)
  }
})

// —— copying a selection: formulas become LaTeX again, their letters by themselves would be nonsense ——

let copying = false
export function copyAsTex(): void {
  if (copying) return
  copying = true
  document.addEventListener('copy', (ev) => {
    const sel = getSelection()
    if (ev.defaultPrevented || !ev.clipboardData || !sel?.rangeCount || sel.isCollapsed) return
    const r = sel.getRangeAt(0).cloneRange()
    const own = (n: Node): HTMLElement | null => (n.nodeType === 1 ? (n as Element) : n.parentElement)?.closest<HTMLElement>('.tg-tex') ?? null
    const [a, b] = [own(r.startContainer), own(r.endContainer)]
    // A few letters of a single formula: as they are
    if (a && a === b) return
    if (a) r.setStartBefore(a)
    if (b) r.setEndAfter(b)
    const got = r.cloneContents()
    const list = got.querySelectorAll<HTMLElement>('.tg-tex')
    if (!list.length) return
    for (const e of list) {
      const d = e.matches('.tg-tex-d') ? '$$' : '$'
      e.replaceWith(d + texOf(e) + d + (e.dataset.mark ?? ''))
    }
    const box = document.createElement('div')
    box.style.cssText = 'position:fixed;left:-9999px;top:0;width:900px'
    box.append(got)
    document.body.append(box)
    ev.clipboardData.setData('text/plain', box.innerText)
    ev.clipboardData.setData('text/html', box.innerHTML)
    box.remove()
    ev.preventDefault()
  })
}
