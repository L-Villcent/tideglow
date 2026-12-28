// One bar in several stretches: where the money or the time goes
const items = tg.items(props, 'parts', 'values').map((x) => ({ ...x, n: Math.max(0, tg.num(x.value) ?? 0) })), sum = tg.num(props.total) ?? items.reduce((a, x) => a + x.n, 0)
if (!sum) return props.wip ? null : <p className="tg-none">{tg.t('noData')}</p>
const pc = (n) => { const p = (n * 100) / sum; return (p > 0 && p < 1 ? '<1' : Math.round(p)) + '%' }
return <figure className="tg-split">{props.title && <h4 className="tg-h">{props.title}</h4>}
  <div className="tg-split-b">{items.map((x, i) => x.n > 0 && <i key={i} style={{ flexGrow: x.n, background: tg.hue(i) }} />)}</div>
  <ul>{items.map((x, i) => <li key={i}><i style={{ background: tg.hue(i) }} /><span>{x.title}{x.text && <small>{x.text}</small>}</span><strong>{tg.val(x.n, props.unit)}</strong><em>{pc(x.n)}</em></li>)}</ul>
</figure>
