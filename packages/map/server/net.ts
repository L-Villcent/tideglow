// Requests to the services: size, time and pace are limited. No error says what was asked for, only which service failed and how.

/** Not now: may be asked for again, after `wait` ms */
export class Later extends Error {
  constructor(message: string, readonly wait = 0) {
    super(message)
  }
}
/** AMap cannot be used at the moment. An empty message: nothing new about that */
export class Gone extends Error {}

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))
/** What comes of p, or `instead()` when it takes longer. p goes on */
export async function within<T, U>(p: Promise<T>, ms: number, instead: () => U): Promise<T | U> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([p, new Promise<U>((ok, no) => {
      timer = setTimeout(() => {
        try {
          ok(instead())
        } catch (e) {
          no(e)
        }
      }, ms)
    })])
  } finally {
    clearTimeout(timer)
  }
}

/** Everything in a stream, or null as soon as it is more than `max` bytes */
export async function readAll(body: ReadableStream<Uint8Array> | null, max: number): Promise<Uint8Array<ArrayBuffer> | null> {
  const parts: Uint8Array[] = []
  let size = 0
  const reader = body?.getReader()
  for (;;) {
    const r = await reader?.read()
    if (!r || r.done) break
    size += r.value.length
    if (size > max) {
      reader!.cancel().catch(() => {})
      return null
    }
    parts.push(r.value)
  }
  const all = new Uint8Array(size)
  let at = 0
  for (const p of parts) {
    all.set(p, at)
    at += p.length
  }
  return all
}

export interface GetOptions {
  /** For errors: 'OpenStreetMap' */
  who: string
  agent?: string
  accept?: string
  /** Bytes */
  max: number
  ms?: number
}
/** The body, or null for 204, 400 and 404. Anything else is thrown as Later */
export async function get(url: string, { who, agent, accept = 'application/json', max, ms = 15_000 }: GetOptions): Promise<Uint8Array<ArrayBuffer> | null> {
  let r: Response
  let body: Uint8Array<ArrayBuffer> | null = null
  try {
    // No redirects: only the hosts that were named are asked, a 3xx is an error like any other
    r = await fetch(url, { headers: { Accept: accept, ...(agent && { 'User-Agent': agent }) }, redirect: 'manual', signal: AbortSignal.timeout(ms) })
    if (r.status === 200) body = await readAll(r.body, max)
    else r.body?.cancel().catch(() => {})
  } catch {
    // The original error may contain the address, and that a key
    throw new Later(`${who} did not answer`)
  }
  if (r.status === 200) {
    if (!body) throw new Later(`${who} sent too much`)
    return body
  }
  if (r.status === 429 || r.status === 503) throw new Later(`${who} is busy (${r.status})`, Math.min(Math.max(Number(r.headers.get('retry-after')) || 5, 5), 3600) * 1000)
  // Most likely blocked: no more knocking for a while
  if (r.status === 403) throw new Later(`${who} refuses us (403)`, 600_000)
  if (![204, 400, 404].includes(r.status)) throw new Later(`${who} answered ${r.status}`)
  return null
}
export function parse(body: Uint8Array, who: string): unknown {
  try {
    return JSON.parse(new TextDecoder().decode(body))
  } catch {
    throw new Later(`${who} sent something that is no JSON`)
  }
}

const WAITING_MAX = 240
/** When a service wants more than this, nobody waits in the queue for it */
const HOLD_MAX = 15_000
interface Queue {
  tail: Promise<unknown>
  waiting: number
  /** Start of the last request */
  last: number
  /** The service wants to be left alone until then */
  until: number
}
/** One queue for each host, for everything in this process: the public services count by app, not by instance */
const queues = new Map<string, Queue>()
/** One at a time, and at least `gapMs` from start to start */
export function turn<T>(url: string, gapMs: number, f: () => Promise<T>): Promise<T> {
  const { host } = new URL(url)
  let q = queues.get(host)
  if (!q) queues.set(host, (q = { tail: Promise.resolve(), waiting: 0, last: -Infinity, until: 0 }))
  const { tail } = q
  const my = q
  if (my.waiting >= WAITING_MAX) return Promise.reject(new Later('Too many are waiting', 20_000))
  my.waiting++
  const mine = tail.then(async () => {
    my.waiting--
    const held = my.until - Date.now()
    if (held > HOLD_MAX) throw new Later('The service wants a break', held)
    const ms = Math.max(Math.min(my.last + gapMs - Date.now(), gapMs), held)
    if (ms > 0) await sleep(ms)
    my.last = Date.now()
    try {
      return await f()
    } catch (e) {
      if (e instanceof Later && e.wait > 0) my.until = Math.max(my.until, Date.now() + e.wait)
      throw e
    }
  })
  my.tail = mine.catch(() => {})
  return mine
}
