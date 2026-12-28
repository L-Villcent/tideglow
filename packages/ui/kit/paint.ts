// Two small things before a tree goes on the page
import { h, type ComponentChildren } from 'preact'

type Tree = string | null | undefined | Tree[] | { tag: string; attrs: Record<string, unknown>; children: Tree[] }

/** Drawings fill the width, and with a small canvas their words would grow huge. This works out a height limit from the type size in the drawing, so
 *  words end up at about 17 pixels at most. Not for the drawings of our own components (tg-), nor for those that are drawn on */
export function fit(svg: Exclude<Tree, string | null | undefined | Tree[]>): number {
  const a = svg.attrs, cls = String(a.className ?? a.class ?? '')
  if (/\btg-/.test(cls) || a['data-drag']) return 0
  const [, , w = 0, tall = 0] = String(a.viewBox ?? '').split(/[\s,]+/).map(Number)
  if (!(w > 0) || !(tall > 0)) return 0
  const sizes: number[] = []
  const walk = (t: Tree, size: number) => {
    if (!t) return
    if (typeof t === 'string') return void (t.trim() && sizes.push(size))
    if (Array.isArray(t)) return t.forEach((x) => walk(x, size))
    const own = parseFloat(String(t.attrs.fontSize ?? (t.attrs.style as { fontSize?: string } | undefined)?.fontSize ?? ''))
    t.children.forEach((x) => walk(x, own > 0 ? own : size))
  }
  walk(svg.children, 16)
  sizes.sort((x, y) => x - y)
  const zoom = sizes.length ? Math.min(3, Math.max(1.1, 17 / sizes[sizes.length >> 1]!)) : 3
  return Math.round(Math.min(tall * zoom, Math.max(tall, 480)))
}

const RICH = /```(?:\w*\n)?([\s\S]+?)```|`([^`\n]+)`|(?<![\w)*])\*\*(?=\S)([^*\n]*?[^*\s])\*\*(?!\*)/g
const RAW = new Set(['code', 'pre', 'text', 'tspan', 'title', 'option', 'textarea', 'style'])
/** Words in attributes often carry Markdown marks as well */
export function inline(s: string, tag: string): ComponentChildren {
  if (RAW.has(tag) || !/`|\*\*/.test(s)) return s
  const out: ComponentChildren[] = []
  let at = 0
  for (const m of s.matchAll(RICH)) {
    if (m.index > at) out.push(s.slice(at, m.index))
    out.push(m[1] != null ? h('code', { class: 'tg-pre', key: m.index }, m[1].trimEnd()) : m[2] != null ? h('code', { key: m.index }, m[2]) : h('b', { key: m.index }, m[3]))
    at = m.index + m[0].length
  }
  if (!out.length) return s
  if (at < s.length) out.push(s.slice(at))
  return out
}
