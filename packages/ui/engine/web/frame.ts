import { h, render, type ComponentChildren } from 'preact'
import { iconOf } from '../../kit/icons.js'
import { groundOf } from '../../kit/ground.js'
import { fit, inline } from '../../kit/paint.js'
import type { Interaction, Tree, View } from '../core/index.js'
import { validateTree } from '../core/policy.js'
declare const __FRAME_CSS__: string

export type Appearance = {
  theme?: 'light' | 'dark'
  locale?: string
  /** Colours and fonts, see src/theme.ts */
  css?: string
  title?: string
}
const markup = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; form-action 'none'; base-uri 'none'"><style>${__FRAME_CSS__}</style><style id="ob-theme"></style></head><body><div id="ob-root"></div></body></html>`
const voids = new Set(['input', 'img', 'br', 'hr', 'textarea'])
const dash =
  /^(?:stroke[A-Z]|fill[A-Z]|clip[A-Z]|font[A-Z]|textAnchor|dominantBaseline|stop[A-Z]|flood[A-Z]|marker(?:Start|Mid|End)$|vectorEffect|paintOrder)/

function element(tree: Tree, dispatch: (e: Interaction) => void): ComponentChildren {
  if (!tree || typeof tree === 'string') return tree
  if (Array.isArray(tree)) return tree.map((n) => element(n, dispatch))
  const { attrs, tag, events, key } = tree
  if (tag === 'ob-icon') {
    return iconOf(String(attrs.name), Math.min(48, Math.max(10, Number(attrs.width) || 16)), key)
  }
  if (tag === 'img' && !attrs.src) return String(attrs.alt || '')
  const props: Record<string, unknown> = { key }
  const tall = tag === 'svg' ? fit(tree) : 0
  for (const [k, v] of Object.entries(attrs)) {
    const name =
      tag === 'svg' ||
      tag === 'text' ||
      tag === 'tspan' ||
      ['g', 'path', 'rect', 'line', 'polyline', 'polygon', 'stop', 'circle', 'ellipse', 'feFlood', 'feDropShadow'].includes(tag)
        ? k === 'className'
          ? 'class'
          : dash.test(k)
            ? k.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase())
            : k
        : k
    props[name] = v
  }
  if (tall) props.style = { ...(attrs.style as object), maxHeight: tall + 'px' }
  const ground = groundOf(tag, attrs, tree.children)
  if (ground) props['data-ground'] = ground
  for (const [type, handler] of Object.entries(events)) {
    // Range and text edits should be reported on input, before blur.
    const event =
      type === 'onChange' && tag !== 'select' && !['radio', 'checkbox'].includes(String(attrs.type))
        ? 'onInput'
        : type
    props[event] = (e: Event) => {
      const target = e.currentTarget as HTMLInputElement
      const pointer = e as PointerEvent
      if (type === 'onPointerMove' && attrs['data-drag'] && !pointer.buttons) return
      if (type === 'onPointerDown' && attrs['data-drag'] && pointer.isTrusted)
        target.setPointerCapture(pointer.pointerId)
      const rect = target.getBoundingClientRect()
      const value = target.value
      const input = {
        value: typeof value === 'string' ? value.slice(0, 32000) : '',
        checked: !!target.checked,
        valueAsNumber: target.valueAsNumber,
      }
      dispatch({
        handler,
        continuous: attrs.type === 'range' || type === 'onPointerMove',
        payload: {
          target: input,
          key: (e as KeyboardEvent).key,
          buttons: pointer.buttons,
          width: rect.width,
          height: rect.height,
          offsetX: pointer.clientX - rect.left,
          offsetY: pointer.clientY - rect.top,
        },
      })
    }
  }
  return h(tag, props, voids.has(tag) ? undefined : tree.children.map((n) => (typeof n === 'string' ? inline(n, tag) : element(n, dispatch))))
}

export function createFrame(
  container: HTMLElement,
  dispatch: (e: Interaction) => void,
  options: Appearance = {},
  report?: (message: string) => void,
) {
  const doc = container.ownerDocument
  const frame = doc.createElement('iframe')
  const reduce = matchMedia('(prefers-reduced-motion: reduce)')
  let root: HTMLElement | undefined,
    view: View | undefined,
    observer: ResizeObserver | undefined,
    active = true,
    visible = true
  frame.setAttribute('sandbox', 'allow-same-origin')
  frame.referrerPolicy = 'no-referrer'
  frame.style.cssText =
    'display:block;width:100%;height:0;min-width:0;max-width:none;border:none;background:transparent'
  frame.scrolling = 'no'
  function fit() {
    if (!root) return
    const size = Math.min(12000, Math.ceil(root.getBoundingClientRect().height))
    if (frame.style.height !== size + 'px') frame.style.height = size + 'px'
  }
  function motion() {
    root?.querySelectorAll('svg.ui-scene').forEach((s) => {
      const svg = s as SVGSVGElement
      if (
        !visible ||
        doc.hidden ||
        svg.dataset.playing === 'false' ||
        (reduce.matches && svg.dataset.playing !== 'true')
      )
        svg.pauseAnimations?.()
      else svg.unpauseAnimations?.()
    })
  }
  function appearance() {
    frame.title = options.title ?? 'Interactive answer'
    // Where page and frame disagree about this, browsers put an opaque ground behind the frame
    frame.style.colorScheme = options.theme ?? 'light'
    if (!root) return
    const page = root.ownerDocument
    page.documentElement.lang = options.locale || 'en'
    page.documentElement.dataset.theme = options.theme ?? 'light'
    page.getElementById('ob-theme')!.textContent = options.css ?? ''
  }
  function paint() {
    if (!root || !view) return
    try {
      if (view.error || !view.tree) throw Error('empty')
      render(element(validateTree(view.tree), dispatch), root)
      motion()
    } catch (e) {
      if (!view.error) report?.(e instanceof Error ? e.message : 'Could not render view')
      render(null, root)
    }
    fit()
  }
  const visibility = new IntersectionObserver(([v]) => {
    visible = !!v?.isIntersecting
    motion()
  })
  frame.onload = () => {
    if (!active) return
    root = frame.contentDocument?.getElementById('ob-root') ?? undefined
    if (!root) {
      report?.('The host blocked the answer frame')
      return
    }
    observer?.disconnect()
    observer = new ResizeObserver(fit)
    observer.observe(root)
    visibility.observe(frame)
    appearance()
    paint()
  }
  appearance()
  reduce.addEventListener('change', motion)
  doc.addEventListener('visibilitychange', motion)
  frame.srcdoc = markup
  container.replaceChildren(frame)
  return {
    update(next: View) {
      if (next.pending) return
      view = next
      paint()
    },
    appearance(o: Appearance) {
      options = o
      appearance()
      fit()
    },
    dispose() {
      active = false
      observer?.disconnect()
      visibility.disconnect()
      reduce.removeEventListener('change', motion)
      doc.removeEventListener('visibilitychange', motion)
      if (root) render(null, root)
      frame.remove()
    },
  }
}
