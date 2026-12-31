// A formula and its graph. Point at a piece of the formula, and what it does lights up in the graph. Sliders move the curve while the axes stay.
import { auto, compile, type Fn, fmt, lets, places, template, ticks } from './calc'
import { fitBig } from './formula'
import { compose } from './marks'
import { el, fitNumbers, type Lit, Part, put, slider, type Slide } from './part'
import { type ChartSpec, type Mark, rangeOf, tickText, yTicks } from './spec'

const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!)
/** About how wide a label will be */
const wideOf = (s: string): number => [...s].reduce((n, c) => n + (c > '\u2e80' ? 12.5 : 6.6), 0)
interface Ready {
  m: Mark
  band: Fn | null
  span: [Fn, Fn] | null
  point: [Fn, Fn] | null
  label: ReturnType<typeof template>
}
interface Col {
  el: HTMLElement
  sym: HTMLElement
  name: HTMLElement
  num: HTMLElement
  unit: HTMLElement
  sl: Slide
}
let seq = 0

export class Chart extends Part<ChartSpec> {
  private readonly big = el('div', 'big gr-f')
  private readonly box = el('span', 'kx big-i')
  private readonly plot = el('div', 'gr')
  private readonly svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  private readonly read = el('div', 'gr-r')
  private readonly row = el('div', 'mn gr-v')
  private readonly cols = new Map<string, Col>()
  private readonly clip = `gr${++seq}`
  private v: Record<string, number> = {}
  private f: Fn | null = null
  private fillLets: (e: Record<string, number>) => void = () => {}
  private marks: Ready[] = []
  private range: [number, number] = [0, 1]
  private w = 0
  private x0 = 30
  private at: number | null = null
  private k: string | undefined

  constructor(...a: ConstructorParameters<typeof Part<ChartSpec>>) {
    super(...a)
    this.big.append(this.box)
    this.plot.append(this.svg, this.read)
    this.el.append(this.head, this.big, this.plot, this.row)
    this.el.addEventListener('pointerover', (e) => this.hot((e.target as Element).closest?.<HTMLElement>('[data-s]')?.dataset.s))
    this.el.addEventListener('pointerleave', () => this.hot())
    this.plot.addEventListener('pointermove', (e) => {
      this.at = e.clientX - this.plot.getBoundingClientRect().left
      this.point()
    })
    this.plot.addEventListener('pointerleave', () => {
      this.at = null
      this.point()
    })
    this.take(this.spec)
  }

  protected fill(): void {
    const s = this.spec
    this.big.hidden = !s.tex
    if (s.tex) put(this.box, compose(s.tex, s.vars.map((x) => ({ id: x.id, sym: x.sym })), s.whole), true)
    for (const x of s.vars) this.v[x.id] = this.env.kept[`v.${x.id}`] ?? x.value ?? x.min
    const l = lets(s.lets, [...s.vars.map((x) => x.id), s.x.id])
    this.fillLets = l.fill
    this.f = compile(s.y, l.names)
    // Marks do not depend on where on the axis one is, except for bands
    const two = (p?: [string, string]): [Fn, Fn] | null => {
      const [a, b] = [compile(p?.[0], l.names), compile(p?.[1], l.names)]
      return a && b ? [a, b] : null
    }
    this.marks = s.marks.map((m) => ({ m, band: compile(m.band, l.names), span: two(m.span), point: two(m.point), label: template(m.label, l.names) }))
    this.range = rangeOf(s)
    this.plot.hidden = !this.f
    this.row.hidden = !s.vars.length
    this.row.dataset.c = String(Math.min(s.vars.length > 4 ? 3 : 4, Math.max(1, s.vars.length)))
    for (const [id, c] of this.cols) if (!s.vars.some((x) => x.id === id)) c.el.remove(), this.cols.delete(id)
    for (const x of s.vars) {
      const c = this.cols.get(x.id) ?? this.col(x.id)
      put(c.sym, x.sym)
      if (c.name.textContent !== x.name) c.name.textContent = x.name
      if (c.unit.textContent !== x.unit) c.unit.textContent = x.unit
      c.sl.set(x.min, x.max, x.step, this.v[x.id]!)
      c.sl.el.setAttribute('aria-label', x.name || x.sym)
    }
    this.w = 0
  }
  private col(id: string): Col {
    const e = el('div', 'mn-c')
    const top = el('small', 'mn-t')
    const [sym, name, line, num, unit, slot] = [el('span', 'kx'), el('span'), el('strong'), el('span'), el('em'), el('div', 'mn-s')]
    const c: Col = { el: e, sym, name, num, unit, sl: slider(id, (v) => ((this.v[id] = this.env.kept[`v.${id}`] = v), this.draw())) }
    top.append(sym, name)
    line.append(num, unit)
    slot.append(c.sl.el)
    e.append(top, line, slot)
    e.dataset.s = id
    this.row.append(e)
    this.cols.set(id, c)
    return c
  }

  private env1(x?: number): Record<string, number> {
    const e: Record<string, number> = { ...this.v, [this.spec.x.id]: x ?? this.spec.x.min }
    this.fillLets(e)
    return e
  }
  private value(f: Fn, x?: number): number {
    return f(this.env1(x))
  }
  private hot(k?: string): void {
    if (k === this.k) return
    this.k = k
    for (const c of this.el.querySelectorAll<HTMLElement>('[data-s]')) c.toggleAttribute('data-hot', c.dataset.s === k)
    this.show()
  }
  /** Lights up what is pointed at */
  private show(): void {
    const on = this.k !== undefined && this.marks.some((r) => r.m.of === this.k)
    this.svg.querySelectorAll<SVGElement>('[data-i]').forEach((g) => {
      const r = this.marks[Number(g.dataset.i)]!
      const uses = !!r.m.band && !!this.k && new RegExp(`\\b${this.k}\\b`).test(r.m.band)
      g.toggleAttribute('data-on', r.m.of === this.k)
      g.toggleAttribute('data-near', on && uses)
    })
    const whole = this.marks.some((r) => r.m.of === this.k && r.band && this.spec.whole.some((x) => x.id === this.k))
    this.svg.toggleAttribute('data-dim', whole)
  }

  layout(): void {
    fitBig(this.big, this.box)
    const w = this.plot.clientWidth
    if (w && w !== this.w) {
      this.w = w
      fitNumbers(this.row)
      this.draw()
    }
    this.env.changed()
  }

  private draw(): void {
    const s = this.spec
    let long = false
    for (const x of s.vars) {
      const c = this.cols.get(x.id)!
      const t = fmt(this.v[x.id]!, x.d)
      if (c.num.textContent !== t) (long ||= c.num.textContent!.length !== t.length), (c.num.textContent = t)
      c.sl.el.setAttribute('aria-valuetext', `${c.num.textContent} ${x.unit}`.trim())
    }
    if (long) fitNumbers(this.row)
    const { f, w } = this
    if (!f || !w) return
    const H = this.plot.clientHeight
    const [lo, hi] = this.range
    const { min, max } = s.x
    const ys = yTicks(lo, hi)
    const yt = ys.map((y) => (Math.abs(y) >= 1e6 ? auto(y) : fmt(y, tickText(y, ys))))
    this.x0 = Math.max(24, 12 + Math.max(...yt.map((t) => t.length)) * 7)
    const spans = this.marks.some((m) => m.span)
    const [T, B] = [12, H - (spans ? 40 : 26)]
    const X = this.X
    const Y = (y: number) => B - ((y - lo) / (hi - lo)) * (B - T)
    this.Y = Y
    const N = Math.max(60, Math.round(w - this.x0))
    const big = (hi - lo) * 3
    const path = (g: Fn, sign = 1): string => {
      let d = ''
      let up = true
      let was = 0
      for (let i = 0; i <= N; i++) {
        const x = min + ((max - min) * i) / N
        const y = sign * this.value(g, x)
        // No line across a gap (1/x, tangent)
        if (!Number.isFinite(y) || y > hi + big || y < lo - big) {
          up = true
          continue
        }
        // A big jump: if the middle is not between the two, there is a gap
        if (!up && Math.abs(y - was) > (hi - lo) * 0.3) {
          const m = sign * this.value(g, x - (max - min) / N / 2)
          if (!(m >= Math.min(y, was) && m <= Math.max(y, was))) up = true
        }
        was = y
        d += `${up ? 'M' : 'L'}${X(x).toFixed(1)} ${Y(y).toFixed(1)}`
        up = false
      }
      return d
    }
    const area = (g: Fn): string => {
      const p: string[] = []
      const q: string[] = []
      for (let i = 0; i <= N; i += 2) {
        const x = min + ((max - min) * i) / N
        const y = this.value(g, x)
        if (!Number.isFinite(y)) continue
        const c = Math.min(hi + big, Math.max(lo - big, y))
        p.push(`${X(x).toFixed(1)} ${Y(c).toFixed(1)}`)
        q.unshift(`${X(x).toFixed(1)} ${Y(-c).toFixed(1)}`)
      }
      return p.length ? `M${[...p, ...q].join('L')}Z` : ''
    }
    const xs = ticks(min, max, w < 460 ? 3 : 5)
    const xd = Math.max(...xs.map(places))
    const zero = lo <= 0 && hi >= 0 ? Y(0) : B
    let o = ''
    xs.forEach((t, i) => (o += `<text x="${X(t).toFixed(1)}" y="${H - 3}" text-anchor="${i === xs.length - 1 && t > max - (max - min) * 0.04 ? 'end' : 'middle'}">${esc(fmt(t, xd) + (i === xs.length - 1 && s.x.unit ? ` ${s.x.unit}` : ''))}</text>`))
    ys.forEach((y, i) => (o += `<text x="${this.x0 - 10}" y="${(Y(y) + 4).toFixed(1)}" text-anchor="end">${yt[i]}</text>${Math.abs(Y(y) - zero) > 2 ? `<path class="gd" d="M${this.x0} ${Y(y).toFixed(1)}H${w - 8}"/>` : ''}`))
    o += `<path class="ax" d="M${this.x0} ${zero.toFixed(1)}H${w - 8}"/><clipPath id="${this.clip}"><rect x="${this.x0}" y="0" width="${w - this.x0}" height="${B + 6}"/></clipPath><g class="in" clip-path="url(#${this.clip})">`
    this.marks.forEach((r, i) => {
      if (r.band) o += `<g class="bd" data-i="${i}"><path class="ef" d="${area(r.band)}"/><path class="en" d="${path(r.band)}"/><path class="en" d="${path(r.band, -1)}"/></g>`
    })
    o += `<path class="cv" d="${path(f)}"/></g>`
    const env = this.env1()
    this.marks.forEach((r, i) => {
      const label = r.label?.(env) ?? ''
      const long = wideOf(label)
      if (r.point) {
        const [px, py] = [r.point[0](env), r.point[1](env)]
        if (Number.isFinite(px) && Number.isFinite(py) && px >= min && px <= max && py >= lo && py <= hi) {
          const [x, y] = [X(px), Y(py)]
          const left = x + 10 + long > w
          o += `<g class="mk" data-i="${i}"><path d="M${x} ${y}V${zero}"/><circle cx="${x}" cy="${y}" r="4"/><text x="${left ? x - 10 : x + 10}" y="${Math.max(12, y - 5)}" text-anchor="${left ? 'end' : 'start'}">${esc(label)}</text></g>`
        }
      }
      if (r.span) {
        const [a, b] = [r.span[0](env), r.span[1](env)].map((x) => Math.min(max, Math.max(min, x))) as [number, number]
        if (Number.isFinite(a) && Number.isFinite(b) && Math.abs(b - a) > 1e-12) {
          const y = B + 12
          const [l, q] = [X(Math.min(a, b)), X(Math.max(a, b))]
          const left = q + 8 + long > w
          const yb = this.value(f, Math.max(a, b))
          o += `<g class="mk" data-i="${i}"><path d="M${l} ${y - 4}v8M${l} ${y}H${q}M${q} ${y - 4}v8"/>${Number.isFinite(yb) && yb >= lo && yb <= hi ? `<path class="gu" d="M${q} ${y - 6}V${Y(yb).toFixed(1)}"/>` : ''}<text x="${left ? (l + q) / 2 : q + 8}" y="${left ? y - 8 : y + 4}" text-anchor="${left ? 'middle' : 'start'}">${esc(label)}</text></g>`
        }
      }
    })
    o += '<g class="pt"><path/><circle r="4.5"/></g>'
    this.svg.setAttribute('viewBox', `0 0 ${w} ${H}`)
    this.svg.innerHTML = o
    this.show()
    this.point()
  }
  private readonly X = (x: number): number => this.x0 + ((x - this.spec.x.min) / (this.spec.x.max - this.spec.x.min)) * (this.w - this.x0 - 8)
  private Y: (y: number) => number = () => 0

  /** Pointing at the graph: a line, a dot, and what it reads there */
  private point(): void {
    const g = this.svg.querySelector('.pt')
    if (!g || !this.f) return
    const { min, max, unit } = this.spec.x
    const t = this.at === null ? NaN : min + ((this.at - this.x0) / (this.w - this.x0 - 8)) * (max - min)
    const y = t >= min && t <= max ? this.value(this.f, t) : NaN
    const on = Number.isFinite(y) && y >= this.range[0] && y <= this.range[1]
    g.toggleAttribute('data-on', on)
    this.read.toggleAttribute('data-on', on)
    if (!on) return
    const [x, cy] = [this.X(t), this.Y(y)]
    g.firstElementChild!.setAttribute('d', `M${x} 6V${this.plot.clientHeight - 20}`)
    g.lastElementChild!.setAttribute('cx', String(x))
    g.lastElementChild!.setAttribute('cy', String(cy))
    const d = Math.max(places(+((max - min) / 100).toPrecision(1)), 0)
    const u = (n: string, unit: string) => (unit ? `${n} ${unit}` : n)
    this.read.textContent = `${u(fmt(t, Math.min(d, 4)), unit)}${this.env.say.comma}${u(auto(+y.toPrecision(3), this.env.say.none), this.spec.yUnit)}`
    const r = this.read.offsetWidth
    this.read.style.left = `${Math.min(this.w - r, Math.max(this.x0, x + 10 + r > this.w ? x - r - 10 : x + 10))}px`
  }

  parts(): HTMLElement[] {
    return [this.head, ...(this.big.hidden ? [] : [this.big]), ...(this.plot.hidden ? [] : [this.plot]), ...(this.row.hidden ? [] : [...this.cols.values()].map((c) => c.el))]
  }
  override lit(p: HTMLElement): Lit[] {
    return p === this.plot ? [p.getBoundingClientRect()] : super.lit(p)
  }
}
