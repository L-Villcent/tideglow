// 'Open on your phone': a button next to the title, and a code to scan. It changes with the day and the way to go. On a phone the button is the link itself.
import qrcode from 'qrcode-generator'
import { anim, btn, EASE, el, flag, icon } from './dom'
import { link, type Send } from './link'
import { motionOn } from './motion'
import type { Say } from './words'

/** Is this the phone already? iPads say they are a Mac */
const phone = (): boolean => /Android|iPhone|iPad|Mobile/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
const SIDE = 184
interface Grid {
  n: number
  on(x: number, y: number): boolean
}
/** Version 6 (41 squares) at least: with larger squares there would not be enough white around it */
function grid(text: string): Grid {
  let q = qrcode(6, 'M')
  try {
    q.addData(text, 'Byte')
    q.make()
  } catch {
    q = qrcode(0, 'L')
    q.addData(text, 'Byte')
    q.make()
  }
  const n = q.getModuleCount()
  return { n, on: (x, y) => x >= 0 && y >= 0 && x < n && y < n && q.isDark(y, x) }
}
/** The three large corners are drawn on their own, a little rounder */
const eye = (n: number, x: number, y: number): boolean => (x < 7 && y < 7) || (x >= n - 7 && y < 7) || (x < 7 && y >= n - 7)
class Code {
  readonly el = el('canvas')
  private readonly c = this.el.getContext('2d')!
  private g: Grid | null = null
  private px = 1
  private f = 0
  set(text: string): void {
    const g = grid(text)
    const was = this.g?.n === g.n ? this.g : null
    this.g = g
    this.px = Math.ceil((SIDE * devicePixelRatio) / g.n) + 1
    this.el.width = this.el.height = this.px * g.n
    cancelAnimationFrame(this.f)
    if (!motionOn()) return this.paint(1, g, null)
    const t0 = performance.now()
    const step = (t: number): void => {
      const k = Math.min(1, Math.max(0, t - t0) / 460)
      this.paint(k, g, was)
      if (k < 1) this.f = requestAnimationFrame(step)
    }
    this.paint(0, g, was)
    this.f = requestAnimationFrame(step)
  }
  /** Spreads from the top right, where the button is; squares both codes have do not move */
  private paint(k: number, g: Grid, was: Grid | null): void {
    const { c, px } = this
    const { n } = g
    c.clearRect(0, 0, px * n, px * n)
    c.fillStyle = '#26241f'
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        if (eye(n, x, y)) continue
        const on = g.on(x, y)
        const old = was?.on(x, y) ?? false
        if (!on && !old) continue
        const p = k >= 1 ? 1 : Math.max(0, Math.min(1, (k - ((n - 1 - x + y) / (2 * n - 2)) * 0.62) / 0.38))
        const a = on && old ? 1 : on ? p : 1 - p
        if (a <= 0) continue
        const s = a === 1 ? px : Math.round(px * (0.5 + 0.5 * a))
        c.globalAlpha = a
        c.fillRect(x * px + ((px - s) >> 1), y * px + ((px - s) >> 1), s, s)
      }
    c.globalAlpha = was ? 1 : Math.min(1, k * 3)
    for (const [x, y] of [[0, 0], [n - 7, 0], [0, n - 7]] as const)
      for (const [at, size, r, color] of [[0, 7, 1.8, '#26241f'], [1, 5, 1.1, '#fff'], [2, 3, 0.8, '#26241f']] as const) {
        c.fillStyle = color
        c.beginPath()
        c.roundRect((x + at) * px, (y + at) * px, size * px, size * px, r * px)
        c.fill()
      }
    c.globalAlpha = 1
  }
}

export class Phone {
  readonly el: HTMLButtonElement
  private pop: { el: HTMLElement; code: Code; big: HTMLElement; small: HTMLElement; url: string; off(): void } | null = null

  /** now: what a phone gets from this card; null: nothing yet. host: the card, and how far down in it */
  constructor(private readonly w: Say, private readonly now: () => Send | null, private readonly host: () => { el: HTMLElement; top: number }, private readonly go: (url: string) => void) {
    this.el = btn('mp-ph', 'phone', w.t('phone'), () => (this.pop ? this.shut() : this.open()))
    this.el.setAttribute('aria-expanded', 'false')
    this.el.hidden = true
  }
  /** Other places, another way to go */
  sync(ok: boolean): void {
    const w = ok ? this.now() : null
    this.el.hidden = !w
    if (!w) return this.shut()
    if (phone()) this.el.title = this.w.t('openIn', { app: this.app(w) })
    const p = this.pop
    const url = link(w)
    if (!p || p.url === url) return
    const first = !p.url
    p.url = p.el.dataset.url = url
    p.code.set(url)
    p.small.textContent = this.w.t('scan', { app: this.app(w) })
    if (p.big.textContent === w.say) return
    p.big.textContent = p.big.title = w.say
    if (!first) anim(p.big, [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 300 })
  }
  private app = (s: Send): string => this.w.t(s.to)
  private open(): void {
    const send = this.now()
    if (phone()) return void (send && this.go(link(send)))
    const { el: card, top } = this.host()
    const box = el('div', 'mp-qr')
    box.setAttribute('role', 'dialog')
    box.setAttribute('aria-label', this.w.t('phone'))
    const q = el('div', 'mp-qr-c')
    const code = new Code()
    q.append(code.el)
    const t = el('div', 'mp-qr-t')
    const big = el('b')
    const small = el('small')
    const copy = btn('mp-qr-b', 'copy', this.w.t('copyLink'), () => {
      navigator.clipboard.writeText(this.pop?.url ?? '').then(() => {
        flag(copy, 'data-ok', true)
        copy.title = this.w.t('copied')
        setTimeout(() => {
          flag(copy, 'data-ok', false)
          copy.title = this.w.t('copyLink')
        }, 1600)
      }, () => {})
    })
    copy.append(icon('ok'))
    t.append(big, small, copy)
    box.append(q, t)
    box.style.top = `${top}px`
    card.append(box)
    const away = (e: Event): void => {
      const P = e.composedPath()
      // Stays open for another day, another way to go or another source: the code changes with it
      if (P.includes(box) || P.includes(this.el) || (P.includes(card) && P.some((x) => x instanceof Element && x.matches('.tp-h, .wy-l, .wt, .nr-l, .nr-w, .vt, .mp-pv')))) return
      this.shut()
    }
    const esc = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopPropagation()
      this.shut()
      this.el.focus({ preventScroll: true })
    }
    addEventListener('pointerdown', away, true)
    addEventListener('keydown', esc, true)
    this.pop = {
      el: box, code, big, small, url: '',
      off: () => {
        removeEventListener('pointerdown', away, true)
        removeEventListener('keydown', esc, true)
      },
    }
    this.el.setAttribute('aria-expanded', 'true')
    this.sync(true)
    anim(box, [{ opacity: 0, scale: 0.9, transform: 'translateY(-6px)' }, { opacity: 1, scale: 1, transform: 'none' }], { duration: 260 })
  }
  shut(): void {
    const p = this.pop
    if (!p) return
    this.pop = null
    p.off()
    this.el.setAttribute('aria-expanded', 'false')
    const a = motionOn() ? p.el.animate([{ opacity: 1, scale: 1 }, { opacity: 0, scale: 0.97 }], { duration: 140, easing: EASE, fill: 'forwards' }) : null
    if (a) a.onfinish = () => p.el.remove()
    else p.el.remove()
  }
}
