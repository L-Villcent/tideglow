// Drawing while the model writes. Everything a component shows (the rows of a plan, the numbers of a chart, options) is written in the attributes of
// one tag, and the engine alone would wait for the end of that tag: nothing for seconds, then all of it. This goes a step further: while a tag is
// unfinished, cut after the last finished piece and close open brackets and tags in order.
// Only for the components in kit/, which cope with missing parts; any other tag waits until it is complete. What got closed here carries `wip`, so
// a component can keep a place for what is still to come.
// There is only one cut and nothing before it changes: the engine recognises a text that goes on by its beginning (see update() in vm.ts).
import type { SyntaxNode, Tree } from '@lezer/common'

declare const __GROW__: string[], __SHELL__: string[]
const GROW = new Set(__GROW__)
/** Containers: drawn as soon as their opening tag is complete, the content follows */
const SHELL = new Set(__SHELL__)
/** Only these come out one by one in arrays. Numbers and words (values, labels of a chart) wait for the whole array, or the scale would keep jumping */
const PIECE = new Set(['ObjectExpression', 'ArrayExpression', 'JSXElement'])

/** What comes next: a finished item is followed by a comma or a closing bracket, otherwise 35 may still become 358 */
const after = (src: string, i: number): string => /\S/.exec(src.slice(i, i + 400))?.[0] ?? ''
const tagName = (src: string, tag: SyntaxNode): string => /^<([\w.-]+)/.exec(src.slice(tag.from, tag.to))?.[1] ?? ''

function done(node: SyntaxNode, src: string): boolean {
  const up = node.parent?.name
  if (up === 'ArrayExpression') return PIECE.has(node.name) && /[,\]]/.test(after(src, node.to))
  if (up === 'ObjectExpression') return node.name === 'Property' && !!node.getChild(':') && /[,}]/.test(after(src, node.to))
  if (node.name !== 'JSXAttribute') return false
  const v = node.lastChild
  if (v?.name === 'JSXAttributeValue') return true
  return v?.name === 'JSXEscape' && v.lastChild?.name === '}'
}

/** How to close everything that is open around this item; null if that is not possible (inside a function or a calculation) */
function closing(node: SyntaxNode, src: string): string | null {
  let tail = ''
  let last = node
  for (let p = node.parent; p; last = p, p = p.parent) {
    switch (p.name) {
      case 'ArrayExpression':
        tail += ']'
        break
      case 'ObjectExpression':
        // Mark the unfinished item of an array; objects elsewhere (style) must not get an extra key
        tail += p.parent?.name === 'ArrayExpression' ? ', wip: 1 }' : ' }'
        break
      case 'JSXEscape':
        tail += '}'
        break
      case 'ParenthesizedExpression':
        tail += ')'
        break
      case 'Property':
      case 'JSXAttribute':
        break
      case 'JSXOpenTag':
      case 'JSXSelfClosingTag':
        if (!GROW.has(tagName(src, p))) return null
        tail += ' wip={1} />'
        break
      case 'JSXElement': {
        // Came out of its own opening tag: closed above already
        if (last.name === 'JSXOpenTag' || last.name === 'JSXSelfClosingTag') break
        const open = p.firstChild
        if (open?.name === 'JSXFragmentTag') tail += '</>'
        else if (open?.name === 'JSXOpenTag') {
          const id = tagName(src, open)
          if (!id) return null
          tail += `</${id}>`
        } else return null
        break
      }
      case 'ReturnStatement':
        return p.parent?.parent?.parent?.name === 'Script' ? tail : null
      default:
        return null
    }
  }
  return null
}

const inStyle = (node: SyntaxNode, src: string): boolean => {
  for (let p: SyntaxNode | null = node; p; p = p.parent) if (p.name === 'JSXAttribute') return /^style\b/.test(src.slice(p.from, p.from + 6))
  return false
}

/** The furthest place that works, and what to put behind it */
export function farthest(tree: Tree, src: string, gap: (n: SyntaxNode, src: string) => boolean): { cut: number; tail: string } | undefined {
  let best: { cut: number; tail: string } | undefined
  let broken = false
  tree.iterate({
    enter(ref) {
      if (ref.type.isError && !gap(ref.node, src)) broken = true
      if (broken || (best && ref.to <= best.cut)) return false
      const node = ref.node
      if (ref.name === 'JSXOpenTag' && node.lastChild?.name === 'JSXEndTag' && SHELL.has(tagName(src, node))) {
        const tail = closing(node.parent!, src)
        if (tail !== null) best = { cut: ref.to, tail: `</${tagName(src, node)}>` + tail }
        return
      }
      const child =
        node.parent?.name === 'JSXElement' &&
        ((ref.name === 'JSXElement' && closed(node)) || (ref.name === 'JSXEscape' && node.lastChild?.name === '}') || (ref.name === 'JSXText' && !!src.slice(ref.from, ref.to).trim()))
      if (!child && !done(node, src)) return
      if (inStyle(node, src)) return
      const tail = closing(node, src)
      if (tail !== null) best = { cut: ref.to, tail }
    },
  })
  return best
}

function closed(node: SyntaxNode): boolean {
  const last = node.lastChild
  return (last?.name === 'JSXCloseTag' && last.lastChild?.name === 'JSXEndTag') || (last?.name === 'JSXSelfClosingTag' && last.lastChild?.name === 'JSXSelfCloseEndTag')
}

/**
 * Blocks without `return`: where does the markup start? Before it come complete statements (data, state), then a line starts with a tag.
 * -1: there is no such line, there is a `return` already, or the tag is in the middle of a statement.
 */
const known = new Map<string, number>()
export function openAt(s: string, parse: (x: string) => Tree): number {
  const first = s.search(/^<(?:[A-Za-z]|>)/m)
  if (first < 0) return -1
  for (const m of s.matchAll(/^<(?:[A-Za-z]|>)/gm)) {
    const head = s.slice(0, m.index)
    if (!head.trim()) return m.index
    let ok = known.get(head)
    if (ok === undefined) {
      ok = 1
      parse(head).iterate({
        enter(n) {
          if (n.type.isError) ok = 0
          // With a `return` at the top level this is ordinary code
          if (n.name === 'ReturnStatement' && n.node.parent?.name === 'Script') ok = -1
        },
      })
      // The parser does not always mind a statement that stops halfway, like `const art =`
      if (ok === 1 && /(?:=>|[=,(\[{:?&|+*]|\b(?:const|let|return))\s*$/.test(head)) ok = 0
      if (known.size > 200) known.clear()
      known.set(head, ok)
    }
    if (ok === 1) return m.index
    if (ok === -1) return -1
  }
  return -1
}
