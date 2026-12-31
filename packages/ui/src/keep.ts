// What people did to an interface: moved, ticked, typed, sent. It outlives the frames, which come and go while scrolling, and a store can keep it for longer.
import type { Interaction } from '../engine/core/types'
import type { Clock } from './clock'

/** Everything needed to bring a message back the way it was left. Plain data */
export interface Saved {
  v: 1
  /** Belongs to exactly this text of the interfaces */
  code: string
  /** What was moved and pressed, in order */
  moved: Interaction[]
  /** Text fields: block and number of the field → text */
  texts: Record<string, string>
  /** Block → what its form sent */
  sent: Record<string, string>
  /** Sentences of buttons that were sent */
  asked: string[]
  /** Block → height, so nothing jumps when it comes back */
  tall: Record<string, number>
}
export interface Store {
  load(id: string): Saved | null | undefined
  save(id: string, saved: Saved): void
}
export interface Kept extends Saved {
  /** Running timers and blocks that never finish: only as long as the page is open */
  clocks: Map<string, Clock>
  hung: Set<string>
  /** Block → kind of cards → what they remember */
  cards: Record<string, Record<string, Record<string, unknown>>>
}
const fresh = (): Kept => ({ v: 1, code: '', moved: [], texts: {}, sent: {}, asked: [], tall: {}, clocks: new Map(), hung: new Set(), cards: {} })

/** Short, stable, not secret */
export function hash(s: string): string {
  let a = 0x811c9dc5
  let b = 5381
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    a = Math.imul(a ^ c, 16777619)
    b = (Math.imul(b, 33) + c) | 0
  }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36)
}

const MOST = 100
const LATER_MS = 800

export class Keep {
  private readonly all = new Map<string, Kept>()
  private readonly due = new Set<string>()
  private timer: ReturnType<typeof setTimeout> | undefined
  private readonly hide = () => document.visibilityState === 'hidden' && this.flush()

  constructor(private readonly store: Store | null) {
    if (store) document.addEventListener('visibilitychange', this.hide)
  }

  of(id: string): Kept {
    let k = this.all.get(id)
    if (!k) {
      k = fresh()
      let was: Saved | null | undefined
      try {
        was = this.store?.load(id)
      } catch {
        // a broken store must not take the answer down
      }
      if (was?.v === 1 && Array.isArray(was.moved)) k = { ...k, ...was, moved: [...was.moved], texts: { ...was.texts }, sent: { ...was.sent }, asked: [...(was.asked ?? [])], tall: { ...was.tall } }
    }
    this.all.delete(id)
    this.all.set(id, k)
    if (this.all.size > MOST) this.all.delete(this.all.keys().next().value!)
    return k
  }

  /** Something changed: save it in a moment */
  touch(id: string): void {
    if (!this.store) return
    this.due.add(id)
    clearTimeout(this.timer)
    this.timer = setTimeout(() => this.flush(), LATER_MS)
  }

  flush(): void {
    clearTimeout(this.timer)
    for (const id of this.due) {
      const k = this.all.get(id)
      if (!k) continue
      const { clocks: _c, hung: _h, cards: _k, ...saved } = k
      try {
        this.store?.save(id, saved)
      } catch {
        // full or not allowed: it stays for as long as the page is open
      }
    }
    this.due.clear()
  }

  dispose(): void {
    this.flush()
    document.removeEventListener('visibilitychange', this.hide)
  }
}

/** Keeps the latest messages in localStorage */
export function localStore(name = 'tideglow', most = 60): Store {
  const read = (): [string, Saved][] => {
    try {
      const v = JSON.parse(localStorage.getItem(name) ?? '[]') as [string, Saved][]
      return Array.isArray(v) ? v : []
    } catch {
      return []
    }
  }
  return {
    load: (id) => read().find(([k]) => k === id)?.[1],
    save(id, saved) {
      const rest = read().filter(([k]) => k !== id)
      if (JSON.stringify(saved).length <= 20_000) rest.push([id, saved])
      localStorage.setItem(name, JSON.stringify(rest.slice(-most)))
    },
  }
}
