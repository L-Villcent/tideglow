// One answer: text goes to the host's Markdown, every interface gets a place of its own. They appear one after the other, as they come out of the light.
import type { Light, Writing } from '@tideglow/light'
import { limits, parseMessage } from '../engine/core/parse'
import type { Choices } from '../engine/core/types'
import { createRenderer } from '../engine/web/index'
import type { Cards, PutText } from './cards'
import type { Answer } from './form'
import { hash, type Keep, type Kept } from './keep'
import { Part, type PartHost } from './part'
import type { Pictures } from './pictures'
import type { Pool } from './pool'
import type { Vars } from './theme'
import type { Words } from './words'
import { motionOn } from './host'

export interface AskInfo {
  /** The message it comes from */
  id: string
  /** A button, a form, or the request to write a broken part again */
  kind: 'button' | 'form' | 'rewrite'
  /** The words on the button, which may differ from what is sent */
  label?: string
  /** Form: the same content, in parts */
  answers?: Answer[]
}
export interface Look {
  side: 'light' | 'dark'
  css: string
  vars: Vars
}
export interface MessageHost {
  readonly light: Light | null
  readonly keep: Keep
  readonly pictures: Pictures
  readonly words: Words
  readonly locale: string
  readonly components: Record<string, string> | undefined
  readonly cards: readonly Cards[]
  readonly onAsk: ((text: string, info: AskInfo) => unknown) | undefined
  pool(): Promise<Pool>
  look(el: Element): Look
  text: PutText
  open(url: string): void
  timer(label: string, id: string): void
  error(message: string, id: string): void
  state(values: Choices, id: string): void
  watch(m: Message): void
  forget(m: Message): void
  /** It has frames and a runtime now */
  woke(m: Message): void
}
export interface MessageOptions {
  /** The same every time this answer is shown: what was moved, ticked and sent is kept under it */
  id: string
  /** Being written now, although the first update has all of it. Not needed when text arrives bit by bit */
  live?: boolean
}
interface Text {
  el: HTMLElement
  was: string | null
  /** Something at its end is not shown yet, because it was not complete */
  held: boolean
  pen: Writing | null
  over: boolean
}

export class Message {
  private readonly texts = new Map<string, Text>()
  private readonly parts = new Map<string, Part>()
  private readonly kept: Kept
  private app: ReturnType<typeof createRenderer> | null = null
  private starting = false
  private gone = false
  private live: boolean
  /** Has been written while it was shown */
  private fresh = false
  private markdown = ''
  private told = false
  private queued = false
  private timer: ReturnType<typeof setInterval> | undefined
  private end!: () => void
  /** Everything is written, drawn and has come out of the light */
  readonly finished = new Promise<void>((r) => (this.end = r))
  /** In or near the visible part of the page, and when it last was */
  near = false
  seen = 0
  /** The page has said where it is at least once */
  private placed = false

  /** @internal Use `ui.message()` */
  constructor(readonly el: HTMLElement, private readonly o: MessageOptions, private readonly host: MessageHost) {
    this.kept = host.keep.of(o.id)
    this.live = this.fresh = !!o.live
    host.watch(this)
  }

  /** All text so far, every time there is more. Without `done: true` it counts as still being written */
  update(markdown: string, { done = false }: { done?: boolean } = {}): void {
    if (this.gone) return
    if (!done) this.live = this.fresh = true
    if (this.told && markdown !== this.markdown) this.told = false
    this.markdown = markdown
    this.told = done
    this.draw()
    // Light and drawing go on by themselves: look now and then whether what waits may follow
    this.timer ??= setInterval(() => this.step(), 60)
  }
  /** Show everything at once */
  cancel(): void {
    for (const t of this.texts.values()) t.pen?.cancel()
    for (const p of this.parts.values()) p.cancel()
    this.live = false
    this.draw()
  }
  /** What went wrong, for logs */
  get errors(): string[] {
    return [...this.parts.values()].map((p) => p.error).filter(Boolean)
  }
  dispose(): void {
    if (this.gone) return
    this.gone = true
    clearInterval(this.timer)
    for (const t of this.texts.values()) t.pen?.cancel()
    this.sleep()
    this.host.forget(this)
    this.el.replaceChildren()
    this.end()
  }

  private step(): void {
    if (this.waiting && this.free()) this.draw()
    // Out, and done moving: written text still glides to its own height for a moment
    const still = [...this.texts.values()].every((t) => !t.pen || !t.el.style.height)
    if (this.told && !this.waiting && still && this.free() && (!this.parts.size || (this.placed && !this.near) || [...this.parts.values()].every((p) => p.drawn))) {
      clearInterval(this.timer)
      this.timer = undefined
      this.host.keep.touch(this.o.id)
      this.end()
    }
  }
  /** Something further down was held back */
  private waiting = false
  /** Nothing is on its way out any more */
  private free(): boolean {
    for (const t of this.texts.values()) if (!t.over) return false
    for (const p of this.parts.values()) if (!p.over && !p.writing) return false
    return true
  }

  private draw(): void {
    const light = this.live && this.host.light?.active ? this.host.light : null
    // Whatever comes first takes over from the hint
    if (light && !this.texts.size && !this.parts.size && this.markdown.trim()) light.hint(null)
    const all = parseMessage(this.markdown, !this.told)
    const code = this.told ? hash(all.map((p) => (p.kind === 'block' ? p.code : '')).join('\0')) : ''
    if (code && this.kept.code !== code) {
      // Kept for another text: none of it fits
      if (this.kept.code) Object.assign(this.kept, { moved: [], texts: {}, sent: {}, asked: [], tall: {}, cards: {} })
      this.kept.code = code
    }
    let n = 0
    let held = false
    this.waiting = false
    all.forEach((p, i) => {
      if (this.waiting) return
      const id = p.kind === 'block' ? p.id : `t${n++}`
      const last = i === all.length - 1
      if (held && !this.texts.has(id) && !this.parts.has(id)) return void (this.waiting = true)
      if (p.kind === 'markdown') {
        let t = this.texts.get(id)
        if (!t) {
          t = { el: this.place('tideglow-text'), was: null, held: false, pen: null, over: true }
          this.texts.set(id, t)
          if (light) {
            t.over = false
            t.pen = light.write(t.el)
            void t.pen.finished.then(() => (t!.over = true))
          }
        }
        const open = last && !this.told
        if (t.was !== p.text || (t.held && !open)) t.held = this.host.text(t.el, (t.was = p.text), open) === 'held'
        if (!last || this.told) t.pen?.done(!last), last || (held ||= !t.over)
        return
      }
      let part = this.parts.get(p.id)
      if (!part) {
        part = new Part(this.place('tideglow-block'), p.id, this.around)
        this.parts.set(p.id, part)
        if (this.live) {
          this.near = true
          part.begin(this.host.light?.active ? this.host.light.lights : null)
        }
      }
      part.take(p.code, p.pending, p.error)
      held ||= !part.over
    })
    this.refresh()
  }
  private place(name: string): HTMLElement {
    const el = document.createElement('div')
    el.className = name
    this.el.append(el)
    return el
  }

  private readonly around: PartHost = ((m: Message): PartHost => ({
    get id() { return m.o.id },
    get kept() { return m.kept },
    get words() { return m.host.words },
    get vars() { return m.host.look(m.el).vars },
    get side() { return m.host.look(m.el).side },
    get locale() { return m.host.locale },
    get cards() { return m.host.cards },
    get fresh() { return m.fresh },
    get pictures() { return m.host.pictures },
    get canAsk() { return !!m.host.onAsk },
    touch: () => m.host.keep.touch(m.o.id),
    async ask(text, about) {
      try {
        return (await m.host.onAsk!(text, { id: m.o.id, ...about })) !== false
      } catch (e) {
        const why = e instanceof Error ? e.message : typeof e === 'string' ? e : ''
        return `${m.host.words.notSent}${why ? ' ' + why : ''}`
      }
    },
    open: (url) => m.host.open(url),
    timer: (label) => m.host.timer(label, m.o.id),
    again: () => m.refresh(),
  }))(this)

  // —— frames and runtime: only while in view ——

  /** @internal */
  setNear(on: boolean): void {
    this.near = on
    this.placed = true
    this.seen = performance.now()
    if (on) this.refresh()
  }
  /** @internal */
  get idle(): boolean {
    return !this.near && this.told
  }
  private refresh(): void {
    if (this.gone || !this.parts.size) return
    if (!this.app) for (const p of this.parts.values()) p.reserve()
    if (!this.near || this.queued) return
    this.queued = true
    queueMicrotask(() => {
      this.queued = false
      if (this.gone || !this.near) return
      if (this.app) return this.render()
      if (this.starting) return
      this.starting = true
      this.host.pool().then((pool) => {
        this.starting = false
        if (!this.gone && this.near && !this.app) this.start(pool)
      }, (e) => {
        this.starting = false
        for (const p of this.parts.values()) p.fail(String(e?.message ?? e), true)
        this.host.error(String(e?.message ?? e), this.o.id)
      })
    })
  }
  private start(pool: Pool): void {
    const look = this.host.look(this.el)
    const report = (why: string, id: string) => {
      for (const p of this.parts.values()) if (id === 'message' || p.bid === id) p.fail(why, pool.broken)
      this.host.error(why, this.o.id)
    }
    this.app = createRenderer({
      ...this.appearance(look),
      words: this.host.words,
      reducedMotion: !motionOn(),
      ...(this.host.components ? { components: this.host.components } : {}),
      transport: () => pool.open(this.kept.moved),
      onError: report,
      onPartly: report,
      onState: (v) => this.host.state(v, this.o.id),
    })
    this.host.woke(this)
    this.render()
  }
  private css = ''
  private appearance(look: Look) {
    this.css = look.css
    return { theme: look.side, css: look.css, locale: this.host.locale, title: this.host.words.title }
  }
  private render(): void {
    const use = [...this.parts.values()].slice(0, limits.blocks)
    this.app!.update(use.flatMap((p) => p.input ?? []), (id) => this.parts.get(id)?.slot)
    for (const p of use) p.hook()
  }
  /** @internal The theme changed */
  look(): void {
    if (!this.app) return
    const look = this.host.look(this.el)
    if (look.css === this.css) return
    this.app.appearance(this.appearance(look))
    for (const p of this.parts.values()) p.look()
  }
  /** @internal */
  sleep(): void {
    const app = this.app
    this.app = null
    for (const p of this.parts.values()) p.off()
    app?.dispose()
  }
  /** @internal Words are part of the runtime: start it again */
  restart(): void {
    if (!this.app) return
    this.sleep()
    this.refresh()
  }
}
