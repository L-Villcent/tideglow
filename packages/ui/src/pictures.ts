// Pictures. The interface only keeps a place with a fixed ratio and a name; the host finds the picture, and it is put in here.
// Nothing found: the place folds up, or goes altogether where a title stands next to it.
import { motionOn } from './host'
import { fill, type Words } from './words'

export interface PictureAsk {
  /** Proper name of the thing, in the language of the answer and in English (either may be empty) */
  query: string
  en: string
  /** A web page that is about it */
  page: string
}
export interface Picture {
  /** The picture itself, or its address. An address is loaded with fetch, so its server has to allow that (CORS) */
  src: Blob | string
  /** Where it comes from: shown below the picture */
  credit?: { name: string; page?: string; author?: string; license?: string }
}
export type FindPicture = (ask: PictureAsk) => Promise<Picture | null>

interface Shown {
  src: string
  credit?: Picture['credit']
}
const KINDS = /^image\/(?:png|jpeg|webp|gif)$/
/** Used as it is: fetch of a data address is refused by a strict policy */
const DATA = /^data:image\/(?:png|jpeg|webp|gif);base64,[\w+/=]+$/
const read = (b: Blob): Promise<string> =>
  new Promise((ok, no) => {
    const r = new FileReader()
    r.onload = () => ok(String(r.result))
    r.onerror = () => no(r.error)
    r.readAsDataURL(b)
  })

/** Asks once per picture for as long as the page is open */
export class Pictures {
  private readonly got = new Map<string, Promise<Shown | null>>()
  constructor(private readonly find: FindPicture | undefined) {}
  get able(): boolean {
    return !!this.find
  }
  get(a: PictureAsk): Promise<Shown | null> {
    const key = JSON.stringify([a.query, a.en, a.page])
    let p = this.got.get(key)
    if (!p) {
      p = this.load(a).catch(() => null)
      this.got.set(key, p)
      // A picture that failed may be asked for again the next time its message is drawn
      void p.then((x) => x || setTimeout(() => this.got.delete(key), 60_000))
      if (this.got.size > 80) this.got.delete(this.got.keys().next().value!)
    }
    return p
  }
  private async load(a: PictureAsk): Promise<Shown | null> {
    const p = await this.find?.(a)
    if (!p) return null
    const credit = p.credit ? { credit: p.credit } : {}
    let b = p.src
    if (typeof b === 'string' && DATA.test(b)) return { src: b, ...credit }
    if (typeof b === 'string') {
      const r = await fetch(b, { credentials: 'omit', referrerPolicy: 'no-referrer' })
      if (!r.ok) return null
      b = await r.blob()
    }
    return KINDS.test(b.type) ? { src: await read(b), ...credit } : null
  }
}

/** The picture is much higher than its place: show all of it, cutting would take off heads. A place that lies takes more of a cut than one that stands */
const TALL_MAX = 1.55
const TALL_CUT = 2.05
const WIDE_MAX = 2.6
/** Of what is cut off a high picture, this much comes from the top */
const TALL_AT = 0.35
/** Answers that take longer than this fold up slowly */
const AT_ONCE_MS = 120
const EASE = 'cubic-bezier(.3,.7,.2,1)'
const credits = new WeakMap<Element, NonNullable<Picture['credit']>>()
const line = (c: NonNullable<Picture['credit']>, w: Words) => fill(w.source, { from: [c.author, c.license, c.name].filter(Boolean).join(w.comma) })

export interface PicturePort {
  pictures: Pictures
  words: Words
  /** The code, while it is still being written */
  code: string | null
  /** The height is about to change */
  glide(): void
}
/** Look for whatever still has an empty place */
export function fillPictures(doc: Document, port: PicturePort): void {
  const figs = [...doc.querySelectorAll<HTMLElement>('[data-tg-pic]')]
  // Of the last one only half the name may be there
  if (port.code !== null && !/\/>|<\/Picture>/.test(port.code.slice(port.code.lastIndexOf('<Picture')))) figs.pop()
  for (const fig of figs) {
    const slot = fig.querySelector<HTMLElement>('[data-tg-slot]')
    const ask = { query: fig.dataset.tgQuery ?? '', en: fig.dataset.tgEn ?? '', page: fig.dataset.tgPage ?? '' }
    const key = JSON.stringify(ask)
    if (!slot || !(ask.query || ask.en || ask.page) || slot.dataset.asked === key) continue
    slot.dataset.asked = key
    if (!port.pictures.able) {
      fig.dataset.miss = '1'
      continue
    }
    const t0 = performance.now()
    void port.pictures.get(ask).then((shown) => {
      if (!slot.isConnected || slot.dataset.asked !== key) return
      slot.querySelector('img')?.remove()
      if (!shown) return miss(fig, slot, performance.now() - t0 > AT_ONCE_MS ? port.glide : null)
      delete fig.dataset.miss
      place(doc, fig, slot, shown, port.words)
    })
  }
}

function place(doc: Document, fig: HTMLElement, slot: HTMLElement, { src, credit }: Shown, words: Words): void {
  const img = doc.createElement('img')
  img.alt = slot.getAttribute('aria-label') ?? ''
  img.onload = () => {
    const r = slot.getBoundingClientRect()
    const k = r.height ? img.naturalWidth / img.naturalHeight / (r.width / r.height) : 1
    if (1 / k > (r.width > r.height ? TALL_CUT : TALL_MAX) || k > WIDE_MAX) img.dataset.whole = '1'
    else if (k < 1 && r.width > r.height) img.style.objectPosition = `50% ${TALL_AT * 100}%`
  }
  img.src = src
  slot.append(img)
  const says = fig.querySelector<HTMLElement>('[data-tg-src]')
  if (!credit) return
  credits.set(img, credit)
  if (!says) return
  credits.set(says, credit)
  says.textContent = credit.name
  says.title = line(credit, words)
}

function miss(fig: HTMLElement, slot: HTMLElement, glide: (() => void) | null): void {
  const set = () => void (fig.dataset.miss = '1')
  if (!glide || !motionOn() || !slot.offsetHeight) return set()
  glide()
  slot.animate([{ height: `${slot.offsetHeight}px` }, { height: '36px' }], { duration: 300, easing: EASE }).onfinish = set
}

export const creditOf = (el: Element): string | undefined => credits.get(el)?.page

/** A press on a picture: it grows out of its place to the middle of the page; press again or Escape takes it back */
export function zoom(frame: HTMLIFrameElement, img: HTMLImageElement, words: Words, open: (url: string) => void): void {
  const a = frame.getBoundingClientRect()
  const b = img.parentElement!.getBoundingClientRect()
  const fit = img.dataset.whole ? Math.min(b.width / img.naturalWidth, b.height / img.naturalHeight) : 0
  const from = { x: a.x + b.x + b.width / 2, y: a.y + b.y + b.height / 2, w: fit ? img.naturalWidth * fit : b.width, h: fit ? img.naturalHeight * fit : b.height }
  const at = img.style.objectPosition ? TALL_AT : 0.5
  const box = document.createElement('div')
  box.setAttribute('role', 'dialog')
  box.setAttribute('aria-modal', 'true')
  box.setAttribute('aria-label', img.alt || words.picture)
  box.tabIndex = -1
  box.style.cssText = "position:fixed;inset:0;z-index:2147483000;display:grid;place-content:center;justify-items:center;gap:12px;padding:32px;cursor:zoom-out;outline:0;color:#fff;font:14px/1.6 system-ui,'Segoe UI','PingFang SC','Microsoft YaHei UI',sans-serif;text-align:center"
  const back = document.createElement('div')
  back.style.cssText = 'position:absolute;inset:0;background:#0d0f14e6'
  const big = document.createElement('img')
  big.src = img.src
  big.alt = img.alt
  big.style.cssText = 'position:relative;max-width:min(1080px,100%);max-height:calc(100vh - 130px);border-radius:10px'
  const cap = document.createElement('div')
  cap.style.cssText = 'position:relative'
  cap.textContent = img.alt
  box.append(back, big, cap)
  const credit = credits.get(img)
  if (credit) {
    const s = document.createElement(credit.page ? 'button' : 'div')
    s.textContent = line(credit, words)
    s.style.cssText = `position:relative;border:0;padding:2px 8px;background:none;color:#ffffffb0;font:inherit;font-size:13px;${credit.page ? 'cursor:pointer;text-decoration:underline;text-underline-offset:3px' : ''}`
    if (credit.page) {
      s.title = words.openSource
      s.addEventListener('click', () => open(credit.page!))
    }
    box.append(s)
  }
  const was = document.activeElement as HTMLElement | null
  document.body.append(box)
  const ms = motionOn() ? 1 : 0
  const go = (home: boolean): Animation => {
    const r = big.getBoundingClientRect()
    const s = Math.max(from.w / r.width, from.h / r.height) || 1
    const cx = Math.max(0, (r.width * s - from.w) / 2 / s)
    const cy = Math.max(0, (r.height * s - from.h) / s)
    const k = [
      { transform: `translate(${from.x - r.x - r.width / 2}px,${from.y - r.y - r.height / 2 + cy * s * (0.5 - at)}px) scale(${s})`, clipPath: `inset(${cy * at}px ${cx}px ${cy * (1 - at)}px round 8px)` },
      { transform: 'none', clipPath: 'inset(0 round 10px)' },
    ]
    const o = [{ opacity: 0 }, { opacity: 1 }]
    for (const e of box.children) if (e !== big) e.animate(home ? o.reverse() : o, { duration: ms * 240, fill: 'both' })
    return big.animate(home ? k.reverse() : k, { duration: ms * (home ? 260 : 380), easing: EASE, fill: 'both' })
  }
  let over = false
  const end = () => {
    if (over) return
    over = true
    removeEventListener('keydown', key, true)
    go(true).onfinish = () => {
      box.remove()
      was?.focus?.({ preventScroll: true })
    }
  }
  const key = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return
    e.preventDefault()
    e.stopImmediatePropagation()
    end()
  }
  addEventListener('keydown', key, true)
  box.addEventListener('click', end)
  box.focus({ preventScroll: true })
  big.decode().catch(() => {}).then(() => go(false))
}
