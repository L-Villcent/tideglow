// Icons: map-pin, MapPin and map_pin are the same, common other names work as well. Unknown ones are looked up word by word, and end as a small dot
import { h } from 'preact'
import { icons, alias } from 'tideglow-icons'

type Node = string | [string, Record<string, unknown>]
let all: Record<string, Node[]> | undefined, other: Record<string, string>
const kebab = (s: string) => s.trim().replace(/([a-z0-9])([A-Z])/g, '$1-$2').replace(/[_\s]+/g, '-').toLowerCase().replace(/^lucide-|-icon$/g, '')
const DOT: Node[] = [['circle', { cx: 12, cy: 12, r: 3.5, fill: 'currentColor', stroke: 'none' }]]

function find(name: string): Node[] {
  all ??= JSON.parse(icons) as Record<string, Node[]>
  other ??= JSON.parse(alias) as Record<string, string>
  const get = (k: string) => (Object.hasOwn(all!, k) ? all![k] : Object.hasOwn(other, k) ? all![other[k]!] : undefined)
  const k = kebab(name)
  if (get(k)) return get(k)!
  for (const w of k.split('-')) if (w.length > 2 && get(w)) return get(w)!
  return DOT
}
export function iconOf(name: string, size: number, key?: unknown) {
  if (!name) return null
  return h(
    'svg',
    { key: key as string, class: 'tg-ic', 'data-i': name, width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.75, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
    find(name).map((n, i) => (typeof n === 'string' ? h('path', { d: n, key: i }) : h(n[0], { ...n[1], key: i }))),
  )
}
