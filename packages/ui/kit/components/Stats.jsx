const items = tg.arr(props.items ?? props.data ?? props.stats ?? props.children)
const turn = (d) => {
  if (d == null || d === '') return null
  const n = tg.num(d), s = typeof d === 'number' ? (d > 0 ? '+' : '') + tg.fmt(d) + '%' : String(d)
  return { s: s.replace(/^[+-]/, (c) => c === '-' ? '−' : '+'), up: n == null ? null : n > 0 ? true : n < 0 ? false : null }
}
const line = (v) => {
  const a = tg.arr(v).map(tg.num).filter((x) => x != null)
  if (a.length < 2) return null
  const lo = Math.min(...a), hi = Math.max(...a), p = a.map((y, i) => ((i * 100) / (a.length - 1)).toFixed(1) + ',' + (28 - ((y - lo) * 24) / (hi - lo || 1)).toFixed(1))
  return <svg className="tg-spark" viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true"><path className="tg-ch-area" d={'M' + p.join('L') + 'L100,32L0,32Z'} /><path className="tg-ch-line" d={'M' + p.join('L')} fill="none" vectorEffect="non-scaling-stroke" /></svg>
}
return <div className="tg-stats" data-n={Math.min(items.length, 6)} data-card={!!props.cards} style={props.wip && items.length < 3 ? { gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' } : {}}>{items.map((s, i) => {
  const d = turn(s.delta ?? s.change ?? s.trend), good = d?.up == null ? undefined : (d.up !== !!(s.lower ?? s.down)) ? 'good' : 'bad'
  return <div className="tg-stat" key={i} data-tone={tg.tone(s.tone)}>
    <small>{s.label ?? s.title ?? s.name}</small>
    <strong key={String(s.value)}>{s.prefix ?? (tg.cur(s.unit) ? s.unit : null)}{tg.val(s.value)}{s.unit && !tg.cur(s.unit) && <em>{s.unit}</em>}</strong>
    {(d || (s.note ?? s.desc)) && <span>{d && <b data-tone={good}>{d.up != null && <Icon name={d.up ? 'arrow-up-right' : 'arrow-down-right'} size={13} />}{d.s}</b>}{s.note ?? s.desc}</span>}
    {line(s.spark ?? s.values ?? s.history)}
  </div>
})}</div>
