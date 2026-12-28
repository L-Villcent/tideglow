// One thing per line: picture or icon, name and a sentence, numbers lined up on the right, a hairline in between
const items = tg.items(props), photo = items.some((x) => x.art), num = !!(props.numbered ?? props.ordered)
return <ul className="tg-list" data-photo={photo} data-num={num}>{items.map((x, i) => <li key={i} data-tone={x.tone} data-link={!!x.link} {...(x.link ? { 'data-tg-open': String(x.link), role: 'link', tabIndex: 0 } : {})}>
  {photo ? <div className="tg-li-a" data-full={tg.full(x.art)}>{x.art}</div> : num ? <span className="tg-li-n">{i + 1}</span> : x.icon ? <span className="tg-li-i"><Icon name={x.icon} size={17} /></span> : x.color && /^#|\(/.test(x.color) ? <i className="tg-li-c" style={{ background: x.color }} /> : null}
  <div className="tg-li-b"><div className="tg-li-h"><b>{x.title}</b>{x.rating != null && <Rating value={x.rating} />}{x.mark && <Badge tone={x.tone}>{x.mark}</Badge>}</div>{x.text && <p>{x.text}</p>}{tg.has(x.kids) && !Array.isArray(x.kids) && x.kids}</div>
  {(x.value != null || x.sub) && <div className="tg-li-v"><strong>{x.value != null && tg.val(x.value, x.unit ?? props.unit)}</strong>{x.sub && <small>{x.sub}</small>}</div>}
  {x.link && x.value == null && <Icon name="arrow-up-right" size={15} />}
</li>)}</ul>
