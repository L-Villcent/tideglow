// Formulas in the ordinary text of an answer. Wraps whatever puts Markdown on the page: takes the formulas out before, puts them in afterwards.
import type { PutText } from '@tideglow/ui'
import { type Cut, cut, indexOf, type Item, MARK } from './cut'
import { copyAsTex, dress, formula } from './element'
import { markAfter } from './scan'
import type { Say } from './words'

/** 'held': a formula at the end is not complete and not shown yet. Call it again, without writing, once the text is complete */
export type PutMath = (el: HTMLElement, markdown: string, writing?: boolean) => 'held' | undefined

const RAW = 'code, pre, textarea, script, style, title'
const keyOf = (tex: string, block: boolean): string => (block ? '1' : '0') + tex

export function withMath(put: PutText, say: () => Say): PutMath {
  return (el, markdown, writing = false) => {
    const c: Cut = cut(markdown, writing)
    // The same formulas are used again. They would be typeset again with every word otherwise, and light that is on its way would start over
    const had = new Map<string, HTMLElement[]>()
    if (c.items.length)
      for (const e of el.querySelectorAll<HTMLElement>('.tg-tex')) {
        const k = keyOf(e.dataset.tex!, e.matches('.tg-tex-d'))
        const l = had.get(k)
        if (l) l.push(e)
        else had.set(k, [e])
      }
    const said = put(el, c.markdown, writing)
    if (c.items.length) {
      dress(el)
      copyAsTex()
      place(el, c.items, (x) => had.get(keyOf(x.tex, x.block))?.shift() ?? formula(x.tex, x.block, say))
    }
    return c.held || said === 'held' ? 'held' : undefined
  }
}

function place(el: HTMLElement, items: readonly Item[], make: (x: Item) => HTMLElement): void {
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
  const list: Text[] = []
  for (let n = walk.nextNode() as Text | null; n; n = walk.nextNode() as Text | null) if (n.data.includes('\uE7A1')) list.push(n)
  const raw = (s: string): string => s.replace(MARK, (all, k: string) => items[indexOf(k)]?.src ?? all)
  let n = 0
  for (const t of list) {
    if (t.parentElement?.closest(RAW)) {
      n += t.data.match(MARK)?.length ?? 0
      t.data = raw(t.data)
      continue
    }
    const out = document.createDocumentFragment()
    let at = 0
    for (const m of t.data.matchAll(MARK)) {
      const x = items[indexOf(m[1]!)]
      if (!x) continue
      n++
      out.append(t.data.slice(at, m.index))
      at = m.index + m[0].length
      const e = make(x)
      if (x.block) {
        if (x.mark) e.dataset.mark = x.mark
        else delete e.dataset.mark
        out.append(e)
        continue
      }
      // Punctuation stays with its formula
      const mark = markAfter(t.data, at)
      if (!mark) {
        out.append(e)
        continue
      }
      const w = document.createElement('span')
      w.className = 'tg-tex-w'
      w.append(e, mark)
      out.append(w)
      at += mark.length
    }
    out.append(t.data.slice(at))
    t.replaceWith(out)
  }
  // The rest is in attributes: addresses of links, names of pictures, anchors made from headings
  if (n < items.length)
    for (const e of el.querySelectorAll('*')) for (const a of e.attributes) if (a.value.includes('\uE7A1') || /%EE%9E%A1/i.test(a.value)) a.value = raw(a.value.replace(/%EE%9E%A1((?:%[0-9A-F]{2}){3})/gi, (all) => decodeURIComponent(all)))
}
