const pts = tg.arr(Array.isArray(props.points ?? props.data ?? props.items) ? props.points ?? props.data ?? props.items : []).length ? (props.points ?? props.data ?? props.items).filter(Boolean).map((p) => Array.isArray(p) ? { x: tg.num(p[0]), y: tg.num(p[1]), label: p[2] } : { x: tg.num(p.x), y: tg.num(p.y), label: p.label ?? p.name ?? p.title, tone: tg.tone(p.tone), group: p.group ?? p.series, size: tg.num(p.size) }).filter((p) => p.x != null && p.y != null) : []
if (!pts.length) return props.wip ? null : <p className="tg-none">{tg.t('noData')}</p>
const axis = (a) => typeof a === 'object' && a ? a : { label: a }, X = axis(props.x ?? props.xLabel), Y = axis(props.y ?? props.yLabel)
const range = (v) => { const lo = Math.min(...v), hi = Math.max(...v); return tg.ticks(lo >= 0 && lo < hi * 0.4 ? 0 : lo, hi, 4) }
const tx = range(pts.map((p) => p.x)), ty = range(pts.map((p) => p.y)), px = (v) => ((v - tx[0]) * 100) / (tx.at(-1) - tx[0] || 1), py = (v) => ((ty.at(-1) - v) * 100) / (ty.at(-1) - ty[0] || 1)
const groups = [...new Set(pts.map((p) => p.group).filter((g) => g != null))], big = Math.max(1, ...pts.map((p) => p.size ?? 0)), names = pts.filter((p) => p.label).length <= 12
return <figure className="tg-ch tg-sc" aria-label={props.title}>
  <div className="tg-ch-h">{props.title && <h4>{props.title}</h4>}{Y.label && <small>{Y.label}{Y.unit && tg.t('inUnit', { unit: Y.unit })}</small>}{groups.length > 1 && <span className="tg-ch-k">{groups.map((g, k) => <span key={k}><i data-k={k} />{g}</span>)}</span>}</div>
  <div className="tg-ch-g"><div className="tg-ch-y" aria-hidden="true"><b>{ty.map(tg.fmt).reduce((a, b) => a.length > b.length ? a : b)}</b>{ty.map((t) => <span key={t} style={{ top: py(t) + '%' }}>{tg.fmt(t)}</span>)}</div>
    <div className="tg-ch-p">{ty.map((t, k) => <hr key={k} data-zero={k === 0} style={{ top: py(t) + '%' }} />)}
      {pts.map((p, i) => { const s = p.size ? 9 + 21 * Math.sqrt(p.size / big) : 11; return <div key={i} className="tg-sc-p" data-k={Math.max(0, groups.indexOf(p.group))} data-tone={p.tone} data-side={px(p.x) > 80 ? 'l' : 'r'} style={{ left: px(p.x) + '%', top: py(p.y) + '%' }}><i style={{ width: s, height: s }} />{p.label && names && <span>{p.label}</span>}<em className="tg-tip"><small>{p.label ?? ''}</small><span>{X.label ?? tg.t('across')}<b>{tg.val(p.x, X.unit)}</b></span><span>{Y.label ?? tg.t('up')}<b>{tg.val(p.y, Y.unit)}</b></span></em></div> })}
      {tx.map((t, k) => <span key={'x' + k} className="tg-ch-x" style={{ left: px(t) + '%' }}>{tg.fmt(t)}</span>)}</div></div>
  {X.label && <figcaption>{X.label}{X.unit && tg.t('inUnit', { unit: X.unit })}</figcaption>}
</figure>
