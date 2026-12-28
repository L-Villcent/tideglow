import { parser } from '@lezer/javascript'
import type { SyntaxNode, Tree } from '@lezer/common'
import { transform } from 'sucrase'
import { limits } from '../core/parse.js'
import { farthest, openAt } from '../../kit/partial.js'

const jsx = parser.configure({ dialect: 'ts jsx' })
const parse = (s: string): Tree => jsx.parse(s)
const HEAD = 'function Answer(){\n'

/** A drawable version of a block. `at` is how much of the author's own text it covers. */
export interface Piece {
  source: string
  at: number
}

/** Blocks may put data first and then start the markup at column 0, without `return`. */
function wrap(code: string): { open: string; close: string; lead: number } {
  const i = openAt(code, parse)
  const open = HEAD + (i < 0 ? code : code.slice(0, i) + 'return <Page>' + code.slice(i))
  return { open, close: (i < 0 ? '' : '</Page>') + '\n}', lead: open.length - code.length }
}

// A comment inside braces leaves an empty error node behind; it does not mean the code is broken.
function harmless(node: SyntaxNode, src: string): boolean {
  if (node.from !== node.to || node.parent?.name !== 'JSXEscape') return false
  const inner = src.slice(node.parent.from + 1, node.parent.to - 1)
  return !inner.replace(/\/\*[\s\S]*?\*\//g, '').trim()
}

function sound(src: string): boolean {
  let ok = true
  parse(src).iterate({
    enter(n) {
      if (n.type.isError && !harmless(n.node, src)) ok = false
      return ok
    },
  })
  return ok
}

/** While a block is still being written: cut after the last finished item and close what is open. */
export function partial(code: string): Piece | undefined {
  const { open: src, lead } = wrap(code)
  if (!src.includes('return')) return
  const hit = farthest(parse(src), src, harmless)
  if (!hit) return
  const source = src.slice(0, hit.cut) + hit.tail + '\n}'
  return sound(source) ? { source, at: hit.cut - lead } : undefined
}

export function whole(code: string): Piece {
  const { open, close } = wrap(code)
  return { source: open + close, at: code.length }
}

export function check(code: string): void {
  if (code.length > limits.characters) throw Error('Block exceeds the source limit')
}
export function compile(source: string) {
  return transform(source, { transforms: ['typescript', 'jsx'], production: true }).code
}
