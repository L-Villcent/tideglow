const given = props.series ?? props.data ?? props.values ?? []
// Still being written: leave out the series that is only half there
const src0 = props.wip && Array.isArray(given) ? given.filter((s) => !s?.wip || Array.isArray(s.values ?? s.data)) : given
const LK = ['date', 'label', 'day', 'x', 'month', 'time', 'name', '日期']
let labels = props.labels ?? props.dates ?? props.x, series
const isSeries = (s) => s && typeof s === 'object' && Array.isArray(s.values ?? s.data)
if (Array.isArray(src0) && src0.some(isSeries)) series = src0.filter(isSeries).map((s) => ({ name: s.name ?? s.label ?? s.title ?? '', nums: (s.values ?? s.data).map(tg.num), raw: s.values ?? s.data, unit: s.unit }))
else if (Array.isArray(src0) && src0[0] && typeof src0[0] === 'object') {
  const lk = LK.find((k) => k in src0[0]) ?? Object.keys(src0[0]).find((k) => typeof src0[0][k] === 'string')
  labels = labels ?? src0.map((d) => d[lk])
  const ks = Object.keys(src0[0]).filter((k) => k !== lk && src0.some((d) => typeof d[k] === 'number'))
  series = ks.map((k) => ({ name: k === 'value' || k === 'y' ? props.name ?? '' : k, nums: src0.map((d) => tg.num(d[k])) }))
} else series = [{ name: props.name ?? '', nums: (Array.isArray(src0) ? src0 : []).map(tg.num) }]
if (!labels) labels = tg.arr(series[0]?.raw).map((d) => d && typeof d === 'object' ? LK.map((k) => d[k]).find((v) => v != null) : null)
series = series.filter((s) => s.nums.some((v) => v != null)).slice(0, 4)
const wait = !series.length
if (wait && !props.wip) return <p className="tg-none">{tg.t('noData')}</p>
// Still being written: title, lines and dates first, the numbers grow in later
if (wait) series = [{ name: '', nums: tg.arr(labels).map(() => null) }]
const n = Math.max(1, ...series.map((s) => s.nums.length))
const raw = Array.from({ length: n }, (_, j) => String(labels[j] ?? j + 1))
// Series of very different size in one chart would press the small one flat: draw one below the other, each with its own scale
const tops = series.map((s) => Math.max(...s.nums.map((v) => Math.abs(v ?? 0))) || 1)
const sums = (j) => series.reduce((a, s) => a + Math.max(0, s.nums[j] ?? 0), 0)
const stack = BAR && !wait && series.length > 1 && !!(props.stacked ?? props.stack) && !series.some((s) => s.nums.some((v) => v < 0))
if (!stack && series.length > 1 && Math.max(...tops) / Math.min(...tops) > 5) return <div className="tg-many">{series.map((s, k) => {
  const Self = BAR ? BarChart : LineChart
  return <Self key={k} {...props} data={undefined} values={undefined} labels={raw} title={s.name || props.title} series={[{ name: s.name, values: s.nums, unit: s.unit }]} small foot={k === series.length - 1} />
})}</div>
// Dates sit at their true distance: missing days leave a gap
const day = raw.map((s) => { const m = /^(?:(\d{4})[-/.])?(\d{1,2})[-/.](\d{1,2})$/.exec(s); return m ? Date.UTC(+(m[1] ?? 2025), m[2] - 1, +m[3]) / 864e5 : null })
const gaps = day.slice(1).map((d, j) => d - day[j]), g = Math.min(...gaps)
const timed = n > 2 && day.every((d) => d != null) && g > 0 && gaps.some((x) => x !== g) && (day[n - 1] - day[0]) / g < 200
const slots = timed ? (day[n - 1] - day[0]) / g + 1 : n
const x = (j) => (((timed ? (day[j] - day[0]) / g : j) + 0.5) * 100) / slots
const years = new Set(raw.map((s) => s.slice(0, 4)))
const name = (j) => years.size === 1 && /^\d{4}-\d/.test(raw[j]) ? raw[j].slice(5) : raw[j]
const all = wait ? [0, 4] : stack ? raw.map((_, j) => sums(j)) : series.flatMap((s) => s.nums).filter((v) => v != null)
const base = props.baseline ?? props.average, bv = tg.num(base), bl = String((base && typeof base === 'object' ? base.label ?? base.text : '') ?? '')
if (bv != null) all.push(bv)
let lo = Math.min(...all), hi = Math.max(...all)
if (BAR || lo >= 0 && lo < hi * 0.5) lo = Math.min(0, lo)
if (BAR) hi = Math.max(0, hi)
const ticks = tg.ticks(lo, hi, props.small ? 2 : 4)
lo = ticks[0]; hi = ticks[ticks.length - 1]
const y = (v) => ((hi - v) * 100) / (hi - lo || 1)
const at = (v) => { if (typeof v === 'number' && !raw.includes(String(v))) return v; const s = String(v); return raw.findIndex((r, j) => r === s || name(j) === s || r.endsWith(s)) }
const marks = tg.arr(props.marks ?? props.mark ?? props.highlight).map((m) => m && typeof m === 'object' ? m : { at: m }).map((m) => ({ a: at(m.at ?? m.from ?? m.date ?? m.label ?? m.index), b: at(m.to ?? m.at ?? m.from ?? m.date ?? m.label ?? m.index), text: m.text ?? m.note ?? (m.at != null || m.from != null ? m.label : null) })).filter((m) => m.a >= 0 && m.b >= m.a && m.b < n)
const lit = (j) => marks.some((m) => j >= m.a && j <= m.b)
const unit = series[0].unit ?? props.unit ?? '', show = (v) => v == null ? tg.fmt(v) : tg.unit(tg.fmt(v), unit)
const wide = Math.max(...raw.map((_, j) => Array.from(name(j)).reduce((w, c) => w + (c > '\u2e80' ? 12 : 7), 14)))
const every = (px) => Math.max(1, Math.ceil(n / Math.max(2, Math.floor(px / wide))))
const e1 = every(640), e2 = every(270), one = series.length === 1
const top = one ? series[0].nums.indexOf(Math.max(...series[0].nums.filter((v) => v != null))) : -1
const says = marks.filter((m) => m.text)
const said = bv == null ? '' : bl.replace(/[,，]/g, '').includes(String(bv)) ? bl : (bl || tg.t('reference')) + ' ' + show(bv)
const half = 50 / slots, foot = props.small ? props.foot : true
return <figure className="tg-ch" data-bar={BAR} data-small={!!props.small} aria-label={props.title}>
  {(props.title || unit || !one) && <div className="tg-ch-h">{props.title && <h4>{props.title}</h4>}{unit && <small>{tg.t('unit', { unit })}</small>}
    {!one && <span className="tg-ch-k">{series.map((s, k) => <span key={k}><i data-k={k} />{s.name}</span>)}</span>}</div>}
  <div className="tg-ch-g">
    <div className="tg-ch-y" aria-hidden="true"><b>{wait ? '000' : ticks.map(tg.fmt).reduce((a, b) => a.length > b.length ? a : b)}</b>{!wait && ticks.map((t) => <span key={t} style={{ top: y(t) + '%' }}>{tg.fmt(t)}</span>)}</div>
    <div className="tg-ch-p">
      {ticks.map((t, k) => <hr key={k} data-zero={t === 0} style={{ top: y(t) + '%' }} />)}
      {marks.filter((m) => m.b > m.a && !BAR).map((m, k) => <div key={'b' + k} className="tg-ch-band" style={{ left: x(m.a) - half + '%', width: x(m.b) - x(m.a) + half * 2 + '%' }} />)}
      {BAR ? <div className="tg-ch-bars" data-lit={marks.length > 0}>{raw.map((_, j) => <div key={j} data-stack={stack} style={{ left: x(j) - half * 0.7 + '%', width: half * 1.4 + '%' }}>{stack ? series.map((s, k) => { if (!s.nums[j]) return null; const under = series.slice(0, k).reduce((a, q) => a + (q.nums[j] ?? 0), 0); return <i key={k} data-k={k} data-on={lit(j)} data-top={!series.slice(k + 1).some((q) => q.nums[j])} style={{ top: y(under + s.nums[j]) + '%', height: y(under) - y(under + s.nums[j]) + '%' }} /> }) : series.map((s, k) => s.nums[j] != null && <i key={k} data-k={k} data-on={lit(j)} data-neg={s.nums[j] < 0} style={{ top: Math.min(y(s.nums[j]), y(0)) + '%', height: Math.max(0.6, Math.abs(y(s.nums[j]) - y(0))) + '%' }} />)}</div>)}</div>
        : !wait && <svg viewBox="0 0 100 100" width="100%" height="100%" preserveAspectRatio="none" aria-hidden="true">{series.map((s, k) => {
          let d = '', gone = true, first = -1, last = 0
          s.nums.forEach((v, j) => { if (v == null) { gone = true; return } d += (gone ? 'M' : 'L') + x(j).toFixed(3) + ',' + y(v).toFixed(3); gone = false; if (first < 0) first = j; last = j })
          return <g key={k}>{one && !s.nums.includes(null) && <path className="tg-ch-area" d={d + 'L' + x(last) + ',100L' + x(first) + ',100Z'} />}<path className="tg-ch-line" data-k={k} d={d} fill="none" vectorEffect="non-scaling-stroke" /></g>
        })}</svg>}
      {!BAR && series.map((s, k) => s.nums.map((v, j) => v != null && (n <= 31 || lit(j)) && <i key={k + '-' + j} className="tg-ch-d" data-k={k} data-on={one && lit(j)} style={{ left: x(j) + '%', top: y(v) + '%' }} />))}
      {!BAR && !one && marks.filter((m) => m.a === m.b).map((m, k) => <div key={'p' + k} className="tg-ch-pin" style={{ left: x(m.a) + '%' }} />)}
      {bv != null && <div className="tg-ch-base" style={{ top: y(bv) + '%' }}>{!foot && <span>{said}</span>}</div>}
      {one && series[0].nums.map((v, j) => v != null && (marks.length ? lit(j) && marks.some((m) => j === m.a || j === m.b || marks.length < 3 && m.b - m.a < 5) : j === top) && <span key={'v' + j} className="tg-ch-v" data-low={!BAR && y(v) < 84 && v < ((series[0].nums[j - 1] ?? v) + (series[0].nums[j + 1] ?? v)) / 2} style={{ left: x(j) + '%', top: y(Math.max(v, BAR ? 0 : v)) + '%' }}>{tg.fmt(v)}</span>)}
      {stack && n <= 12 && raw.map((_, j) => <span key={'s' + j} className="tg-ch-v" style={{ left: x(j) + '%', top: y(sums(j)) + '%' }}>{tg.fmt(+sums(j).toFixed(2))}</span>)}
      {!wait && raw.map((_, j) => <div key={'c' + j} className="tg-ch-c" style={{ left: x(j) - half + '%', width: half * 2 + '%' }}><span className="tg-tip" data-side={x(j) < 16 ? 'l' : x(j) > 84 ? 'r' : 'm'}><small>{name(j)}</small>{series.map((s, k) => <span key={k}>{!one && <i data-k={k} />}{s.name && !one ? s.name + ' ' : ''}<b>{show(s.nums[j])}</b></span>)}</span></div>)}
      {foot && (!wait || tg.arr(labels).length > 0) && raw.map((_, j) => (n - 1 - j) % e1 === 0 && <span key={'x' + j} className="tg-ch-x" data-on={lit(j)} data-slim={(n - 1 - j) % e2 !== 0} style={{ left: x(j) + '%' }}>{name(j)}</span>)}
    </div>
  </div>
  {foot && (says.length > 0 || said) && <ul className="tg-ch-n">{says.map((m, k) => <li key={k}><b>{m.b > m.a ? tg.t('range', { a: name(m.a), b: name(m.b) }) : name(m.a)}</b>{m.text}</li>)}{said && <li data-base="true">{said}</li>}</ul>}
  {props.note && foot && <figcaption>{props.note}</figcaption>}
</figure>
