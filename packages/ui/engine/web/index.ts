import {
  createSession,
  limits,
  type BlockInput,
  type SessionOptions,
  type Choices,
  type View,
} from '../core/index.js'
import { createFrame, type Appearance } from './frame.js'

export { createFrame } from './frame.js'
export type { Appearance } from './frame.js'
export type Options = Appearance &
  Omit<SessionOptions, 'onUpdate'> & {
    onError?: (message: string, id: string) => void
    onPartly?: (message: string, id: string) => void
    onState?: (state: Choices) => void
  }
export function createRenderer(options: Options) {
  const views = new Map<string, View>()
  const frames = new Map<string, ReturnType<typeof createFrame>>()
  let closed = false,
    broken = false
  const session = createSession({
    ...options,
    onUpdate(result) {
      if (closed) return
      if (result.fatal) {
        broken = true
        for (const [id, frame] of frames) frame.update({ id, error: result.fatal })
        options.onError?.(result.fatal, 'message')
        return
      }
      for (const v of result.views) {
        if (v.partly) options.onPartly?.(v.partly, v.id)
        // Nothing new to draw: what is on screen stays
        if (v.partly && !v.tree) continue
        if (!v.pending) views.set(v.id, v)
        frames.get(v.id)?.update(v)
        if (v.error && !v.pending) options.onError?.(v.error, v.id)
      }
      if (result.choices && options.onState) options.onState(result.choices)
    },
  })
  const hosts = new Map<string, HTMLElement>()
  const unlink = (id: string) => {
    frames.get(id)?.dispose()
    frames.delete(id)
    hosts.delete(id)
  }
  return {
    update(blocks: BlockInput[], resolve: (id: string) => HTMLElement | null | undefined) {
      if (closed) return
      const keys = new Set(blocks.map((b) => b.id))
      for (const id of hosts.keys())
        if (!keys.has(id)) {
          unlink(id)
          views.delete(id)
        }
      const ready: BlockInput[] = []
      for (const [i, b] of blocks.entries()) {
        const host = resolve(b.id)
        if (!host) continue
        if (i >= limits.blocks) {
          options.onError?.('limit', b.id)
          continue
        }
        if (hosts.get(b.id) !== host) {
          unlink(b.id)
          hosts.set(b.id, host)
          const frame = createFrame(host, session.dispatch, options, (e) => options.onError?.(e, b.id))
          frames.set(b.id, frame)
          const existing = views.get(b.id)
          if (existing) frame.update(existing)
        }
        if (broken || b.error) frames.get(b.id)?.update({ id: b.id, error: b.error || 'Stopped' })
        ready.push(b)
      }
      session.render(ready)
    },
    appearance(next: Appearance) {
      options = { ...options, ...next }
      for (const frame of frames.values()) frame.appearance(options)
    },
    dispose() {
      closed = true
      views.clear()
      session.dispose()
      for (const id of hosts.keys()) unlink(id)
    },
  }
}

