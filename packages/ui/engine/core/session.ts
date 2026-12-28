import type { BlockInput, Command, Interaction, Request, SessionOptions, Transport } from './types.js'
import { limits } from './parse.js'

// A session owns exactly one assistant message. Only adjacent redraws and
// positions for the same continuous control may overwrite pending work.
export function createSession(config: SessionOptions) {
  let channel: Transport | undefined,
    seq = 0,
    active = 0,
    disposed = false,
    timer: ReturnType<typeof setTimeout>
  const queue: Command[] = []
  const dispose = () => {
    disposed = true
    clearTimeout(timer)
    queue.length = 0
    channel?.close()
  }
  const fail = () => {
    if (disposed) return
    dispose()
    config.onUpdate({ views: [], fatal: 'Runtime unavailable or timed out' })
  }
  const pump = () => {
    if (disposed || active || !queue.length) return
    try {
      if (!channel) {
        channel = config.transport()
        channel.listen(({ seq, result }) => {
          if (disposed || active !== seq) return
          clearTimeout(timer)
          active = 0
          if (result.fatal) return fail()
          config.onUpdate(result)
          pump()
        }, fail)
      }
      const request: Request = { seq: ++seq, command: queue.shift()! }
      if (seq === 1) {
        const { initialState, components, locale, words } = config
        request.options = {
          initialState,
          components,
          locale,
          words,
          reducedMotion:
            config.reducedMotion ?? globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
        }
      }
      active = seq
      timer = setTimeout(fail, 40000)
      channel.send(request)
    } catch {
      fail()
    }
  }
  function push(next: Command) {
    if (disposed) return
    const last = queue.at(-1)
    if (
      (last?.type === 'render' && next.type === 'render') ||
      (next.type === 'input' &&
        next.event.continuous &&
        last?.type === 'input' &&
        last.event.handler === next.event.handler)
    )
      queue.pop()
    if (queue.length >= 128) return fail()
    queue.push(next)
    pump()
  }
  return {
    render(blocks: BlockInput[]) {
      if (!channel && !blocks.length) return
      push({
        type: 'render',
        blocks: blocks
          .slice(0, limits.blocks)
          .map(({ id, code, pending, error }) => ({
            id,
            code: code.slice(0, limits.characters + 1),
            pending,
            error,
          })),
      })
    },
    dispatch(event: Interaction) {
      push({ type: 'input', event })
    },
    dispose,
  }
}
