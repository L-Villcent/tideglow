// Numbers to the right, press a heading to sort, long tables start folded. Cells can be ticks, states or numbers
const src = tg.arr(props.rows ?? props.data ?? props.items), first = (props.rows ?? props.data ?? props.items ?? [])[0]
const rows0 = Array.isArray(props.rows ?? props.data ?? props.items) ? (props.rows ?? props.data ?? props.items).filter(Boolean) : src
let cols = tg.arr(props.columns ?? props.cols ?? props.head ?? props.headers).map((c) => typeof c === 'object' ? { ...c, title: c.title ?? c.label ?? c.name ?? c.key, key: c.key ?? c.id ?? c.dataKey ?? c.title ?? c.label } : { title: c, key: c })
if (!cols.length && first && !Array.isArray(first)) cols = Object.keys(first).filter((k) => k !== 'wip').map((k) => ({ title: k, key: k }))
if (!cols.length) return null
const cell = (r, j) => Array.isArray(r) ? r[j] : r[cols[j].key] ?? r[cols[j].title]
const plain = (v) => v && typeof v === 'object' && !tg.isEl(v) ? v.value ?? v.text ?? v.label : v
const number = (v) => { v = plain(v); return typeof v === 'number' ? v : typeof v === 'string' && /^[+\-−≈约¥$€£]?\s?[\d,.]+\s?(%|[^\d\s]{0,4})$/.test(v.trim()) ? tg.num(v.replace('−', '-').replace(/^[^\d+-]+/, '')) : null }
const right = cols.map((c, j) => c.align ? /end|right/.test(c.align) : j > 0 && rows0.length > 0 && rows0.every((r) => { const v = cell(r, j); return v == null || v === '' || v === '—' || number(v) != null }) && rows0.some((r) => number(cell(r, j)) != null))
const [by, sort] = useState(null), [all, more] = useState(false)
let list = rows0.map((r, i) => ({ r, i }))
if (by) list.sort((a, b) => { const x = cell(a.r, by.j), y = cell(b.r, by.j), p = number(x), q = number(y); return (p != null && q != null ? p - q : String(plain(x) ?? '').localeCompare(String(plain(y) ?? ''))) * by.d })
const most = props.limit ?? 10, cut = !all && list.length > most + 2
const show = (v, c) => typeof v === 'boolean' ? <span className="tg-yes" data-on={v} role="img" aria-label={tg.t(v ? 'yes' : 'no')} /> : v && typeof v === 'object' && !tg.isEl(v) && !Array.isArray(v) ? <Badge tone={v.tone ?? v.color ?? v.status}>{v.text ?? v.label ?? v.value}</Badge> : v == null || v === '' ? <span className="tg-nil">—</span> : typeof v === 'number' ? (c.prefix ?? '') + tg.val(v, c.unit) : v
const can = props.sort !== false && rows0.length > 3 && !props.wip, pick = props.pick
return <div className="tg-tb-x">{props.title && <h4 className="tg-h">{props.title}</h4>}<table className="tg-tb">
  <thead><tr>{cols.map((c, j) => <th key={j} data-right={right[j]} aria-sort={by?.j === j ? (by.d > 0 ? 'ascending' : 'descending') : undefined}>{can ? <button type="button" onClick={() => sort(by?.j !== j ? { j, d: right[j] ? -1 : 1 } : by.d === (right[j] ? -1 : 1) ? { j, d: -by.d } : null)}>{c.title}<Icon name={by?.j === j ? (by.d > 0 ? 'arrow-up' : 'arrow-down') : 'chevrons-up-down'} size={13} /></button> : c.title}</th>)}</tr></thead>
  <tbody>{(cut ? list.slice(0, most) : list).map(({ r, i }) => <tr key={i} data-pick={pick != null && (pick === i || pick === cell(r, 0))}>{cols.map((c, j) => <td key={j} data-right={right[j]}>{show(cell(r, j), c)}</td>)}</tr>)}</tbody>
</table>{cut && <button type="button" className="tg-link" onClick={() => more(true)}>{tg.t('allRows', { n: list.length })}</button>}</div>
