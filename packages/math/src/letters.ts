// Every letter of a formula: what it is and where. Which letters of two formulas belong together, and how they move from one to the other.

export interface Leaf {
  ch: string
  el: HTMLElement
  x: number
  y: number
  w: number
  h: number
}

export function leaves(root: Element): Leaf[] {
  const out: Leaf[] = []
  const r = document.createRange()
  for (const h of root.querySelectorAll('.katex-html')) {
    const w = document.createTreeWalker(h, NodeFilter.SHOW_TEXT)
    for (let n = w.nextNode() as Text | null; n; n = w.nextNode() as Text | null)
      for (let i = 0; i < n.length; i++) {
        const ch = n.data[i]!
        if (/[\s\u200b\u00a0]/.test(ch)) continue
        r.setStart(n, i)
        r.setEnd(n, i + 1)
        const b = r.getBoundingClientRect()
        if (b.width) out.push({ ch, el: n.parentElement!, x: b.left, y: b.top, w: b.width, h: b.height })
        if (out.length >= 600) return out
      }
  }
  return out
}

export interface Match {
  /** Which old letter the new one at j comes from; -1: it was not there before */
  to: number[]
  /** Not in the same order: moved to the other side */
  moved: Set<number>
  gone: number[]
}
/** First those in the same order, then the same letter for each of the rest */
export function match(a: readonly { ch: string; x: number }[], b: readonly { ch: string; x: number }[]): Match {
  const A = a.length
  const B = b.length
  const L = Array.from({ length: A + 1 }, () => new Uint16Array(B + 1))
  const to = new Array<number>(B).fill(-1)
  const used = new Set<number>()
  const moved = new Set<number>()
  for (let i = A - 1; i >= 0; i--) for (let j = B - 1; j >= 0; j--) L[i]![j] = a[i]!.ch === b[j]!.ch ? L[i + 1]![j + 1]! + 1 : Math.max(L[i + 1]![j]!, L[i]![j + 1]!)
  for (let i = 0, j = 0; i < A && j < B; )
    if (a[i]!.ch === b[j]!.ch) (to[j] = i), used.add(i), i++, j++
    else if (L[i + 1]![j]! >= L[i]![j + 1]!) i++
    else j++
  for (let j = 0; j < B; j++) {
    if (to[j]! >= 0) continue
    let best = -1
    for (let i = 0; i < A; i++) if (!used.has(i) && a[i]!.ch === b[j]!.ch && (best < 0 || Math.abs(a[i]!.x - b[j]!.x) < Math.abs(a[best]!.x - b[j]!.x))) best = i
    if (best >= 0) (to[j] = best), used.add(best), moved.add(j)
  }
  return { to, moved, gone: a.flatMap((_, i) => (used.has(i) ? [] : [i])) }
}

const E = 'cubic-bezier(.45,.05,.15,1)'
const OUT = 'cubic-bezier(.3,.7,.2,1)'
/** from: where the letters were, by leaves(); target has its new content already; layer: positioned, holds the letters on their way.
 * stay: the old formula remains (the line above); bar: when lines of fractions and roots appear, as a part of the whole time */
export async function fly(from: readonly Leaf[], target: HTMLElement, layer: HTMLElement, { ms = 760, stay = false, bar = 0.4 } = {}): Promise<void> {
  const to = leaves(target)
  const m = match(from, to)
  const o = layer.getBoundingClientRect()
  const box = document.createElement('div')
  box.className = 'fly'
  box.setAttribute('aria-hidden', 'true')
  target.dataset.hold = ''
  const mk = (q: Leaf): HTMLElement => {
    const s = getComputedStyle(q.el)
    const c = document.createElement('span')
    c.textContent = q.ch
    c.style.cssText = `left:${q.x - o.left}px;top:${q.y - o.top}px;font:${s.fontStyle} ${s.fontWeight} ${s.fontSize}/normal ${s.fontFamily}`
    box.append(c)
    return c
  }
  const news = to.map(mk)
  const gone = stay ? [] : m.gone.map((i) => from[i]!)
  const olds = gone.map(mk)
  layer.append(box)
  const r = document.createRange()
  const fix = [...to.map((q, i) => [q, news[i]!] as const), ...gone.map((q, i) => [q, olds[i]!] as const)].map(([q, c]) => {
    r.selectNodeContents(c)
    const b = r.getBoundingClientRect()
    return [c, q.x - b.left, q.y - b.top] as const
  })
  for (const [c, x, y] of fix) (c.style.marginLeft = `${x}px`), (c.style.marginTop = `${y}px`)
  const all: Animation[] = []
  to.forEach((q, j) => {
    const i = m.to[j]!
    const c = news[j]!
    if (i < 0) return void all.push(c.animate([{ opacity: 0, transform: `translate(${q.w * 0.2}px,${q.h * 0.16}px) scale(.6)` }, { opacity: 1, transform: 'none' }], { duration: ms * 0.5, delay: ms * 0.52, easing: OUT, fill: 'both' }))
    const p = from[i]!
    const [dx, dy, k] = [p.x - q.x, p.y - q.y, p.h / q.h]
    // Moved to the other side: around the others, not through them
    const up = m.moved.has(j) ? -Math.min(26, 8 + Math.abs(dx) * 0.12) : 0
    all.push(c.animate([{ transform: `translate(${dx}px,${dy}px) scale(${k})` }, ...(up ? [{ transform: `translate(${dx * 0.5}px,${dy * 0.5 + up}px) scale(${(k + 1) / 2})`, offset: 0.5 }] : []), { transform: 'none' }], { duration: ms, easing: E, fill: 'both' }))
    if (up && q.ch !== '=') c.dataset.mv = ''
  })
  for (const c of olds) all.push(c.animate([{ opacity: 1 }, { opacity: 0, transform: 'scale(.7)' }], { duration: ms * 0.34, fill: 'both' }))
  for (const s of target.querySelectorAll('.frac-line,.sqrt svg,.delimsizing svg'))
    s.animate([{ opacity: 0, transform: 'scaleX(.2)' }, { opacity: 1, transform: 'none' }], { duration: ms * Math.min(0.5, 1 - bar), delay: ms * bar, easing: OUT, fill: 'backwards' })
  await Promise.allSettled(all.map((a) => a.finished))
  delete target.dataset.hold
  box.remove()
}
