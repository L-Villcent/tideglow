// Which ground does something bring along? A model may lay its own dark or light colour under a part of the interface, whatever the theme is.
// Words, lines and charts on it have to be read against that colour. This looks at the colours that are written there and says dark or light.
type Node = string | null | undefined | Node[] | { tag: string; attrs: Record<string, unknown>; children: Node[] }
export type Ground = 'dark' | 'light'

let pen: CanvasRenderingContext2D | null = null
const known = new Map<string, readonly [number, number, number, number] | null>()
/** Any CSS colour as red, green, blue, alpha (0–1); null if it is none */
export function rgba(color: string): readonly [number, number, number, number] | null {
  let c = known.get(color)
  if (c !== undefined) return c
  c = null
  if (CSS.supports('color', color) && !/^(?:inherit|initial|unset|revert.*|currentcolor)$/i.test(color)) {
    pen ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true })
    if (pen) {
      pen.clearRect(0, 0, 1, 1)
      pen.fillStyle = color
      pen.fillRect(0, 0, 1, 1)
      const [r, g, b, a] = pen.getImageData(0, 0, 1, 1).data
      c = [r! / 255, g! / 255, b! / 255, a! / 255]
    }
  }
  if (known.size > 500) known.clear()
  known.set(color, c)
  return c
}
const light = ([r, g, b]: readonly number[]): number => 0.2126 * r! + 0.7152 * g! + 0.0722 * b!

/** A colour, or the colours of a gradient. Colours of the theme (`var(…)`) follow the theme anyway */
function side(value: unknown): Ground | undefined {
  if (typeof value !== 'string' || !value || value.includes('var(')) return
  const seen = (value.match(/#[\da-f]{3,8}\b|\b(?:rgb|hsl|hwb|lab|lch|oklab|oklch|color)a?\([^()]*\)|\b[a-z]{3,}\b/gi) ?? []).map(rgba).filter((c) => c !== null)
  if (!seen.length || seen.some((c) => c[3] < 0.6)) return
  return seen.reduce((sum, c) => sum + light(c), 0) / seen.length < 0.45 ? 'dark' : 'light'
}

/** The ground this element lays: its background, or in a drawing a first shape that fills all of it */
export function groundOf(tag: string, attrs: Record<string, unknown>, children: readonly Node[]): Ground | undefined {
  const style = attrs.style as Record<string, unknown> | undefined
  const own = side(style?.background) ?? side(style?.backgroundColor)
  if (own || tag !== 'svg') return own
  let first = children.flat(9).find((x) => x && typeof x === 'object')
  while (first && typeof first === 'object' && !Array.isArray(first) && first.tag === 'g') first = first.children.flat(9).find((x) => x && typeof x === 'object')
  if (!first || typeof first !== 'object' || Array.isArray(first) || first.tag !== 'rect') return
  const [, , w = 0, h = 0] = String(attrs.viewBox ?? '').split(/[\s,]+/).map(Number)
  const all = (v: unknown, n: number) => v === '100%' || (n > 0 && Number(v) >= n * 0.96)
  return all(first.attrs.width, w) && all(first.attrs.height, h) ? side(first.attrs.fill) : undefined
}
