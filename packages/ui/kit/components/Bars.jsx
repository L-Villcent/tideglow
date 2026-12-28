// Compare sideways: name above, bar from the left, number on the right. The one to look at gets the accent colour
const items = tg.items(props, 'values').map((x) => ({ ...x, n: tg.num(x.value) ?? 0 }))
if (props.sort) items.sort((a, b) => (b.n - a.n) * (props.sort === 'asc' ? -1 : 1))
const top = tg.num(props.max) ?? Math.max(1e-9, ...items.map((x) => Math.abs(x.n))), pick = tg.find(items, props.pick)
return <figure className="tg-bars" data-lit={pick >= 0 || items.some((x) => x.tone)}>{props.title && <h4 className="tg-h">{props.title}{props.unit && <small>{tg.t('unit', { unit: props.unit })}</small>}</h4>}
  <ul>{items.map((x, i) => <li key={i} data-on={i === pick} data-tone={x.tone}><span>{x.title}{x.text && <small>{x.text}</small>}</span><strong>{x.value == null ? '' : typeof x.value === 'string' ? x.value : tg.val(x.n, x.unit ?? (props.title ? '' : props.unit))}{props.max && props.showMax && <em> / {tg.fmt(top)}</em>}</strong><div className="tg-bar"><i style={{ width: Math.min(100, Math.max(0.8, (Math.abs(x.n) * 100) / top)) + '%' }} /></div></li>)}</ul>
</figure>
