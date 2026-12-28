let heads = tg.arr(props.options ?? props.items ?? props.columns ?? props.cols).map(tg.one)
const rows = (Array.isArray(props.rows) ? props.rows : []).filter(tg.has).map((r) => Array.isArray(r) ? { label: r[0], cells: r.slice(1) } : { label: r.label ?? r.title ?? r.name, cells: r.values ?? r.cells ?? heads.map((h) => r[h.key] ?? r[h.label]) })
if (props.wip && !rows.length) return null
const width = Math.max(0, ...rows.map((r) => r.cells.length))
if (heads.length === width + 1) heads = heads.slice(1)
const pick = typeof props.pick === 'number' ? props.pick : heads.findIndex((h) => props.pick != null && (h.label === props.pick || h.key === props.pick))
const art = heads.some((h) => h.art)
const cell = (r, j) => typeof r.cells[j] === 'boolean' ? <span className="tg-yes" data-on={r.cells[j]} role="img" aria-label={tg.t(r.cells[j] ? 'yes' : 'no')} /> : r.cells[j]
return <div className="tg-cmp-x"><table className="tg-cmp" data-n={heads.length}>
  <thead><tr><th />{heads.map((h, i) => <th key={i} data-pick={i === pick}>
    {art && <div className="tg-cmp-a" data-full={tg.full(h.art)}>{h.art}</div>}
    <span className="tg-cmp-h">{h.label}</span>{(h.tag || i === pick) && <span className="tg-tag">{h.tag ?? tg.t('suggested')}</span>}
    {h.note && <p>{h.note}</p>}
  </th>)}</tr></thead>
  <tbody>{rows.map((r, i) => <tr key={i}><td className="tg-cmp-l">{r.label}</td>{heads.map((h, j) => <td key={j} data-pick={j === pick}>{cell(r, j)}</td>)}</tr>)}</tbody>
</table></div>
