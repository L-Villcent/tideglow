// Things to tick, in groups if wanted. How many are done stays in view
const raw = props.groups ?? props.items ?? props.data ?? [], groups = (Array.isArray(raw) ? raw : []).some((g) => g && typeof g === 'object' && Array.isArray(g.items)) ? raw.map((g) => ({ title: g.title ?? g.label ?? g.name, items: tg.arr(g.items).map(tg.item) })) : [{ title: null, items: tg.items(props) }]
const [done, set] = useState({}), key = (g, i) => g + '-' + i, isOn = (x, g, i) => done[key(g, i)] ?? !!(x.done ?? x.checked)
const all = groups.flatMap((g, gi) => g.items.map((x, i) => isOn(x, gi, i))), n = all.filter(Boolean).length
return <section className="tg-check" data-n={groups.length}>
  <div className="tg-check-h">{props.title && <h4>{props.title}</h4>}<small key={n}>{n === all.length && n ? tg.t('allDone') : n + ' / ' + all.length}</small><div className="tg-bar"><i style={{ width: (all.length ? (n * 100) / all.length : 0) + '%' }} /></div></div>
  <div className="tg-check-g">{groups.map((g, gi) => <div key={gi}>{g.title && <h5>{g.title}</h5>}<ul>{g.items.map((x, i) => { const on = isOn(x, gi, i); return <li key={i}><div role="checkbox" tabIndex={0} aria-checked={on} onClick={() => set({ ...done, [key(gi, i)]: !on })} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') set({ ...done, [key(gi, i)]: !on }) }}><i /><span><b>{x.title}</b>{x.text && <small>{x.text}</small>}</span>{x.value != null && <em>{tg.val(x.value, x.unit)}</em>}{x.mark && <Badge tone={x.tone}>{x.mark}</Badge>}</div></li> })}</ul></div>)}</div>
</section>
