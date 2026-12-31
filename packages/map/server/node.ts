// For Express, and for node:http: app.post('/map', node(server)), createServer(node(server))
import type { MapServer } from './index'

// Only what is used of IncomingMessage and ServerResponse, so nobody needs @types/node
interface Req {
  method?: string
  /** From a body parser, if there is one */
  body?: unknown
  readableEnded?: boolean
  destroyed?: boolean
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  on(event: string, f: (...a: any[]) => void): unknown
}
interface Res {
  statusCode: number
  setHeader(name: string, value: string): unknown
  end(body?: string): unknown
}
/** The server says no from 20 KB, so there is no need to keep more */
const ENOUGH = 21 << 10

function read(req: Req): Promise<Uint8Array<ArrayBuffer>> {
  return new Promise((done) => {
    const all = new Uint8Array(ENOUGH)
    let size = 0
    const end = () => done(all.slice(0, size))
    // What comes after that is still taken in and thrown away, or the answer would not get through
    req.on('data', (c: Uint8Array | string) => {
      if (size === ENOUGH) return
      const b = typeof c === 'string' ? new TextEncoder().encode(c) : c
      all.set(b.subarray(0, ENOUGH - size), size)
      size = Math.min(ENOUGH, size + b.length)
      if (size === ENOUGH) end()
    })
    for (const event of ['end', 'error', 'close']) req.on(event, end)
  })
}
function parsed(b: unknown): b is string | object {
  // Express puts {} there when its parser did not feel responsible
  return typeof b === 'string' || (typeof b === 'object' && b !== null && Object.keys(b).length > 0)
}

export function node(server: MapServer): (req: Req, res: Res) => Promise<void> {
  return async (req, res) => {
    const { method = 'GET', body: b } = req
    let body: string | Uint8Array<ArrayBuffer> | undefined
    if (method === 'POST') {
      if (parsed(b)) body = typeof b === 'string' ? b : b instanceof Uint8Array ? new Uint8Array(b) : JSON.stringify(b)
      else body = req.readableEnded || req.destroyed ? '' : await read(req)
    }
    const r = await server(new Request('http://localhost/', { method: method === 'POST' ? 'POST' : 'GET', body }))
    res.statusCode = r.status
    r.headers.forEach((v, k) => res.setHeader(k, v))
    res.end(await r.text())
  }
}
