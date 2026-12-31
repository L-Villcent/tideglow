// A formula and each of its quantities. Point at a letter, and the quantity below lights up. Letters can be replaced by numbers, and any quantity can
// be worked out from the others. Without a calculation it only says what each letter is.
import { auto, compile, digits, type Fn, fmt, lets, solveFor, template } from './calc'
import { fly, leaves } from './letters'
import { compose, texNumber } from './marks'
import { el, fitNumbers, given, Part, put, slider, type Slide } from './part'
import type { FormulaSpec, Quantity } from './spec'

interface Col {
  el: HTMLElement
  sym: HTMLElement
  name: HTMLElement
  num: HTMLElement
  unit: HTMLElement
  ask: HTMLButtonElement
  slot: HTMLElement
  note: HTMLElement
  sl: Slide
  q: Quantity
}

export class Formula extends Part<FormulaSpec> {
  private readonly big = el('div', 'big')
  private readonly box = el('span', 'kx big-i')
  private readonly row = el('div', 'mn')
  private readonly seg = el('div', 'seg')
  /** The detail, when it is too long for its column */
  private readonly tail = el('small', 'mn-d')
  private long = false
  private readonly cols = new Map<string, Col>()
  private q: Quantity[] = []
  private env0: Record<string, number> = {}
  private v: Record<string, number | null> = {}
  private readonly wrote: Record<string, number | undefined> = {}
  private of = ''
  private digitsOn = false
  private calc: Fn | null = null
  private fillLets: (e: Record<string, number>) => void = () => {}
  private names: string[] = []
  private note: ReturnType<typeof template> = null
  private hotNow: string | undefined

  constructor(...a: ConstructorParameters<typeof Part<FormulaSpec>>) {
    super(...a)
    this.seg.setAttribute('role', 'group')
    this.seg.setAttribute('aria-label', this.env.say.ways)
    for (const [t, on] of [[this.env.say.letters, false], [this.env.say.numbers, true]] as const) {
      const b = el('button', '', t)
      b.type = 'button'
      b.addEventListener('click', () => void this.turn(on))
      this.seg.append(b)
    }
    this.head.append(this.seg)
    this.big.append(this.box)
    this.row.setAttribute('role', 'radiogroup')
    this.row.setAttribute('aria-label', this.env.say.wanted)
    this.el.append(this.head, this.big, this.row, this.tail)
    this.tail.hidden = true
    this.digitsOn = !!this.env.kept.num
    this.el.addEventListener('pointerover', (e) => this.hot((e.target as Element).closest?.<HTMLElement>('[data-s]')?.dataset.s))
    this.el.addEventListener('pointerleave', () => this.hot())
    this.take(this.spec)
  }

  protected fill(): void {
    const s = this.spec
    this.q = s.out ? [...s.vars, s.out] : [...s.vars]
    const l = lets(s.lets, s.vars.map((x) => x.id))
    this.names = [...l.names]
    this.fillLets = l.fill
    this.calc = s.out && s.vars.length && s.vars.every((x) => x.value !== undefined) ? compile(s.calc, l.names) : null
    if (s.out) this.names.push(s.out.id)
    this.note = this.calc ? template(s.detail, this.names) : null
    const moved = given(this.wrote, this.q)
    if (moved) {
      for (const x of this.q) this.v[x.id] = this.env.kept[`v.${x.id}`] ?? x.value ?? null
      this.last = {}
    }
    // What to solve for: chosen before, or asked for, otherwise the result
    if (this.calc) {
      const ask = s.solve && this.q.some((x) => x.id === s.solve) ? s.solve : s.out!.id
      const was = this.of
      this.of = this.q[this.env.kept.of ?? -1]?.id ?? ask
      // Solving backwards without being told the result: work it out from what is given first
      if (this.of !== s.out!.id && (this.v[s.out!.id] == null || (was !== this.of && s.out!.value === undefined && this.env.kept[`v.${s.out!.id}`] === undefined))) this.v[s.out!.id] = this.result()
      this.span(s.out!)
    }
    this.el.toggleAttribute('data-plain', !this.calc)
    this.seg.hidden = !this.calc
    this.row.hidden = !this.q.length
    this.row.dataset.c = String(this.q.length > 4 ? (this.q.length > 6 ? 4 : 3) : Math.max(1, this.q.length))
    for (const [id, c] of this.cols) if (!this.q.some((x) => x.id === id)) c.el.remove(), this.cols.delete(id)
    for (const x of this.q) {
      const c = this.cols.get(x.id) ?? this.col(x.id)
      c.q = x
      put(c.sym, x.sym)
      if (c.name.textContent !== x.name) c.name.textContent = x.name
      const u = x.value === undefined && !this.calc ? '' : x.unit
      if (c.unit.textContent !== u) c.unit.textContent = u
      const find = this.env.say.findOne.replace('{name}', x.short)
      c.ask.title = find
      c.ask.setAttribute('aria-label', find)
      c.ask.hidden = !this.calc
      if (c.el !== this.row.children[this.q.indexOf(x)]) this.row.append(c.el)
    }
    this.slots(false)
    this.paint()
  }
  private col(id: string): Col {
    const e = el('div', 'mn-c')
    const top = el('small', 'mn-t')
    const sym = el('span', 'kx')
    const name = el('span')
    const line = el('strong')
    const num = el('span')
    const unit = el('em')
    const ask = el('button', 'ask', this.env.say.find)
    const slot = el('div', 'mn-s')
    ask.type = 'button'
    ask.setAttribute('role', 'radio')
    ask.addEventListener('click', () => this.find(id))
    top.append(sym, name)
    line.append(num, unit, ask)
    e.append(top, line, slot)
    e.dataset.s = id
    const c: Col = { el: e, sym, name, num, unit, ask, slot, note: el('small', 'mn-n'), q: null!, sl: slider(id, (v) => this.drag(id, v)) }
    this.cols.set(id, c)
    return c
  }
  private drag(id: string, v: number): void {
    this.v[id] = this.env.kept[`v.${id}`] = v
    this.paint()
  }

  // —— calculating ——

  private result(over?: string, x = 0): number {
    const e = this.env0
    for (const q of this.spec.vars) e[q.id] = q.id === over ? x : (this.v[q.id] ?? NaN)
    this.fillLets(e)
    return this.calc!(e)
  }
  /** Works out the one that is asked for */
  private solve(): string {
    const out = this.spec.out!
    if (this.of === out.id) {
      const r = this.result()
      this.v[out.id] = Number.isFinite(r) ? r : null
    } else {
      const goal = this.v[out.id]
      const q = this.q.find((x) => x.id === this.of)!
      this.v[this.of] = goal == null ? null : solveFor((x) => this.result(this.of, x) - goal, q.min, q.max, this.last[this.of] ?? q.value ?? q.min)
    }
    const got = this.v[this.of]
    if (got == null) return this.env.say.none
    this.last[this.of] = got
    if (this.of !== out.id) this.result(this.of, got)
    this.env0[out.id] = this.v[out.id]!
    return this.note?.(this.env0) ?? ''
  }
  /** With two solutions, stay with the one from before */
  private last: Record<string, number> = {}
  /** No range given for the result: one that suits it */
  private span(o: Quantity): void {
    if (o.value !== undefined || o.max !== 2 || o.min !== 0) return
    const r = Math.abs(this.result())
    if (!Number.isFinite(r) || !r) return
    const p = 10 ** Math.floor(Math.log10(r * 2.5))
    o.max = [1, 2, 5, 10].map((k) => k * p).find((x) => x >= r * 2.5)!
    o.step = p / 100
    o.d = Math.max(0, -Math.round(Math.log10(o.step)))
    if (this.result() < 0) (o.min = -o.max), (o.max = 0)
  }

  // —— switching ——

  /** Which column has a slider and which one the detail */
  private slots(move: boolean): void {
    for (const [id, c] of this.cols) {
      const on = id === this.of
      const w = !this.calc ? null : on ? c.note : c.sl.el
      c.el.toggleAttribute('data-un', !!this.calc && on)
      c.ask.setAttribute('aria-checked', String(on))
      c.slot.hidden = !w
      if (!w || c.slot.firstChild === w) continue
      c.slot.replaceChildren(w)
      if (move && !this.still) w.animate([{ opacity: 0, transform: on ? 'none' : 'scaleX(.3)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.3,.7,.2,1)' })
    }
  }
  /** Another one is asked for: no number changes, only which one follows from which */
  private find(id: string): void {
    if (id === this.of || !this.calc) return
    const was = this.q.find((x) => x.id === this.of)!
    const v = this.v[was.id] ?? this.last[was.id] ?? was.min
    this.v[was.id] = this.env.kept[`v.${was.id}`] = +Math.min(was.max, Math.max(was.min, was.min + Math.round((v - was.min) / was.step) * was.step)).toFixed(9)
    this.of = id
    this.env.kept.of = this.q.findIndex((x) => x.id === id)
    this.slots(true)
    this.paint()
    this.env.changed()
  }
  private async turn(on: boolean): Promise<void> {
    if (on === this.digitsOn) return
    const from = leaves(this.box)
    this.digitsOn = on
    this.env.kept.num = on ? 1 : 0
    this.paint()
    if (!this.still) await fly(from, this.box, this.big, { ms: 620 })
  }

  // —— drawing ——

  /** Sliders have the places of their step, results may have more */
  private text(x: Quantity): string {
    const v = this.v[x.id]
    if (v == null) return '—'
    if (this.calc && x.id === this.of) {
      const d = digits(v)
      return fmt(v, Math.abs(v) >= 1000 ? x.d : d && Math.max(x.d, Math.min(d, 2)))
    }
    return fmt(v, x.d)
  }
  private source(): string {
    const signs = this.q.map((x) => ({ id: x.id, sym: x.sym }))
    const s = this.spec
    if (!this.digitsOn || !this.calc || this.q.some((x) => this.v[x.id] == null)) return compose(s.tex, signs)
    const env = this.env0
    const n = new Map(this.q.map((x) => {
      const f = x.sub ? (x.sub.includes('{') ? template(x.sub, this.names) : ((g) => g && ((e: typeof env) => auto(g(e))))(compile(x.sub, this.names))) : null
      return [x.id, texNumber(f?.(env) ?? this.text(x) + (x.unit === '%' ? '%' : ''))]
    }))
    return compose(s.tex, signs, [], n)
  }
  private paint(): void {
    const note = this.calc ? this.solve() : ''
    let long = false
    for (const x of this.q) {
      const c = this.cols.get(x.id)!
      const t = this.v[x.id] == null && !this.calc ? '' : this.text(x)
      if (c.num.textContent !== t) (long ||= c.num.textContent!.length !== t.length), (c.num.textContent = t)
      c.num.parentElement!.hidden = !t
      if (!this.calc) continue
      if (x.id === this.of) c.note.textContent = note
      else c.sl.set(x.min, x.max, x.step, this.v[x.id] ?? x.min)
      c.sl.el.setAttribute('aria-label', x.name || x.sym)
      c.sl.el.setAttribute('aria-valuetext', `${t} ${x.unit}`.trim())
    }
    if (long) fitNumbers(this.row)
    this.detail(note)
    const src = this.source()
    if (this.box.dataset.src !== src || this.marked !== this.of) {
      put(this.box, src, true)
      this.marked = this.of
      for (const c of this.box.querySelectorAll<HTMLElement>('[data-s]')) c.toggleAttribute('data-un', !!this.calc && c.dataset.s === this.of)
      this.hotNow = undefined
      this.scale()
    }
    this.seg.querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-pressed', String(!!i === this.digitsOn)))
  }
  private marked = ''
  private hot(k?: string): void {
    if (k === this.hotNow) return
    this.hotNow = k
    for (const c of this.el.querySelectorAll<HTMLElement>('[data-s]')) c.toggleAttribute('data-hot', c.dataset.s === k)
  }
  /** Wider than the card: smaller, down to 60 %, and then it can be scrolled */
  private scale(): void {
    fitBig(this.big, this.box)
  }
  /** Once below the columns it stays there until the width changes: nothing may jump while a slider is moved */
  private detail(note: string): void {
    const e = this.calc ? this.cols.get(this.of)?.note : undefined
    if (e && !this.long && e.clientWidth && e.scrollWidth > e.clientWidth + 1) (this.long = true), this.env.changed()
    if (e) e.textContent = this.long ? '' : note
    this.tail.hidden = !this.long || !note
    if (this.tail.textContent !== note) this.tail.textContent = note
  }
  private wide = 0
  layout(): void {
    this.scale()
    fitNumbers(this.row)
    if (this.wide !== this.el.clientWidth) {
      this.wide = this.el.clientWidth
      this.long = false
      const note = this.tail.textContent!
      this.detail(note)
      this.detail(note)
    }
    this.env.changed()
  }
  parts(): HTMLElement[] {
    return [this.head, this.big, ...(this.row.hidden ? [] : [...this.cols.values()].map((c) => c.el)), ...(this.tail.hidden ? [] : [this.tail])]
  }
}
export function fitBig(big: HTMLElement, box: HTMLElement): void {
  const w = big.clientWidth
  if (!w) return
  box.style.fontSize = ''
  const k = w / box.getBoundingClientRect().width
  box.style.fontSize = k < 1 ? `${(Math.max(0.6, k) * 100 - 0.5).toFixed(1)}%` : ''
  big.toggleAttribute('data-over', k < 0.6)
}
