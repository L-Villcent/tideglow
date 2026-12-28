// Starts the worker inside a hidden, sandboxed frame. The frame carries its own policy and the worker inherits it:
// it may compile WebAssembly and nothing else. No response headers are needed, so this works on any static host.
import type { WorkerLike } from './pool'

import { frameHTML } from './frame-html.mjs'
export { frameHTML }

export function sandboxWorker(source: string, frameURL?: string): WorkerLike {
  const frame = document.createElement('iframe')
  frame.setAttribute('sandbox', 'allow-scripts')
  frame.setAttribute('aria-hidden', 'true')
  frame.tabIndex = -1
  frame.style.cssText = 'position:absolute;width:0;height:0;border:0;visibility:hidden'
  const { port1, port2 } = new MessageChannel()
  const out: WorkerLike = {
    postMessage: (m) => port1.postMessage(m),
    terminate() {
      port1.close()
      frame.remove()
    },
    onmessage: null,
    onerror: null,
  }
  port1.onmessage = ({ data }) => ('here' in data ? out.onmessage?.({ data }) : 'broken' in data ? out.onerror?.(data.broken) : out.onmessage?.({ data: data.m }))
  frame.addEventListener('load', () => frame.contentWindow?.postMessage(source, '*', [port2]), { once: true })
  if (frameURL) frame.src = frameURL
  else frame.srcdoc = frameHTML(Array.from(crypto.getRandomValues(new Uint8Array(12)), (x) => x.toString(16).padStart(2, '0')).join(''))
  document.body.append(frame)
  return out
}
