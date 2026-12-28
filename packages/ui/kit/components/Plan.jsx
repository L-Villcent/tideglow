// Time from left to right: what takes which stretch. labels names the scale, or from and to are times, dates or numbers
const labels = Array.isArray(props.labels) ? props.labels.map((l) => String(l ?? '')) : null
const pos = (v, end) => { if (labels) { const i = labels.indexOf(String(v)); if (i >= 0) return i + (end ? 1 : 0) } return tg.when(v) }
const clock = (v) => tg.isClock(v)
let hours = !labels && !!props.hours
const rows = tg.items(props, 'tasks').map((r) => ({ ...r, bars: (Array.isArray(r.kids) ? r.kids : Array.isArray(r.bars ?? r.ranges) ? r.bars ?? r.ranges : [r]).map((b) => {
  const f = b.from ?? b.start ?? b.time, t = b.to ?? b.end
  if (clock(f)) hours = true
  return { a: pos(f), b: t == null ? null : pos(t, true), say: b === r ? r.bar : b.text ?? b.title ?? b.label, tone: tg.tone(b.tone ?? r.tone), f, t }
}).filter((b) => b.a != null) }))
const pts = rows.flatMap((r) => r.bars.flatMap((b) => [b.a, b.b ?? b.a + 1]))
if (!pts.length) return props.wip ? null : <p className="tg-none">{tg.t('noPlan')}</p>
const day = !labels && !hours && pts.some((x) => x > 5000)
let lo = labels ? 0 : pos(props.from) ?? (hours ? 0 : Math.min(...pts)), hi = labels ? labels.length : pos(props.to) ?? (hours ? 24 : Math.max(...pts) + (day ? 1 : 0))
if (hours) { if (lo > 0 && pts.some((x) => x < lo)) lo = 0; hi = Math.max(hi, ...pts.filter((x) => x <= 24)) }
const at = (v) => Math.min(100, Math.max(0, ((v - lo) * 100) / (hi - lo || 1)))
const date = (d) => { const x = new Date(d * 864e5); return tg.date(x.getUTCMonth() + 1, x.getUTCDate(), true) }
let ticks = []
if (labels) { const e = Math.ceil(labels.length / 10); ticks = labels.map((l, i) => ({ p: (i * 100) / labels.length, l: i % e ? '' : l, w: 100 / labels.length })) }
else if (hours) { const e = hi - lo > 14 ? 4 : hi - lo > 7 ? 2 : 1; for (let t = Math.ceil(lo); t < hi; t += e) ticks.push({ p: at(t), l: t + ':00' }) }
else if (day) { const e = [1, 2, 7, 14, 30, 61, 91, 183, 365].find((s) => (hi - lo) / s <= 7) ?? 365; for (let t = lo; t < hi; t += e) ticks.push({ p: at(t), l: date(t) }) }
else ticks = tg.ticks(lo, hi, 5).filter((t) => t >= lo && t < hi).map((t) => ({ p: at(t), l: tg.unit(tg.fmt(t), props.unit) }))
const band = props.band ? { a: pos(props.band.from), b: pos(props.band.to, true), text: props.band.text ?? props.band.label } : null, now = pos(props.now)
const bits = (b) => { const e = b.b ?? b.a + (hi - lo) / 40; return hours && b.b != null && e < b.a ? [[b.a, hi], [lo, e]] : [[b.a, e]] }
return <figure className="tg-plan">{props.title && <h4 className="tg-h">{props.title}</h4>}
  <div className="tg-plan-g"><div className="tg-plan-x"><span /><div>{ticks.map((t, i) => <small key={i} data-odd={i % 2 === 1 && ticks.length > 4} data-last={!t.w && t.p > 93} style={{ left: t.p + '%' }}>{t.l}</small>)}</div></div>
    {rows.map((r, i) => <div className="tg-plan-r" key={i}><span>{r.title}{r.text && <small>{r.text}</small>}</span><div>{ticks.map((t, k) => <hr key={k} style={{ left: t.p + '%' }} />)}
      {band && band.a != null && <u style={{ left: at(band.a) + '%', width: at(band.b) - at(band.a) + '%' }} />}
      {r.bars.flatMap((b, k) => bits(b).map(([x, y], h) => <i key={k + '-' + h} data-tone={b.tone} title={[b.f, b.t].filter(Boolean).join(tg.t('to'))} style={{ left: at(x) + '%', width: Math.max(1.2, at(y) - at(x)) + '%' }}>{b.say && at(y) - at(x) > 9 && <span>{b.say}</span>}</i>))}
      {now != null && <s style={{ left: at(now) + '%' }} />}</div></div>)}
  </div>{band?.text && <p className="tg-plan-n"><i />{band.text}</p>}
</figure>
