// @tideglow/ui: interfaces in the answers of a language model.
import type { Light } from '@tideglow/light'
import type { Choices } from '../engine/core/types'
import type { Cards, PutText } from './cards'
import { groundBehind, onPageChange, resolve, sideOf } from './host'
import { Keep, type Store } from './keep'
import { Message, type AskInfo, type Look, type MessageHost, type MessageOptions } from './message'
import { Pictures, type FindPicture } from './pictures'
import { plainText } from './plain'
import { Pool } from './pool'
import { sandboxWorker } from './sandbox'
import { themeCss, varsFor, type OwnVars } from './theme'
import { wordsFor, type Words } from './words'

export type { CardLayer, Cards, CardShape, CardsPort, Outside, PutText } from './cards'
export type { Answer } from './form'
export type { Saved, Store } from './keep'
export { localStore } from './keep'
export type { AskInfo, Message, MessageOptions } from './message'
export type { FindPicture, Picture, PictureAsk } from './pictures'
export { frameHTML } from './sandbox'
export type { OwnVars, Vars } from './theme'
export type { Words } from './words'
export { fences, parseMessage, readable } from '../engine/core/parse'

export interface Settings {
  /** auto (default): worked out from the page behind the answer, and again when the page changes */
  theme?: 'auto' | 'light' | 'dark'
  /** Colours and fonts; may use CSS variables of the page */
  vars?: OwnVars
  /** Chinese and English are built in. Default: the language of the page */
  locale?: string
  /** Other languages, or other words */
  words?: Partial<Words>
}
export interface UIOptions extends Settings {
  /** From `createLight()`. Without it things fade in by themselves */
  light?: Light | null
  /** Puts Markdown on the page. The host has a renderer already; the built-in one only knows the basics */
  text?: PutText
  /** Somebody pressed a question or sent a form: send it as their next message. Return false if it was not sent, throw to show why.
   *  Without this, such buttons are not shown */
  onAsk?: (text: string, info: AskInfo) => unknown
  /** Finds pictures by name. Without it, places for pictures fold up */
  findPicture?: FindPicture
  /** Maps: `createMaps()` of @tideglow/map. Without it, places and routes are shown as a list of names */
  maps?: Cards
  /** Formulas: `createMath()` of @tideglow/math, in the text as well. Without it, their source is shown */
  math?: Cards
  /** Default: a new tab */
  openLink?: (url: string) => void
  /** A timer has run out */
  onTimer?: (label: string, id: string) => void
  /** Where to keep what was moved, ticked and sent, e.g. `localStore()`. Default: only while the page is open */
  store?: Store
  /** Shared values (numbers and booleans) after every change */
  onState?: (values: Choices, id: string) => void
  onError?: (message: string, id: string) => void
  /** More components: name → body of a function of `props`, in JSX */
  components?: Record<string, string>
  /** Where `worker.js` of this package is, or a function that returns its text. Default: next to this file */
  worker?: string | URL | (() => Promise<string>)
  /** For pages with a strict Content-Security-Policy: address of `frame.html` of this package */
  frame?: string | URL
}
export interface UI {
  /** Show an answer in el. Call it once per answer, then `update()` */
  message(el: HTMLElement, options: MessageOptions): Message
  /** Change theme, colours, language at any time */
  set(settings: Settings): void
  /** Load the engine now instead of with the first interface */
  warm(): Promise<void>
  dispose(): void
}

/** This many messages keep running at once; those in view always do */
const LIVE = 10

export function createUI(options: UIOptions = {}): UI {
  const set = { ...options }
  const all = new Set<Message>()
  const byEl = new Map<Element, Message>()
  const awake = new Set<Message>()
  const keep = new Keep(options.store ?? null)
  const pictures = new Pictures(options.findPicture)
  const locale = () => set.locale || document.documentElement.lang || 'en'
  let words = wordsFor(locale(), set.words)
  let pool: Promise<Pool> | null = null
  let look: Look | null = null

  const source = async (): Promise<string> => {
    const w = options.worker ?? new URL('./worker.js', import.meta.url)
    if (typeof w === 'function') return w()
    const r = await fetch(w)
    // Development servers answer with their page when a file is missing
    if (!r.ok || r.headers.get('content-type')?.includes('text/html')) throw new Error(`worker.js is not at ${r.url}. Pass its address to createUI as worker`)
    return r.text()
  }
  const start = () =>
    (pool ??= source().then((text) => new Pool(() => sandboxWorker(text, options.frame ? String(options.frame) : undefined))).catch((e) => {
      pool = null
      throw e
    }))
  /** In or near view: with room on both sides, so it is there before it is seen */
  const io = new IntersectionObserver((es) => {
    for (const e of es) byEl.get(e.target)?.setNear(e.isIntersecting)
    rest()
  }, { rootMargin: '100% 0px', scrollMargin: '100% 0px' } as IntersectionObserverInit)
  const rest = () => {
    const idle = [...awake].filter((m) => m.idle).sort((a, b) => a.seen - b.seen)
    for (const m of idle.slice(0, Math.max(0, awake.size - LIVE))) {
      awake.delete(m)
      m.sleep()
    }
  }
  const cards = [options.maps, options.math].filter((x): x is Cards => !!x)
  const host: MessageHost = {
    light: options.light ?? null,
    keep,
    pictures,
    components: options.components,
    cards,
    onAsk: options.onAsk,
    get words() { return words },
    get locale() { return locale() },
    pool: start,
    look(el) {
      if (look) return look
      const page = groundBehind(el)
      const side = !set.theme || set.theme === 'auto' ? sideOf(page) : set.theme
      const own = (s: 'light' | 'dark') => varsFor(s, set.vars)
      const vars = own(side)
      const mine = set.vars as { light?: { paper?: string }; dark?: { paper?: string }; paper?: string } | undefined
      if (!(mine?.paper ?? mine?.[side]?.paper) && sideOf(page) === side) vars.paper = page
      const real = resolve(vars, el)
      const other = resolve(own(side === 'dark' ? 'light' : 'dark'), el)
      // A single set of colours is meant for this side; what lies on another ground keeps the defaults
      const flat = set.vars && !('light' in set.vars) && !('dark' in set.vars)
      const away = flat ? varsFor(side === 'dark' ? 'light' : 'dark', undefined) : other
      if (flat) for (const k of ['font', 'heading', 'number', 'number-weight', 'mono', 'accent', 'on-accent'] as const) if ((set.vars as Record<string, string>)[k]) away[k] = real[k]
      return (look = { side, vars: real, css: themeCss(side, side === 'light' ? real : away, side === 'dark' ? real : away, words) })
    },
    text: cards.reduce<PutText>((put, kind) => kind.text?.(put) ?? put, options.text ?? plainText),
    open: (url) => (options.openLink ? options.openLink(url) : void window.open(url, '_blank', 'noopener,noreferrer')),
    timer: (label, id) => options.onTimer?.(label, id),
    error: (m, id) => options.onError?.(m, id),
    state: (v, id) => options.onState?.(v, id),
    watch(m) {
      all.add(m)
      byEl.set(m.el, m)
      io.observe(m.el)
    },
    forget(m) {
      all.delete(m)
      awake.delete(m)
      byEl.delete(m.el)
      io.unobserve(m.el)
    },
    woke(m) {
      awake.add(m)
      rest()
    },
  }
  let due = false
  const relook = () => {
    if (due) return
    due = true
    // The page may still be on its way from one to the other: once now, once when it has settled
    const f = () => {
      look = null
      for (const m of all) m.look()
    }
    requestAnimationFrame(() => {
      due = false
      f()
      setTimeout(f, 350)
    })
  }
  const off = onPageChange(relook)
  return {
    message: (el, o) => new Message(el, o, host),
    set(s) {
      const was = JSON.stringify(words)
      Object.assign(set, s)
      words = wordsFor(locale(), set.words)
      look = null
      if (JSON.stringify(words) !== was) for (const m of all) m.restart()
      for (const m of all) m.look()
    },
    warm: () => start().then((p) => p.warm()),
    dispose() {
      off()
      io.disconnect()
      for (const m of [...all]) m.dispose()
      keep.dispose()
    },
  }
}
