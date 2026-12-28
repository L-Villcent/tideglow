// A line downwards: when and what. current is where things are now
const items = tg.items(props, 'events'), cur = tg.find(items, props.current)
return <ol className="tg-tl" data-timed={items.some((x) => x.time)}>{items.map((x, i) => <li key={i} data-tone={x.tone} data-on={i === cur} data-later={cur >= 0 && i > cur}>
  {x.time && <time>{x.time}</time>}<i /><div><b>{x.title}</b>{x.mark && <Badge tone={x.tone}>{x.mark}</Badge>}{x.text && <p>{x.text}</p>}{x.art && <div className="tg-tl-a">{x.art}</div>}{tg.has(x.kids) && !Array.isArray(x.kids) && x.kids}</div>
</li>)}</ol>
