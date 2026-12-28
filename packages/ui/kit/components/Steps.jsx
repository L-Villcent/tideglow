const items = tg.arr(props.items ?? props.steps ?? props.data ?? props.children).map((s) => typeof s === 'object' && !(s.tag && s.props) ? s : { title: s })
const timed = items.some((s) => s.time ?? s.when)
return <ol className="tg-steps" data-timed={timed}>{items.map((s, i) => <li key={i}>
  <span className="tg-step-i">{timed ? s.time ?? s.when ?? '' : i + 1}</span>
  <div><b>{s.title ?? s.label ?? s.name}</b>{(s.text ?? s.note ?? s.desc ?? s.description) && <p>{s.text ?? s.note ?? s.desc ?? s.description}</p>}{s.children}</div>
</li>)}</ol>
