// A column per day, times on the left, like a printed itinerary
const src = tg.arr(props.days ?? props.columns ?? props.groups ?? props.data)
const days = (src.length ? src : [{ title: props.title, items: props.items }]).map((d) => ({ ...tg.one(d), items: tg.arr(d.items ?? d.events ?? d.rows).length ? (d.items ?? d.events ?? d.rows) : [] }))
const row = (r) => typeof r !== 'object' || !r ? { title: r } : Array.isArray(r) ? { time: r[0], title: r[1], text: r[2] } : { time: r.time ?? r.at ?? r.from ?? r.when, title: r.title ?? r.label ?? r.name ?? r.text, text: r.title ?? r.label ?? r.name ? r.text ?? r.note : null }
// A day without any times needs no room for them
const has = (d) => d.items.map(row).some((r) => r.time != null && r.time !== '')
return <div className="tg-days" data-n={Math.min(props.wip ? Math.max(days.length, 3) : days.length, 7)}>{days.map((d, i) => { const [small, big] = tg.split(d.label), timed = has(d) || (!!props.wip && !d.items.length); return <section key={i} className="tg-day" data-timed={timed} data-art={!!d.art}>
  {d.art && <div className="tg-day-a">{d.art}</div>}
  <div className="tg-day-b">
    {small && <small>{small}</small>}{big && <h3>{big}</h3>}{d.note && <p>{d.note}</p>}
    {d.items.length > 0 && <dl>{d.items.map(row).map((r, k) => <div key={k}>{timed && <dt>{r.time}</dt>}<dd>{r.title}{r.text && <small>{r.text}</small>}</dd></div>)}</dl>}
  </div>
</section> })}</div>
