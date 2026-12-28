// Rows and columns, the stronger the larger
const rows = tg.arr(props.rows ?? props.y).map(String), cols = tg.arr(props.cols ?? props.columns ?? props.x).map(String), v = (Array.isArray(props.values ?? props.data) ? props.values ?? props.data : []).map((r) => tg.arr(Array.isArray(r) ? r : r?.values).map(tg.num))
const all = v.flat().filter((x) => x != null)
if (!all.length) return props.wip ? null : <p className="tg-none">{tg.t('noData')}</p>
const lo = Math.min(0, ...all), hi = Math.max(...all), w = Math.max(...cols.map((c) => c.length), v[0]?.length ? 1 : 1), n = Math.max(cols.length, ...v.map((r) => r.length)), say = n <= 12
return <figure className="tg-heat">{props.title && <h4 className="tg-h">{props.title}{props.unit && <small>{tg.t('unit', { unit: props.unit })}</small>}</h4>}
  <div className="tg-heat-g" style={{ gridTemplateColumns: 'max-content repeat(' + n + ', minmax(0, 1fr))' }}>
    <span />{Array.from({ length: n }, (_, j) => <small key={'c' + j}>{n <= 14 || j % Math.ceil(n / 8) === 0 ? cols[j] : ''}</small>)}
    {v.flatMap((r, i) => [<span key={'r' + i}>{rows[i]}</span>, ...Array.from({ length: n }, (_, j) => { const p = r[j] == null ? 0 : (r[j] - lo) / (hi - lo || 1); return <i key={i + '-' + j} data-deep={p > 0.74} title={(rows[i] ?? '') + ' ' + (cols[j] ?? '') + tg.t('colon') + tg.val(r[j], props.unit)} style={{ background: r[j] == null ? 'transparent' : 'color-mix(in oklab, var(--accent) ' + Math.round(8 + p * 86) + '%, var(--tile))' }}>{say && r[j] != null ? tg.fmt(r[j]) : ''}</i> })])}
  </div></figure>
