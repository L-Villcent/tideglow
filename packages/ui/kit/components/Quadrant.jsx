// Two directions: x and y name both ends, every item has a place from 0 to 100
const items = tg.items(props, 'points'), ends = (a, d) => { a = Array.isArray(a) ? a : d; return [a[0], a[1]] }, [x0, x1] = ends(props.x, [tg.t('low'), tg.t('high')]), [y0, y1] = ends(props.y, [tg.t('low'), tg.t('high')])
const top = Math.max(1, ...items.flatMap((i) => [tg.num(i.x) ?? 0, tg.num(i.y) ?? 0])), k = top <= 1 ? 100 : top <= 10 ? 10 : 1, at = (v) => Math.min(95, Math.max(5, (tg.num(v) ?? 0) * k)), best = String(props.best ?? '')
return <figure className="tg-quad">{props.title && <h4 className="tg-h">{props.title}</h4>}
  <div className="tg-quad-b"><span data-at="t">{y1}</span><span data-at="b">{y0}</span><span data-at="l">{x0}</span><span data-at="r">{x1}</span>
    {tg.arr(props.corners).slice(0, 4).map((c, i) => <em key={i} data-c={i}>{c}</em>)}
    {items.map((x, i) => <div key={i} className="tg-sc-p" data-k={0} data-tone={x.tone} data-on={best === x.title} data-side={at(x.x) > 70 ? 'l' : 'r'} style={{ left: at(x.x) + '%', top: 100 - at(x.y) + '%' }}><i style={{ width: 11, height: 11 }} /><span>{x.title}</span></div>)}
  </div></figure>
