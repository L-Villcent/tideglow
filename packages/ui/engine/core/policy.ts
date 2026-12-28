import { limits } from './parse.js'
import type { Tree, ElementNode } from './types.js'

const words = (s: string) => new Set(s.split(' '))
const tags = words(
  'div article main aside section header footer span h1 h2 h3 h4 h5 h6 p code pre em i b u del sub sup small strong blockquote hr figure figcaption time dl dd dt br ul ol li table tbody thead tfoot tr th td caption button label input select option textarea fieldset legend details summary progress meter output img svg g path circle ellipse line rect polygon polyline text tspan defs title linearGradient radialGradient stop mask clipPath pattern animate animateTransform ob-icon s kbd mark abbr cite q marker filter feGaussianBlur feDropShadow feOffset feMerge feMergeNode feFlood feComposite feBlend feColorMatrix',
)
// Not known, and what is inside is no text for a reader either
const drop = /^(?:script|style|template|iframe|object|embed|link|meta|base|noscript|audio|video|canvas|foreignObject|image|use|symbol|metadata|fe[A-Z]\w*)$/i
const attrs = words(
  'id className title role tabIndex value name type checked defaultChecked maxLength defaultValue disabled readOnly min max step rows cols colSpan rowSpan placeholder htmlFor multiple open alt width height x y cx cy r rx ry dx dy x1 y1 x2 y2 d points pathLength opacity stroke fill strokeWidth strokeOpacity fillOpacity strokeDasharray strokeDashoffset strokeLinecap strokeLinejoin strokeMiterlimit fillRule clipRule clipPath mask transform textAnchor dominantBaseline fontFamily fontSize fontWeight viewBox offset gradientUnits gradientTransform stopColor stopOpacity preserveAspectRatio patternUnits vectorEffect paintOrder filter stdDeviation in in2 result operator mode k1 k2 k3 k4 floodColor floodOpacity filterUnits primitiveUnits clipPathUnits maskUnits maskContentUnits patternContentUnits patternTransform spreadMethod fx fy markerWidth markerHeight markerUnits markerStart markerMid markerEnd refX refY orient',
)
const events = words(
  'onClick onInput onChange onFocus onBlur onKeyDown onKeyUp onPointerDown onPointerMove onPointerUp onPointerLeave onPointerCancel onMouseEnter onMouseLeave',
)
const style = words(
  'display top left right bottom flex flexWrap flexDirection flexGrow flexBasis flexShrink alignContent justifyContent alignItems alignSelf gridTemplateColumns gridTemplateRows gridColumn gridRow placeItems order gap columnGap rowGap padding paddingInline paddingBlock paddingLeft paddingRight paddingTop paddingBottom margin marginInline marginBlock marginLeft marginRight marginTop marginBottom textAlign textDecoration textTransform textWrap overflowWrap whiteSpace fontSize fontWeight letterSpacing lineHeight fontVariantNumeric border borderColor borderStyle borderWidth borderTop borderLeft borderRight borderBottom borderRadius color background backgroundColor boxShadow opacity transform transformOrigin transition aspectRatio minWidth maxWidth width height minHeight maxHeight overflow overflowX overflowY objectFit cursor touchAction userSelect --ui-gap --filled --type --half --v',
)
const controls = words('text number range checkbox radio date time color button')
const animation = words('begin dur repeatCount values keyTimes keySplines calcMode from to')
const scalar = (x: unknown) =>
  typeof x === 'string' || (typeof x === 'number' && Number.isFinite(x)) || typeof x === 'boolean'
const clean = (v: unknown) =>
  scalar(v) &&
  !/[\\;{}@]|\/\*|url\s*\(|(?:image|image-set|paint|element|src|expression)\s*\(|[0-9](?:[dls]?v[hbi]|[dls]?vmax|cq[hb]|cqmax)\b/i.test(
    String(v),
  )

export function safeAttrs(tag: string, input: Record<string, unknown>) {
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(input)) {
    if (key === 'style' && value && typeof value === 'object') {
      out.style = Object.fromEntries(Object.entries(value).filter(([k, v]) => style.has(k) && clean(v)))
    } else if (
      key === 'src' &&
      tag === 'img' &&
      typeof value === 'string' &&
      /^data:image\/(png|webp|jpeg|gif);base64,[\w+/=]+$/i.test(value)
    ) {
      out.src = value
    } else if (
      key === 'attributeName' &&
      /^(?:transform|opacity|cx|cy|x|y|r|d|stroke-dashoffset)$/.test(String(value)) &&
      typeof value === 'string'
    ) {
      out[key] = value
    } else if (
      (tag === 'animate' || tag === 'animateTransform') &&
      animation.has(key) &&
      scalar(value) &&
      /^[\d+\-. ;,a-zA-Z%]+$/.test(String(value))
    ) {
      out[key] = String(value)
    } else if (tag === 'feColorMatrix' && (key === 'values' || key === 'type') && /^[\w\s,.+-]{1,400}$/.test(String(value))) {
      out[key] = String(value)
    } else if ((attrs.has(key) || /^(aria|data)-[a-z-]{1,50}$/.test(key)) && scalar(value)) {
      if (
        ['stroke', 'fill', 'mask', 'clipPath', 'filter', 'markerStart', 'markerMid', 'markerEnd'].includes(key) &&
        !clean(value) &&
        !/^url\(#[\w-]+\)$/.test(String(value))
      )
        continue
      out[key] = value
    }
  }
  if (tag === 'input') {
    if (!controls.has(String(out.type))) out.type = 'text'
    out.autoComplete = 'off'
  }
  if (tag === 'button') out.type = 'button'
  return out
}

// Treat the VM output as untrusted even though the guest SDK built it.
export function validateTree(value: unknown): Tree {
  let count = 0
  function visit(item: unknown, depth: number): Tree {
    if (++count > limits.nodes * 2 || depth > limits.depth) throw Error('View too complex')
    if (typeof item === 'string' || item === null) return item
    if (Array.isArray(item)) return item.map((x) => visit(x, depth + 1))
    if (!item || typeof item !== 'object') throw Error('Expected an element')
    const node = item as ElementNode
    if (typeof node.tag !== 'string' || !Array.isArray(node.children) || typeof node.key !== 'string')
      throw Error('Unsupported element')
    // One element that is not on the list costs only itself, not the whole interface
    if (!tags.has(node.tag)) return drop.test(node.tag) ? null : node.children.map((x) => visit(x, depth + 1))
    const handlers = Object.fromEntries(
      Object.entries(node.events).filter(([k, v]) => events.has(k) && typeof v === 'string'),
    )
    return {
      tag: node.tag,
      key: node.key,
      attrs: safeAttrs(node.tag, node.attrs),
      events: handlers,
      children: node.children.map((x) => visit(x, depth + 1)),
    }
  }
  return visit(value, 0)
}
