// Timers inside an interface. The time lives here, so it goes on while the frame is gone; the frame only shows it.
export interface Clock {
  total: number
  /** Seconds left while it stands */
  left: number
  /** Running: when it ends */
  end: number | null
  /** Label and id: when these change it is another timer */
  name: string
}
const faces = new WeakMap<Clock, HTMLElement>()
const going = new Map<Clock, (label: string) => void>()
let beat: ReturnType<typeof setInterval> | undefined

const clocks = (doc: Document) => [...doc.querySelectorAll<HTMLElement>('[data-tg-timer]')]
const fresh = (el: HTMLElement): Clock => {
  const total = Math.max(1, Number(el.dataset.tgTimer) || 60)
  return { total, left: total, end: null, name: el.dataset.tgName ?? '' }
}
const left = (c: Clock) => (c.end === null ? c.left : Math.max(0, (c.end - Date.now()) / 1000))
export function clockText(sec: number): string {
  const n = Math.ceil(sec - 0.02)
  const p = (x: number) => String(x).padStart(2, '0')
  return n >= 3600 ? `${Math.floor(n / 3600)}:${p(Math.floor(n / 60) % 60)}:${p(n % 60)}` : `${Math.floor(n / 60)}:${p(n % 60)}`
}
function face(el: HTMLElement, c: Clock): void {
  const now = left(c)
  const t = el.querySelector('[data-tg-clock]')
  const text = clockText(now)
  if (t && t.textContent !== text) t.textContent = text
  el.toggleAttribute('data-run', c.end !== null && now > 0)
  el.toggleAttribute('data-went', now < c.total)
  el.toggleAttribute('data-end', now <= 0)
}
function run(c: Clock, over: (label: string) => void): void {
  going.set(c, over)
  beat ??= setInterval(() => {
    for (const [c, over] of [...going]) {
      const el = faces.get(c)
      if (el?.isConnected) face(el, c)
      if (c.end === null || left(c) > 0) continue
      going.delete(c)
      c.left = 0
      c.end = null
      over(c.name.split('|')[0]!)
    }
    if (going.size) return
    clearInterval(beat)
    beat = undefined
  }, 250)
}

/** After every drawing: show running timers in the frame that is there now */
export function settleClocks(doc: Document, kept: Map<string, Clock>, block: string, writing: boolean): void {
  if (!kept.size) return
  clocks(doc).forEach((el, i) => {
    const key = `${block}:${i}`
    const c = kept.get(key)
    if (!c) return
    const now = fresh(el)
    if (!writing && (now.name !== c.name || now.total !== c.total)) {
      going.delete(c)
      kept.delete(key)
      return face(el, now)
    }
    if (faces.get(c) !== el) faces.set(c, el)
    face(el, c)
  })
}
/** Start, pause, reset */
export function turnClock(el: HTMLElement, kept: Map<string, Clock>, block: string, reset: boolean, over: (label: string) => void): void {
  const key = `${block}:${clocks(el.ownerDocument).indexOf(el)}`
  const now = fresh(el)
  let c = kept.get(key)
  if (!c || c.name !== now.name || c.total !== now.total) kept.set(key, (c = now))
  faces.set(c, el)
  if (reset || (c.end === null && c.left <= 0)) Object.assign(c, { left: c.total, end: null })
  if (reset) going.delete(c)
  else if (c.end === null) {
    c.end = Date.now() + c.left * 1000
    run(c, over)
  } else {
    c.left = left(c)
    c.end = null
    going.delete(c)
  }
  face(el, c)
}
