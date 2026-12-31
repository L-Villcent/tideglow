// The two things at the bottom left of a map. 'Update': a paper plane and when this data was asked for; it flies while the server is asked and lands
// after it has finished its round. And for a single place that both services know: a switch between them.
import { btn, EASE, el, flag, sel } from './dom'
import { motionOn } from './motion'
import type { By } from './protocol'
import type { Say } from './words'

const ROUND_MS = 620
/** A plane over dots that go past below it */
class Plane {
  readonly el = sel('svg', { class: 'mp-lg', viewBox: '0 0 20 20', 'aria-hidden': 'true' })
  private readonly land = sel('g', { class: 'mp-gd' })
  private readonly wing = sel('g')
  private F: Animation[] = []
  constructor() {
    // Two of every dot, one step apart: the end of a round looks like its beginning
    for (const [x, y] of [[3, 12], [9, 18], [13, 8], [17, 15], [6, 4]] as const) for (const k of [0, 1]) this.land.append(sel('path', { d: `M${x + 20 * k},${y - 20 * k}l1.8,-1.8` }))
    this.wing.append(sel('path', { class: 'mp-w1', d: 'M16.6 3.4L3 9.2l4.9 2.4z' }), sel('path', { class: 'mp-w2', d: 'M16.6 3.4L7.9 11.6l.4 4.6 2.2-3.1 3.2 1.6z' }))
    this.el.append(this.land, this.wing)
  }
  fly(on: boolean): void {
    if (on && !this.F.length && motionOn()) {
      this.F = [
        this.land.animate([{ transform: 'none' }, { transform: 'translate(-20px,20px)' }], { duration: ROUND_MS, iterations: Infinity }),
        this.wing.animate([{ transform: 'none' }, { transform: 'translate(.7px,-.9px)' }, { transform: 'none' }], { duration: ROUND_MS, iterations: Infinity, easing: 'ease-in-out' }),
      ]
    } else if (!on) {
      for (const f of this.F.splice(0)) f.effect!.updateTiming({ iterations: (f.effect!.getComputedTiming().currentIteration ?? 0) + 1 })
    }
  }
}

export class Renew {
  readonly el: HTMLButtonElement
  private readonly t = el('span')
  private readonly plane = new Plane()
  private text: string

  /** what: the words for a pointer that rests on it */
  constructor(w: Say, go: () => void, private readonly what: () => string) {
    this.text = w.t('update')
    this.el = btn('mp-rn', null, this.text, go)
    this.t.append(el('i', '', this.text))
    this.el.append(this.plane.el, this.t)
    this.el.hidden = true
  }
  busy(on: boolean): void {
    flag(this.el, 'data-busy', on)
    this.plane.fly(on)
  }
  /** Other text, another place: slides all the way. big: in the middle and larger. soft: fades in the first time */
  put(text: string, big: boolean, soft = true): void {
    const b = this.el
    const tip = this.what()
    b.title = big ? '' : tip
    b.setAttribute('aria-label', big ? text : `${tip} · ${text}`)
    const was = b.hasAttribute('data-big')
    if (!b.hidden && this.text === text && was === big) return
    const seen = !b.hidden && b.isConnected && motionOn()
    const r0 = seen ? b.getBoundingClientRect() : null
    const old = this.t.lastElementChild!
    const now = el('i', '', text)
    const same = this.text === text
    this.text = text
    // The old text takes no room while the new one is measured
    this.t.replaceChildren(...(same ? [old] : [now]))
    flag(b, 'data-big', big)
    if (b.hidden) {
      b.hidden = false
      if (soft && b.isConnected && motionOn()) b.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300 })
      return
    }
    if (!r0?.width) return
    const r1 = b.getBoundingClientRect()
    if (!same) {
      this.t.prepend(old)
      old.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-12px)' }], { duration: 240, easing: EASE, fill: 'forwards' }).onfinish = () => old.remove()
      now.animate([{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: EASE })
    }
    if (Math.abs(r0.width - r1.width) + Math.abs(r0.left - r1.left) + Math.abs(r0.top - r1.top) < 1) return
    b.animate(
      [{ width: `${r0.width}px`, height: `${r0.height}px`, transform: `translate(${r0.left + r0.width / 2 - r1.left - r1.width / 2}px,${r0.top - r1.top}px)` }, { width: `${r1.width}px`, height: `${r1.height}px`, transform: 'none' }],
      { duration: was === big ? 300 : 620, easing: 'cubic-bezier(.35,.1,.15,1)' },
    )
  }
}

/** Whose data a place is shown with */
export class Switch {
  readonly el = el('div', 'mp-pv')
  private readonly b: Record<By, HTMLButtonElement>
  constructor(w: Say, pick: (k: By) => void) {
    this.el.setAttribute('role', 'group')
    this.el.setAttribute('aria-label', w.t('source'))
    const one = (k: By, name: string): HTMLButtonElement => {
      const b = btn('', null, name, () => pick(k))
      b.append(name)
      this.el.append(b)
      return b
    }
    this.b = { osm: one('osm', 'OpenStreetMap'), amap: one('amap', w.t('amap')) }
  }
  press(k: By): void {
    for (const q of ['osm', 'amap'] as const) this.b[q].setAttribute('aria-pressed', String(q === k))
  }
  busy(on: boolean): void {
    flag(this.el, 'data-busy', on)
  }
}
