// The photos on map cards. They come from where the pictures of the interface come from (`pictures` of createUI), or from AMap.
import type { CardsPort, Picture } from '@tideglow/ui'
import { btn, EASE, el } from './dom'
import { motionOn } from './motion'
import type { Spot } from './spec'
import css from './view.css'
import type { Photo } from './wire'
import type { Say } from './words'

export interface Shot {
  src: string
  name: string
  /** The sentence below the name */
  say: string
  /** Where it comes from, and the page about it */
  from: string
  page?: string
}
const https = (u: string | undefined): u is string => !!u && /^https?:\/\//.test(u)
const source = (c: Picture['credit']): string => (c ? [c.author, c.license, c.name].filter(Boolean).join(' · ') : '')

export class Pics {
  private readonly all = new Map<string, Promise<Shot | null>>()
  constructor(private readonly picture: CardsPort['picture'], private readonly say: Say) {}
  private once(key: string, find: () => Promise<Shot | null>): Promise<Shot | null> {
    let p = this.all.get(key)
    if (!p) this.all.set(key, (p = find().catch(() => null)))
    return p
  }
  of(s: Spot): Promise<Shot | null> {
    return this.once(JSON.stringify([s.name, s.local, s.page]), async () => {
      const r = await this.picture({ query: s.name, en: s.local ?? '', page: s.page ?? '' })
      return r && { src: r.src, name: s.name, say: s.text ?? '', from: source(r.credit), ...(https(r.credit?.page) ? { page: r.credit.page } : {}) }
    })
  }
  /** Shown straight from AMap and not kept */
  amap(p: Photo, s: Spot): Promise<Shot | null> {
    return this.once(`amap ${p.url}`, async () => {
      const im = el('img')
      im.src = p.url
      await im.decode()
      return { src: p.url, name: s.name, say: p.title ?? s.text ?? '', from: this.say.t('amap') }
    })
  }
}

/** Photos in full size, over the whole page: back and forth, small ones below. Grows out of the one that was pressed */
export function viewer(w: Say, look: { dark: boolean; vars: [string, string][] }, all: readonly Shot[], at: number, from: HTMLElement, open: (url: string) => void): void {
  if (!all.length) return
  let c = at
  const back = (from.getRootNode() as ShadowRoot | Document).activeElement as HTMLElement | null
  const host = el('div')
  host.style.cssText = 'position:fixed;inset:0;z-index:2147483000'
  const root = host.attachShadow({ mode: 'open' })
  const sheet = new CSSStyleSheet()
  sheet.replaceSync(css)
  root.adoptedStyleSheets = [sheet]
  const v = el('div', 'v')
  v.toggleAttribute('data-dark', look.dark)
  for (const [k, x] of look.vars) v.style.setProperty(k, x)
  v.tabIndex = -1
  v.setAttribute('role', 'dialog')
  v.setAttribute('aria-modal', 'true')
  v.setAttribute('aria-label', w.t('photos'))
  const stage = el('div', 's')
  const cap = el('div', 'c')
  const name = el('b')
  const say = el('span')
  const src = el('button')
  src.type = 'button'
  cap.append(name, say, src)
  const row = el('div', 'r')
  const thumbs = all.map((s, i) => {
    const b = btn('', null, s.name, () => go(i))
    const im = el('img')
    im.src = s.src
    im.alt = ''
    b.append(im)
    return b
  })
  row.append(...thumbs)
  row.hidden = all.length < 2
  const prev = btn('a l', 'l', w.t('previous'), () => go(c - 1))
  const next = btn('a n', 'r', w.t('next'), () => go(c + 1))
  prev.hidden = next.hidden = all.length < 2
  v.append(stage, cap, row, btn('x', 'x', `${w.t('close')} (Esc)`, () => end()), prev, next)
  root.append(v)
  document.body.append(host)
  function go(to: number, first = false): void {
    const d = Math.sign(to - c) || 1
    c = (to + all.length) % all.length
    const s = all[c]!
    const im = el('img')
    im.src = s.src
    im.alt = s.name
    const old = [...stage.children]
    stage.append(im)
    if (first || !motionOn()) old.forEach((o) => o.remove())
    else {
      im.animate([{ opacity: 0, transform: `translateX(${d * 40}px)` }, { opacity: 1, transform: 'none' }], { duration: 380, easing: EASE })
      for (const o of old) o.animate([{ opacity: 1 }, { opacity: 0, transform: `translateX(${-d * 40}px)` }], { duration: 260, fill: 'forwards' }).onfinish = () => o.remove()
    }
    name.textContent = s.name
    say.textContent = s.say
    src.textContent = s.from
    src.hidden = !s.from
    src.disabled = !s.page
    src.title = s.page ? w.t('openSource') : ''
    thumbs.forEach((t, i) => t.setAttribute('aria-current', String(i === c)))
    thumbs[c]!.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }
  src.addEventListener('click', () => all[c]!.page && open(all[c]!.page!))
  let over = false
  const end = (): void => {
    if (over) return
    over = true
    removeEventListener('keydown', keys, true)
    if (motionOn()) v.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, fill: 'forwards' }).onfinish = () => host.remove()
    else host.remove()
    back?.focus?.({ preventScroll: true })
  }
  // On the window: whatever else on the page listens for these keys does not get them. Tab stays in here
  const keys = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') end()
    else if (e.key === 'ArrowLeft') go(c - 1)
    else if (e.key === 'ArrowRight') go(c + 1)
    else if (e.key === 'Tab') {
      const B = [...v.querySelectorAll<HTMLButtonElement>('button:not([disabled])')].filter((b) => b.offsetWidth)
      B[(B.indexOf(root.activeElement as HTMLButtonElement) + (e.shiftKey ? -1 : 1) + B.length) % B.length]?.focus()
    } else return
    e.preventDefault()
    e.stopImmediatePropagation()
  }
  addEventListener('keydown', keys, true)
  stage.addEventListener('click', (e) => e.target === stage && end())
  go(at, true)
  v.focus({ preventScroll: true })
  if (!motionOn()) return
  const im = stage.firstElementChild!
  const f = from.getBoundingClientRect()
  const r = im.getBoundingClientRect()
  im.animate([{ transform: `translate(${f.left + f.width / 2 - r.left - r.width / 2}px,${f.top + f.height / 2 - r.top - r.height / 2}px) scale(${f.width / r.width})` }, { transform: 'none' }], { duration: 460, easing: EASE })
  v.animate([{ backgroundColor: 'transparent' }, {}], 300)
}
