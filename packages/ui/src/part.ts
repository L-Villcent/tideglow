// One block of an answer: its frame, how it comes out of the light, what can be done in it, and what is shown when it does not run.
import type { Blob4, Lights, Piece, Place, Show, Stop } from '@tideglow/light'
import type { BlockInput } from '../engine/core/types'
import type { CardLayer, Cards, CardsPort, Outside } from './cards'
import { settleClocks, turnClock } from './clock'
import { Flow } from './flow'
import { lockForm, readForm, rewriteText, type Answer } from './form'
import { lendFonts, motionOn } from './host'
import type { Kept } from './keep'
import { creditOf, fillPictures, zoom, type Pictures } from './pictures'
import { relay } from './relay'
import { Reveal } from './reveal'
import type { Side, Vars } from './theme'
import type { Words } from './words'

// The frame is a little larger than its place, so shadows have room
const CSS = `:host{display:block;margin:1.5em 0}.part{position:relative;display:flow-root}iframe{width:calc(100% + 28px)!important;max-width:none!important;margin:-6px -14px -20px}.glide iframe{transition:height .32s cubic-bezier(.3,.7,.2,1)}`
const BAR = 'display:flex;flex-wrap:wrap;align-items:center;gap:6px 14px;padding:10px 0;font-size:.92em;line-height:1.6'
const PRESS = 'padding:4px 13px;border:0;border-radius:99px;background:color-mix(in srgb,currentColor 9%,transparent);color:inherit;font:inherit;cursor:pointer'
const GLIDE_MS = 900
const GROW_MS = 900
/** All code is there and nothing has changed for this long: drawn (the engine does not say so) */
const QUIET_MS = 140
const HTTP = /^https?:\/\/\S+$/i
const HANGS = /interrupted|timed out/i

/** What a block needs from its message */
export interface PartHost {
  readonly id: string
  readonly kept: Kept
  readonly words: Words
  readonly vars: Vars
  readonly pictures: Pictures
  readonly side: Side
  readonly locale: string
  readonly cards: readonly Cards[]
  /** Written since the page was opened */
  readonly fresh: boolean
  readonly canAsk: boolean
  touch(): void
  /** true: sent; false: the host said no; text: why it failed */
  ask(text: string, about: { kind: 'button' | 'form' | 'rewrite'; label?: string; answers?: Answer[] }): Promise<true | false | string>
  open(url: string): void
  timer(label: string): void
  /** A block that never finishes: leave it out from now on */
  again(): void
}

export class Part implements Place {
  readonly slot = document.createElement('div')
  private readonly part = document.createElement('div')
  private readonly box = document.createElement('div')
  private readonly flow = new Flow()
  private frame: HTMLIFrameElement | null = null
  private ro: ResizeObserver | null = null
  private reveal: Reveal | null = null
  private show: Show | null = null
  private bar: HTMLElement | null = null
  private note: HTMLElement | null = null
  /** Every kind of cards there is in this block: for which document, and once it is made, its layer */
  private readonly cards = new Map<Cards, { doc: Document; layer: CardLayer | null }>()
  private glideTimer: ReturnType<typeof setTimeout> | undefined
  private growTimer: ReturnType<typeof setTimeout> | undefined
  /** When the picture last changed, when the code was complete */
  private painted = 0
  private toldAt = 0
  code = ''
  error = ''
  writing = false
  private cut: string | undefined

  constructor(private readonly el: HTMLElement, readonly bid: string, private readonly host: PartHost) {
    const root = this.box.attachShadow({ mode: 'open' })
    root.append(Object.assign(document.createElement('style'), { textContent: CSS }), this.part)
    this.part.className = 'part'
    this.part.append(this.slot)
    if (!el.previousSibling) this.box.style.marginTop = '0'
    el.append(this.box)
  }

  // —— code ——

  /** Written just now: come in with the light, if there is one */
  begin(lights: Lights | null): void {
    this.writing = true
    if (!lights) return
    this.reveal = new Reveal(this.box)
    this.box.style.overflow = 'visible clip'
    this.show = lights.open(this)
    if (!this.show) this.done()
  }
  take(code: string, writing: boolean, cut?: string): void {
    this.code = code
    this.cut = cut
    if (this.writing && !writing) {
      this.toldAt = performance.now()
      if (!this.show) this.calm()
      delete this.doc?.documentElement.dataset.writing
      const doc = this.doc
      this.writing = false
      if (doc) this.settle(doc)
    }
    this.writing = writing
  }
  get input(): BlockInput | null {
    if (this.host.kept.hung.has(this.bid)) return null
    const code = this.host.cards.reduce((c, k) => k.fix?.(c) ?? c, this.code)
    return { id: this.bid, code, pending: this.writing, ...(this.cut ? { error: this.cut } : {}) }
  }
  /** What comes below may appear */
  get over(): boolean {
    return !this.writing && (!this.show || this.show.tail)
  }
  get drawn(): boolean {
    return !!this.error || this.host.kept.hung.has(this.bid) || (this.whole() && !this.show)
  }

  // —— the frame ——

  /** Before anything is drawn: keep the height it had, so nothing below jumps */
  reserve(): void {
    const h = this.host.kept.tall[this.bid]
    if (!this.painted && !this.show && h) this.box.style.minHeight = `${h}px`
  }
  hook(): void {
    const f = this.slot.querySelector('iframe')
    if (!f || f === this.frame) return
    this.frame = f
    this.reveal?.hook(f)
    // Frames load again when they are moved in the page. The engine draws again, the rest is put back here
    f.addEventListener('load', () => this.loaded(f))
    this.ro?.disconnect()
    this.ro = new ResizeObserver(() => this.sized())
    this.ro.observe(f)
  }
  private get doc(): Document | null {
    return this.frame?.contentDocument ?? null
  }
  private loaded(f: HTMLIFrameElement): void {
    const doc = f.contentDocument
    const root = doc?.getElementById('ob-root')
    if (!doc || !root || f !== this.frame) return
    lendFonts(doc, this.host.vars)
    const html = doc.documentElement
    if (!this.host.canAsk) html.dataset.mute = '1'
    if (this.writing) html.dataset.writing = '1'
    if (this.writing || this.show) html.dataset.grow = '1'
    relay(doc, f, this.el)
    this.listen(doc)
    let first = !this.writing && !this.show
    const drawn = () => {
      if (!root.firstChild) return
      if (!this.painted || first) this.refill(doc)
      // Nothing new, only back in view: no entrances
      if (first) for (const a of doc.getAnimations()) a.finish()
      this.card(doc, f)
      this.reveal?.hold(doc)
      this.painted = performance.now()
      this.flow.step(root, !first && motionOn())
      first = false
      fillPictures(doc, { pictures: this.host.pictures, words: this.host.words, code: this.writing ? this.code : null, glide: () => this.glide() })
      this.settle(doc)
    }
    new MutationObserver(drawn).observe(root, { childList: true, subtree: true })
    drawn()
  }
  /** Put cards over their places, or tell those there are that the places have changed */
  private card(doc: Document, f: HTMLIFrameElement): void {
    for (const kind of this.host.cards) this.kind(kind, doc, f)
  }
  private kind(kind: Cards, doc: Document, f: HTMLIFrameElement): void {
    const had = this.cards.get(kind)
    if (had?.doc === doc) return had.layer?.sync()
    if (!doc.querySelector(kind.places)) return
    if (had?.layer) {
      had.doc = doc
      return had.layer.move(this.port(kind, doc, f))
    }
    const at: { doc: Document; layer: CardLayer | null } = { doc, layer: null }
    this.cards.set(kind, at)
    const put = (layer: CardLayer): void => {
      if (this.cards.get(kind) !== at || f !== this.frame) return layer.dispose()
      at.layer = layer
      const r = this.reveal
      if (!r) return void setTimeout(() => this.sized(), 300)
      r.outside = this.outside
      layer.hide(r.dark)
      r.hold(doc)
      this.painted = performance.now()
    }
    const made = kind.open(this.port(kind, doc, f), !!this.reveal)
    if (made instanceof Promise) made.then(put, () => this.cards.get(kind) === at && this.cards.delete(kind))
    else put(made)
  }
  private each(f: (layer: CardLayer) => void): void {
    for (const { layer } of this.cards.values()) if (layer) f(layer)
  }
  /** All kinds, for the light: a shadow belongs to one of them */
  private readonly outside: Outside = {
    play: (shadow) => this.each((l) => l.play(shadow)),
    lit: (shadow) => {
      for (const { layer } of this.cards.values()) {
        const shapes = layer?.lit(shadow)
        if (shapes) return shapes
      }
      return null
    },
    hide: (on) => this.each((l) => l.hide(on)),
  }
  private port(kind: Cards, doc: Document, frame: HTMLIFrameElement): CardsPort {
    const { host } = this
    return {
      part: this.part, frame, doc, locale: host.locale, fresh: host.fresh, kept: ((host.kept.cards[this.bid] ??= {})[kind.places] ??= {}),
      get motion() { return motionOn() },
      look: () => ({ side: host.side, vars: host.vars }),
      picture: (ask) => host.pictures.get(ask),
      open: (url) => this.link(url),
    }
  }
  /** Theme or words changed */
  look(): void {
    if (this.doc) lendFonts(this.doc, this.host.vars)
    this.each((l) => l.look())
  }
  private sized(): void {
    const f = this.frame
    if (!f?.isConnected || this.show || !this.painted || f.offsetHeight < 28) return
    this.box.style.minHeight = ''
    this.host.kept.tall[this.bid] = this.box.offsetHeight
  }
  /** For a moment, changes of height are smooth */
  private glide(): void {
    if (this.show || !motionOn()) return
    this.part.classList.add('glide')
    clearTimeout(this.glideTimer)
    this.glideTimer = setTimeout(() => this.part.classList.remove('glide'), GLIDE_MS)
  }
  private calm(): void {
    clearTimeout(this.growTimer)
    this.growTimer = setTimeout(() => delete this.doc?.documentElement.dataset.grow, GROW_MS)
  }
  /** The frame goes, its height and everything done in it stay */
  off(): void {
    this.show?.cancel()
    clearTimeout(this.glideTimer)
    clearTimeout(this.growTimer)
    this.part.classList.remove('glide')
    this.flow.clear()
    this.each((l) => l.dispose())
    this.cards.clear()
    this.ro?.disconnect()
    this.ro = this.frame = null
    this.painted = 0
    this.reserve()
  }

  // —— in the frame ——

  private listen(doc: Document): void {
    doc.addEventListener('pointerdown', () => this.glide(), true)
    doc.addEventListener('keydown', (e) => {
      this.glide()
      const t = e.target as HTMLElement
      // Things that are not buttons but act like some: space would scroll, Enter would do nothing
      if (e.key === ' ' && t.matches?.('[role=radio], [role=checkbox], [role=button], [role=link]')) e.preventDefault()
      if ((e.key === 'Enter' || e.key === ' ') && t.matches?.('li[role=button], div[role=button][aria-expanded]')) t.click()
      if (e.key === 'Enter' && e.isTrusted && t.matches?.('[data-tg-open][role=link]')) this.link(t.dataset.tgOpen)
    }, true)
    let last = 0, quick = 0
    doc.addEventListener('input', (e) => {
      // Dragging a slider: numbers that roll in at every step could not be read until it stops
      if ((e.target as HTMLInputElement).type === 'range') {
        const root = doc.documentElement
        if (e.timeStamp - last < 250) root.dataset.quick = ''
        last = e.timeStamp
        clearTimeout(quick)
        quick = window.setTimeout(() => delete root.dataset.quick, 450)
      }
      const hit = this.fields(doc).find(([, f]) => f === e.target)
      if (hit) this.host.kept.texts[hit[0]] = hit[1].value.slice(0, 4000)
    }, true)
    doc.addEventListener('click', (e) => {
      // Only what a person really pressed. Code in the interface cannot make such a press
      if (e.isTrusted) this.pressed(e.target as Element)
    }, true)
    for (const type of ['click', 'input', 'change']) doc.addEventListener(type, () => this.host.touch())
  }
  private link(url: string | undefined): void {
    if (url && HTTP.test(url)) this.host.open(url)
  }
  private pressed(t: Element): void {
    const picture = t.closest('[data-tg-slot]')?.querySelector('img')
    if (picture && !t.closest('[data-tg-opt]')) return zoom(this.frame!, picture, this.host.words, (u) => this.link(u))
    const from = t.closest('[data-tg-src]')
    if (from) return this.link(creditOf(from))
    if (this.writing) return
    const form = t.closest<HTMLElement>('[data-tg-form]')
    const send = t.closest<HTMLButtonElement>('[data-tg-send]')
    if (form && send && !send.disabled) return void this.submit(form)
    const ask = t.closest<HTMLElement>('[data-tg-ask]')
    if (ask) return void this.askNow(ask)
    const copy = t.closest<HTMLElement>('[data-tg-copy]')
    if (copy) return void this.copy(copy)
    const open = t.closest<HTMLElement>('[data-tg-open]')
    if (open) return this.link(open.dataset.tgOpen)
    const clock = t.closest<HTMLElement>('[data-tg-timer]')
    if (clock && t.closest('button')) turnClock(clock, this.host.kept.clocks, this.bid, !!t.closest('[data-tg-reset]'), (l) => this.host.timer(l))
  }
  private async askNow(b: HTMLElement): Promise<void> {
    const text = (b.dataset.tgAsk ?? '').trim()
    if (!text || b.dataset.tgDone || !this.host.canAsk) return
    b.dataset.tgDone = '1'
    this.say(null)
    const r = await this.host.ask(text, { kind: 'button', label: (b.innerText ?? '').replace(/\s+/g, ' ').trim() })
    if (r === true) {
      this.host.kept.asked.push(text)
      return this.host.touch()
    }
    delete b.dataset.tgDone
    if (r) this.say(r)
  }
  private async copy(b: HTMLElement): Promise<void> {
    const text = b.dataset.tgCopy ?? ''
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      const t = document.createElement('textarea')
      t.value = text
      t.style.cssText = 'position:fixed;opacity:0'
      document.body.append(t)
      t.select()
      const ok = document.execCommand('copy')
      t.remove()
      if (!ok) return
    }
    b.dataset.tgCopied = '1'
    setTimeout(() => delete b.dataset.tgCopied, 1600)
  }
  private async submit(form: HTMLElement): Promise<void> {
    const { sent } = this.host.kept
    if (sent[this.bid] != null || !this.host.canAsk) return
    const { text, answers } = readForm(form, this.host.words)
    if (!text) return
    sent[this.bid] = text
    lockForm(form, true)
    this.say(null)
    const r = await this.host.ask(text, { kind: 'form', answers })
    if (r === true) return this.host.touch()
    delete sent[this.bid]
    // It may have been drawn again meanwhile
    const now = this.doc?.querySelector<HTMLElement>('[data-tg-form]')
    if (now) lockForm(now, false)
    if (r) this.say(r)
  }
  /** After every drawing: what was sent is marked, timers go on */
  private settle(doc: Document): void {
    const { sent, asked, clocks } = this.host.kept
    if (!this.writing) {
      const form = doc.querySelector<HTMLElement>('[data-tg-form]')
      if (form && sent[this.bid] != null && !form.dataset.tgSent) lockForm(form, true)
      if (asked.length) for (const b of doc.querySelectorAll<HTMLElement>('[data-tg-ask]:not([data-tg-done])')) if (asked.includes((b.dataset.tgAsk ?? '').trim())) b.dataset.tgDone = '1'
    }
    settleClocks(doc, clocks, this.bid, this.writing)
  }
  /** Typed words are only in the page, the interface itself does not know them */
  private fields(doc: Document): [string, HTMLInputElement | HTMLTextAreaElement][] {
    let i = 0
    return [...doc.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('textarea, input:not([type=range]):not([type=checkbox]):not([type=radio])')].map((f) => [`${this.bid}:${f.matches('[data-tg-say]') ? 'say' : i++}`, f])
  }
  private refill(doc: Document): void {
    for (const [n, f] of this.fields(doc)) {
      const v = this.host.kept.texts[n]
      if (v !== undefined && f.value !== v) f.value = v
    }
  }

  // —— when something goes wrong ——

  private say(text: string | null): void {
    this.note?.remove()
    this.note = null
    if (!text) return
    this.note = document.createElement('div')
    this.note.setAttribute('role', 'alert')
    this.note.style.cssText = 'padding:8px 0;font-size:.92em;line-height:1.6'
    this.note.textContent = text
    this.box.after(this.note)
  }
  fail(why: string, noWorker = false): void {
    if (this.error === why) return
    this.error = why
    this.show?.cancel()
    this.box.style.minHeight = ''
    // The picture is only changed after the reason was given: look at what is left in the next turn
    setTimeout(() => this.showBar(why, noWorker), 0)
  }
  private showBar(why: string, noWorker: boolean): void {
    if (this.error !== why || !this.el.isConnected) return
    const w = this.host.words
    const kept = !!this.doc?.getElementById('ob-root')?.firstChild
    if (!kept && !this.writing && !noWorker && HANGS.test(why) && !this.host.kept.hung.has(this.bid)) {
      this.host.kept.hung.add(this.bid)
      this.host.again()
    }
    this.bar?.remove()
    const bar = (this.bar = document.createElement('div'))
    bar.className = 'tg-failed'
    bar.style.cssText = BAR
    bar.dataset.why = why
    const text = document.createElement('span')
    text.textContent = noWorker ? w.noWorker : kept ? w.failedEnd : w.failed
    const press = (label: string, f: (b: HTMLButtonElement) => void) => {
      const b = document.createElement('button')
      b.type = 'button'
      b.style.cssText = PRESS
      b.textContent = label
      b.addEventListener('click', () => f(b))
      return b
    }
    let pre: HTMLElement | null = null
    bar.append(text, press(w.showCode, (b) => {
      if (pre) pre = (pre.remove(), null)
      else {
        pre = document.createElement('pre')
        pre.style.cssText = 'flex:1 0 100%;max-height:360px;margin:0;overflow:auto'
        pre.textContent = this.code
        bar.append(pre)
      }
      b.textContent = pre ? w.hideCode : w.showCode
      b.setAttribute('aria-expanded', String(!!pre))
    }))
    if (this.host.canAsk && !noWorker) {
      const ask = rewriteText(w, why)
      const done = (b: HTMLButtonElement, on: boolean) => {
        b.textContent = on ? w.rewriteAsked : w.rewrite
        b.disabled = on
        b.style.opacity = on ? '.6' : ''
      }
      const b = press(w.rewrite, async (x) => {
        done(x, true)
        this.say(null)
        const r = await this.host.ask(ask, { kind: 'rewrite' })
        if (r === true) return void (this.host.kept.asked.push(ask), this.host.touch())
        done(x, false)
        if (r) this.say(r)
      })
      if (this.host.kept.asked.includes(ask)) done(b, true)
      bar.append(b)
    }
    this.el.append(bar)
  }

  // —— coming out of the light (Place) ——

  rect(): DOMRect | null { return this.box.isConnected ? this.box.getBoundingClientRect() : null }
  tall(): number { return this.painted ? this.part.offsetHeight : 0 }
  told(): boolean { return !this.writing }
  whole(): boolean { return !this.writing && !!this.painted && performance.now() - Math.max(this.painted, this.toldAt) > QUIET_MS }
  size(h: number): void { this.box.style.height = `${Math.max(0, Math.round(h * 4) / 4)}px` }
  stops(most: number, told: boolean): readonly Stop[] { return this.reveal?.stops(most, told) ?? [] }
  split(): Piece | null { return this.reveal?.split() ?? null }
  give(): void { this.reveal?.give() }
  tick(): boolean { return this.reveal?.tick() ?? false }
  free(): Blob4 | null { return this.reveal?.free() ?? null }
  upTo(y: number | null): void { this.reveal?.upTo(y) }
  done(): void {
    this.show = null
    this.reveal?.end()
    this.reveal = null
    this.each((l) => l.free())
    this.box.style.overflow = this.box.style.height = ''
    if (!this.writing) this.calm()
    this.sized()
  }
  cancel(): void { this.show?.cancel() }
}
