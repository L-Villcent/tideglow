// All messages share one worker. Each still has a QuickJS runtime of its own, with its own memory and time; only the engine is not loaded again.
// The other end is src/pool.ts: after a crash, or when a message comes back into view, it sends `boot` (options, latest code, what was touched) and
// everything is built again.
import { createVM } from '../engine/runtime/vm.js'
import type { BlockInput, Command, Interaction, RuntimeOptions, Update, View } from '../engine/core/types.js'

type VM = Awaited<ReturnType<typeof createVM>>
type RenderCommand = Extract<Command, { type: 'render' }>
interface Boot {
  options: RuntimeOptions
  render: RenderCommand | null
  inputs: Interaction[]
}
interface Message {
  sid: number
  seq?: number
  close?: boolean
  /** Get everything ready, there is nothing to draw yet */
  warm?: boolean
  boot?: Boot
  command?: Command
}

const vms = new Map<number, Promise<VM>>()
/** Finished blocks that ran out of time: the same code is not run a second time (it is sent again with every update while later text is written) */
const slow = new Map<number, Map<string, string>>()
/** Replaying what was touched, and rescuing broken code, may take this long */
const REPLAY_MS = 1200
const SALVAGE_MS = 1000
const SALVAGE_STEPS = 60
/** What the engine says when code ran out of time */
const SLOW = /interrupted/i

const drop = (sid: number) => {
  const v = vms.get(sid)
  vms.delete(sid)
  slow.delete(sid)
  v?.then((x) => { try { x.dispose() } catch {} }, () => {})
}

/** The later result goes on top of the earlier one: one view per block */
function merge(a: Update, b: Update): Update {
  const views = new Map(a.views.map((v) => [v.id, v]))
  for (const v of b.views) {
    const was = views.get(v.id)
    views.set(v.id, v.partly && !v.tree && was?.tree ? { ...v, tree: was.tree } : v)
  }
  return { views: [...views.values()], choices: b.choices ?? a.choices }
}

/**
 * Of broken code that arrives in one go the engine only says that it does not run. Feeding it bit by bit, as if it were being written, keeps the
 * part that works.
 * Once is enough for a syntax error (the engine goes back to the last complete element); errors at run time need many tries; code that never ends is
 * fed until it hangs again.
 */
function salvage(vm: VM, cmd: RenderCommand, out: Update, skip: Set<string>): Update {
  // However many blocks are broken, this is all the time there is
  const end = Date.now() + SALVAGE_MS
  for (const bad of out.views.filter((v) => v.error && !v.tree)) {
    const block = cmd.blocks.find((b) => b.id === bad.id)
    if (!block || block.pending || block.error === 'limit' || skip.has(bad.id) || !block.code) continue
    const hung = SLOW.test(bad.error!)
    const feed = (code: string, pending: boolean, error?: string): View | undefined =>
      vm.update({ type: 'render', blocks: cmd.blocks.map((b): BlockInput => (b.id === bad.id ? { id: b.id, code, pending, ...(error ? { error } : {}) } : b)) }).views.find((v) => v.id === bad.id)
    let kept = hung ? undefined : feed(block.code, true)
    if (!kept?.tree)
      for (let i = 1; i < SALVAGE_STEPS && Date.now() < end; i++) {
        const at = Date.now()
        const v = feed(block.code.slice(0, Math.ceil((block.code.length * i) / SALVAGE_STEPS)), true)
        if (v?.tree) kept = v
        if (hung && Date.now() - at > 300) break
      }
    if (!kept?.tree) continue
    const last = feed(block.code, false, block.error ?? (hung ? 'interrupted' : undefined))
    out = merge(out, { views: [last?.tree ? last : { id: bad.id, tree: kept.tree, partly: last?.partly ?? last?.error ?? bad.error }] })
  }
  return out
}

const draw = (sid: number, vm: VM, cmd: Command): Update => {
  if (cmd.type !== 'render') return vm.update(cmd)
  const known = slow.get(sid) ?? new Map<string, string>()
  slow.set(sid, known)
  const skip = new Set<string>()
  const blocks = cmd.blocks.map((b) => {
    if (b.pending || known.get(b.id) !== b.code) return b
    skip.add(b.id)
    return { ...b, error: 'interrupted' }
  })
  const first = vm.update({ ...cmd, blocks })
  const out = salvage(vm, { ...cmd, blocks }, first, skip)
  for (const v of first.views) {
    const b = blocks.find((x) => x.id === v.id)
    if (b && !b.pending && SLOW.test(v.error ?? v.partly ?? '')) known.set(b.id, b.code)
  }
  return out
}

self.onmessage = async ({ data }: MessageEvent<Message>) => {
  const { sid, seq, close, warm, boot, command } = data
  if (close) return drop(sid)
  if (warm) return void createVM({}).then((vm) => vm.dispose(), () => {})
  try {
    if (boot) {
      drop(sid)
      vms.set(sid, createVM(boot.options))
    }
    const vm = await vms.get(sid)!
    // Say which one is being worked on: if it hangs, the page knows whose it was
    self.postMessage({ sid, seq, began: true })
    let result: Update = { views: [] }
    if (boot?.render) {
      result = draw(sid, vm, boot.render)
      const end = Date.now() + REPLAY_MS
      for (const event of boot.inputs) {
        if (Date.now() > end) break
        result = merge(result, vm.update({ type: 'input', event }))
      }
    }
    if (command) result = merge(result, draw(sid, vm, command))
    self.postMessage({ sid, seq, result })
  } catch (e) {
    drop(sid)
    self.postMessage({ sid, seq, result: { views: [], fatal: String((e as Error)?.message ?? e).slice(0, 200) || 'stopped' } })
  }
}
