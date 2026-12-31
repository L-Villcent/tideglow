// QuickJS has no Intl, so toLocaleString() would not group digits. Models use it all the time: the common part of it is here
Number.prototype.toLocaleString = function (_locale, o) {
  const x = Number(this), s = o || {}
  if (!Number.isFinite(x)) return String(x)
  const pct = s.style === 'percent', max = s.maximumFractionDigits ?? Math.max(s.minimumFractionDigits ?? 0, pct ? 0 : 3)
  let [i, f = ''] = Math.abs(pct ? x * 100 : x).toFixed(Math.min(20, max)).split('.')
  while (f.length > (s.minimumFractionDigits ?? 0) && f.endsWith('0')) f = f.slice(0, -1)
  if (s.useGrouping !== false) i = i.replace(/\B(?=(\d{3})+$)/g, ',')
  const cur = s.style === 'currency' ? ({ CNY: '¥', USD: '$', EUR: '€', JPY: '¥', GBP: '£' }[s.currency] ?? s.currency + ' ') : ''
  return (x < 0 ? '-' : '') + cur + i + (f ? '.' + f : '') + (pct ? '%' : '')
}
// Shared by all components: many ways of writing the same thing become one, so whatever a model comes up with is understood
globalThis.tg = {
  /** Questions of the form being drawn, see Form and FormSend */
  form: null,
  // Does the art bring its own ground (its first shape fills the canvas, or it is a photo)? Then it goes edge to edge
  full: (a) => {
    if (!a || typeof a !== 'object') return false
    if (typeof a.tag === 'function') return a.tag === Picture
    if (a.tag !== 'svg') return false
    const box = String(a.props.viewBox ?? '').split(/[\s,]+/).map(Number), kids = tg.arr(a.props.children)
    let first = kids[0]
    while (first && first.tag === 'g') first = tg.arr(first.props.children)[0]
    if (!first || first.tag !== 'rect' || !first.props.fill || first.props.fill === 'none') return false
    const big = (v, n) => v === '100%' || Number(v) >= n * 0.96
    return big(first.props.width, box[2]) && big(first.props.height, box[3])
  },
  arr: (x) => (x == null || x === false || x === true ? [] : Array.isArray(x) ? x.flat(9).filter((v) => v != null && v !== false && v !== true) : [x]),
  one: (o) => {
    if (o == null || typeof o !== 'object' || o.tag && o.props) return { label: o, key: o }
    const label = o.label ?? o.title ?? o.name ?? o.text ?? o.value
    return { label, key: o.value ?? o.id ?? label, note: o.note ?? o.desc ?? o.description ?? o.caption, tag: o.tag ?? o.badge, art: o.art ?? o.image ?? o.picture ?? o.preview }
  },
  num: (v) => {
    if (v && typeof v === 'object') v = v.value ?? v.y
    const x = typeof v === 'string' ? parseFloat(v.replace(/[,，¥$€£\s]/g, '')) : v
    return typeof x === 'number' && Number.isFinite(x) ? x : null
  },
  fmt: (n) => (n == null ? tg.t('noData') : (+n.toPrecision(12)).toLocaleString()),
  words: {},
  t: (key, o) => {
    let s = String(tg.words[key] ?? key)
    if (o && s.includes('|')) s = s.split('|')[o.n === 1 ? 0 : 1]
    return s.replace(/\{(\w+)\}/g, (_, k) => String(o?.[k] ?? ''))
  },
  // "Day 1: Old town" becomes a small line and a large one
  split: (t) => {
    const m = typeof t === 'string' && /^(第.{1,3}[天步周站章]|方案\s?.|周[一二三四五六日]|\d{1,2}[月日点].{0,3}|(?:Day|Week|Step|Stop|Part|Plan|Option|Stage)\s\w{1,5}|(?:Mon|Tues?|Wed(?:nes)?|Thu(?:rs)?|Fri|Sat(?:ur)?|Sun)(?:day)?)\s?([：:·–—])\s*(.+)$/i.exec(t)
    // "Tue–Wed" is one thing
    return m && !(/[–—]/.test(m[2]) && /^(?:mon|tue|wed|thu|fri|sat|sun|周|第|\d)/i.test(m[3])) ? [m[1], m[3]] : [null, t]
  },
  // Ticks that read well: multiples of 1, 2, 2.5, 5, four or five of them
  ticks: (lo, hi, want = 4) => {
    if (hi === lo) { hi += Math.abs(hi) * 0.1 || 1; lo -= lo ? Math.abs(lo) * 0.1 : 0 }
    const raw = (hi - lo) / want, p = 10 ** Math.floor(Math.log10(raw))
    const step = [1, 2, 2.5, 5, 10].map((k) => k * p).find((s) => s >= raw * 0.999)
    const a = Math.floor(lo / step + 1e-9), b = Math.ceil(hi / step - 1e-9)
    return Array.from({ length: b - a + 1 }, (_, i) => +((a + i) * step).toPrecision(10))
  },
}
// Tones by any name become one of four
tg.tone = (t) => {
  t = String(t ?? '').toLowerCase()
  return /^(good|success|green|positive|up|ok|done|safe)$/.test(t) ? 'good' : /^(bad|danger|error|red|negative|down|fail|failed|critical)$/.test(t) ? 'bad' : /^(warn|warning|caution|amber|orange|yellow|pending)$/.test(t) ? 'warn' : /^(accent|primary|info|blue|key|main|strong)$/.test(t) ? 'accent' : undefined
}
tg.has = (x) => x != null && x !== false && x !== '' && !(Array.isArray(x) && !x.length)
tg.isEl = (x) => !!x && typeof x === 'object' && 'tag' in x && 'props' in x
/** One item: title, text, value on the right, badge, picture, items of its own */
tg.item = (o) => {
  if (o == null || typeof o !== 'object' || tg.isEl(o)) return { title: o }
  if (Array.isArray(o)) return { title: o[0], text: o[1], value: o[2] }
  const title = o.title ?? o.label ?? o.name ?? o.term ?? o.q ?? o.question
  const text = o.text ?? o.note ?? o.desc ?? o.description ?? o.detail ?? o.subtitle ?? o.caption
  return {
    ...o,
    title: title ?? text,
    text: title == null ? undefined : text,
    value: o.value ?? o.amount ?? o.price ?? o.right,
    mark: o.tag ?? o.badge,
    tone: tg.tone(o.tone ?? o.color ?? o.status),
    art: o.art ?? o.picture ?? o.image ?? o.photo ?? o.preview,
    time: o.time ?? o.when ?? o.date ?? o.at ?? o.year,
    kids: o.children ?? o.items ?? o.nodes,
    link: o.link ?? o.url ?? o.href,
  }
}
tg.items = (props, ...more) => {
  for (const k of ['items', 'data', 'rows', ...more]) if (Array.isArray(props[k])) return props[k].filter((x) => x != null && x !== false).map(tg.item)
  return tg.arr(props.children).filter((x) => typeof x !== 'string' || x.trim()).map(tg.item)
}
/** Hours as a time of day: 21.5 → 21:30, 25 → 1:00 */
tg.clock = (x) => { const m = Math.round((((x % 24) + 24) % 24) * 60) % 1440; return Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0') }
/** Currencies go in front of the number, other units behind it */
tg.cur = (u) => /^(?:[A-Z]{0,3}[$€£¥₹₩])$/.test(String(u ?? ''))
tg.unit = (v, u) => (!u ? v : tg.cur(u) ? (/^-/.test(v) ? '-' + u + String(v).slice(1) : u + v) : v + (/^[%°℃]/.test(u) ? '' : ' ') + u)
/** A number with its unit. Years get no comma */
tg.val = (v, unit) => tg.unit(typeof v === 'number' ? (unit === '年' || (!unit && Number.isInteger(v) && v >= 1900 && v <= 2100) ? String(v) : tg.fmt(v)) : v, unit)
/** Amounts in a kitchen: whole, half, quarter */
tg.amount = (n) => {
  if (!Number.isFinite(n)) return ''
  if (n >= 20) return tg.fmt(Math.round(n / 5) * 5 === Math.round(n) ? Math.round(n) : Math.round(n))
  if (n >= 10) return tg.fmt(Math.round(n * 2) / 2)
  const near = Math.round(n * 4) / 4, whole = Math.floor(near), part = near - whole
  if (n >= 0.2 && Math.abs(near - n) < 0.05) return (whole || !part ? whole : '') + (part === 0.5 ? '½' : part === 0.25 ? '¼' : part === 0.75 ? '¾' : '')
  return tg.fmt(+n.toFixed(n < 1 ? 2 : 1))
}
tg.names = (key) => tg.t(key).split(' ')
tg.month = (y, m) => tg.t('month', { y, m, name: tg.names('months')[m - 1] })
tg.date = (m, d, short) => { const name = tg.names('months')[m - 1] ?? ''; return tg.t(short ? 'shortDate' : 'date', { m, d, name, short: name.slice(0, 3) }) }
tg.weekdays = (sun) => { const w = tg.names('weekdays'); return sun ? [w[6], ...w.slice(0, 6)] : w }
const CLOCK = /^(\d{1,2})(?:[:：](\d{2}))?\s*(?:([ap])\.?m\.?)?$/i, MONTH = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ')
tg.isClock = (v) => { const m = CLOCK.exec(String(v ?? '').trim()); return !!m && !!(m[2] || m[3]) }
/** Times, dates and numbers as something to compare; null if it is none of these */
tg.when = (v) => {
  if (typeof v === 'number') return v
  const s = String(v ?? '').trim(), year = new Date().getUTCFullYear(), on = (y, m, d) => Date.UTC(y, m - 1, d) / 864e5
  let m = CLOCK.exec(s)
  if (m && (m[2] || m[3])) return (m[3] ? (+m[1] % 12) + (/p/i.test(m[3]) ? 12 : 0) : +m[1]) + (m[2] ?? 0) / 60
  m = /^(\d{4})[-/.年](\d{1,2})(?:[-/.月](\d{1,2})日?|月)?$/.exec(s)
  if (m) return on(+m[1], +m[2], +(m[3] ?? 1))
  m = /^(\d{1,2})[-/月](\d{1,2})日?$/.exec(s)
  if (m) return on(year, +m[1], +m[2])
  m = /^([a-z]{3})[a-z]*\.?\s+(\d{1,2})(?:,?\s+(\d{4}))?$/i.exec(s) ?? (/^(\d{1,2})\s+([a-z]{3})[a-z]*\.?(?:\s+(\d{4}))?$/i.exec(s) || []).map((x, i, a) => (i === 1 ? a[2] : i === 2 ? a[1] : x))
  const mo = m[1] ? MONTH.indexOf(m[1].toLowerCase()) : -1
  if (mo >= 0) return on(+(m[3] ?? year), mo + 1, +m[2])
  return /^-?\d+(\.\d+)?$/.test(s) ? +s : null
}
/** About how wide a line is; 1 is one CJK character */
tg.wide = (s) => Array.from(String(s ?? '')).reduce((w, c) => w + (c > '\u2e80' ? 1 : /[A-Z@MW]/.test(c) ? 0.68 : /[ilj.,:;'|! ]/.test(c) ? 0.3 : 0.54), 0)
/** Break a text into lines of that width, words stay whole */
tg.wrap = (s, max, most = 3) => {
  const out = []
  let line = ''
  for (const w of String(s ?? '').match(/[\u2e80-\uffff]|[^\s\u2e80-\uffff]+|\s+/g) ?? []) {
    if (line && tg.wide(line + w) > max && w.trim() && !/^[，。、；：！？）》」]$/.test(w)) { out.push(line.trim()); line = '' }
    line += w
  }
  if (line.trim()) out.push(line.trim())
  if (out.length > most) { out.length = most; out[most - 1] = out[most - 1].replace(/.$/, '…') }
  return out
}
/** Which item is meant: by number or by name */
tg.find = (list, v, key = 'title') => (v == null ? -1 : typeof v === 'number' ? v : list.findIndex((x) => x[key] === v || x.id === v || x.value === v))
tg.hue = (i) => 'var(--c' + ((i % 6) + 1) + ')'
/** Trip, Nearby, Directions, Place: whatever way they were written becomes one form in data-tg-map, drawn by the map outside of the frame.
 * Without a map the names stay as a list */
tg.cut = (x, n) => { const s = x == null || typeof x === 'object' ? '' : String(x).replace(/\s+/g, ' ').trim(); return s ? s.slice(0, n) : undefined }
/** How long to stay, in minutes: 90, '90 min', '1.5 hours', '1 h 30 min', '1 小时 30 分' */
tg.mins = (v) => {
  if (typeof v === 'number') return Number.isFinite(v) && v >= 0 ? Math.min(1440, Math.round(v)) : undefined
  const s = String(v ?? ''), h = /([\d.]+)\s*(?:个)?(?:小时|h)/i.exec(s), m = /([\d.]+)\s*(?:分|m)/i.exec(s)
  if (h || m) return Math.min(1440, Math.round((h ? +h[1] * 60 : 0) + (m ? +m[1] : 0) + (h && /半/.test(s) ? 30 : 0)))
  if (/半\s*(?:个)?小时|half an hour/i.test(s)) return 30
  if (/^an hour/i.test(s.trim())) return 60
  return /^\s*[\d.]+\s*$/.test(s) ? Math.min(1440, Math.round(+s)) : undefined
}
tg.go = (v) => { const s = String(v ?? '').toLowerCase(); return /骑|bik|cycl/.test(s) ? 'bike' : /地铁|公交|公共|巴士|火车|电车|transit|metro|subway|tube|bus|train|rail|tram/.test(s) ? 'transit' : /车|\bcar|driv|taxi/.test(s) ? 'car' : /走|步|徒|walk|foot|hik/.test(s) ? 'foot' : undefined }
tg.spot = (o, city) => {
  if (o == null || typeof o === 'boolean') return null
  if (typeof o !== 'object') return tg.cut(o, 80) ? { name: tg.cut(o, 80), city: tg.cut(city, 40) } : null
  const name = tg.cut(o.name ?? o.title ?? o.place ?? o.label, 80)
  if (!name) return null
  const tag = tg.cut(o.tag ?? o.type ?? o.badge, 48), kind = String(o.kind ?? o.group ?? o.category ?? o.tag ?? o.type ?? '').toLowerCase()
  return { name, local: tg.cut(o.local ?? o.native ?? o.original ?? o.en, 80), city: tg.cut(o.city ?? city, 40), text: tg.cut(o.text ?? o.note ?? o.desc ?? o.description, 160), stay: tg.mins(o.stay ?? o.duration ?? o.minutes), tag, hours: tg.cut(o.hours ?? o.open, 40), page: tg.cut(o.page, 500), kind: /咖啡|甜品|茶|饮|cafe|café|coffee|\btea\b|dessert|bakery/.test(kind) ? 'cafe' : /吃|餐|饭|面|菜|食|料理|寿司|\beat|food|restaurant|dining|\bbar\b/.test(kind) ? 'eat' : 'see', wip: o.wip ? 1 : undefined }
}
tg.map = (props, spec, rows) => <figure className="tg-map" data-tg-map={JSON.stringify({ ...spec, title: tg.cut(props.title, 60), wip: props.wip ? 1 : undefined })} data-kind={spec.kind}>
  <div className="tg-map-t">{props.title && <h4 className="tg-h">{props.title}</h4>}{rows.filter((g) => g.list.length).map((g, i) => <div key={i}>{g.name && <small>{g.name}</small>}<ol>{g.list.map((x, k) => <li key={k}><b>{x.name}</b>{x.text && <span>{x.text}</span>}</li>)}</ol></div>)}</div>
</figure>
/** Derive, Formula, FormulaChart: what was written goes as it is into data-tg-sum. It is checked and drawn outside of the frame (@tideglow/math); functions
 * and the like do not survive that. Without that package the source stays as a list */
tg.tex = (p) => p.tex ?? p.latex ?? p.formula ?? p.math ?? (typeof p.children === 'string' ? p.children : undefined)
tg.signs = (v) => (Array.isArray(v) ? v : v && typeof v === 'object' ? Object.entries(v).map(([id, x]) => ({ id, ...(x && typeof x === 'object' ? x : { value: x }) })) : []).filter((x) => x && typeof x === 'object').map((x) => ({ t: x.sym ?? x.symbol ?? x.tex ?? x.id, n: [x.name ?? x.label, x.value != null && String(x.value) + (x.unit ? ' ' + x.unit : '')].filter(Boolean).join(' · ') }))
tg.sum = (props, spec, rows) => {
  let raw = ''
  try { raw = JSON.stringify({ ...spec, title: tg.cut(props.title, 90), note: tg.cut(props.note ?? props.subtitle, 160), wip: props.wip ? 1 : undefined }) } catch {}
  return <figure className="tg-sum" data-tg-sum={raw.length > 12000 ? '' : raw} data-kind={spec.kind}>
    <div className="tg-sum-t">{props.title && <h4 className="tg-h">{props.title}</h4>}<ol>{rows.filter((x) => typeof x.t === 'string' || typeof x.t === 'number').slice(0, 20).map((x, i) => <li key={i}><code>{String(x.t)}</code>{typeof x.n === 'string' && x.n && <span>{x.n}</span>}</li>)}</ol></div>
  </figure>
}
