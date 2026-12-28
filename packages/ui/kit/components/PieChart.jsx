const items = tg.items(props, 'values', 'parts').map((x) => ({ ...x, n: Math.max(0, tg.num(x.value) ?? 0) })), sum = items.reduce((a, x) => a + x.n, 0)
if (!sum) return props.wip ? null : <p className="tg-none">{tg.t('noData')}</p>
const [at, on] = useState(-1), R = 40, C = 2 * Math.PI * R, gap = items.filter((x) => x.n).length > 1 ? 1.4 : 0
let from = 0
const arcs = items.map((x, i) => { const len = (x.n / sum) * C, a = from; from += len; return x.n > 0 && <circle key={i} cx="50" cy="50" r={R} fill="none" stroke={tg.hue(i)} strokeWidth={at === i ? 15 : 13} strokeDasharray={Math.max(0.4, len - gap).toFixed(2) + ' ' + C.toFixed(2)} strokeDashoffset={(-a).toFixed(2)} data-off={at >= 0 && at !== i} onMouseEnter={() => on(i)} onMouseLeave={() => on(-1)} /> })
const pc = (n) => { const p = (n * 100) / sum; return (p > 0 && p < 1 ? '<1' : Math.round(p)) + '%' }, cur = items[at], mid = props.center
return <figure className="tg-pie">{props.title && <h4 className="tg-h">{props.title}{props.unit && <small>{tg.t('unit', { unit: props.unit })}</small>}</h4>}
  <div className="tg-pie-g"><div className="tg-pie-r"><svg viewBox="0 0 100 100" aria-hidden="true"><g transform="rotate(-90 50 50)">{arcs}</g></svg><div><strong>{cur ? pc(cur.n) : mid && typeof mid === 'object' ? mid.value : mid ?? tg.fmt(sum)}</strong><small>{cur ? cur.title : mid && typeof mid === 'object' ? mid.label : props.centerLabel ?? tg.t('total')}</small></div></div>
  <ul>{items.map((x, i) => <li key={i} data-off={at >= 0 && at !== i} onMouseEnter={() => on(i)} onMouseLeave={() => on(-1)}><i style={{ background: tg.hue(i) }} /><span>{x.title}{x.text && <small>{x.text}</small>}</span><strong>{tg.fmt(x.n)}</strong><em>{pc(x.n)}</em></li>)}</ul></div>
</figure>
