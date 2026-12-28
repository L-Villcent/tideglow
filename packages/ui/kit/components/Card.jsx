// A sheet: one line of title, a badge or a small button on the right. A card in a card is only a quiet fill
const o = tg.item({ ...props, children: undefined }), kids = props.children
return <section className="tg-card" data-tone={tg.tone(props.tone)} data-bare={!tg.has(kids)}>
  {(o.title || props.action || o.mark) && <header>
    {props.icon && <span className="tg-card-i"><Icon name={props.icon} size={18} /></span>}
    <div className="tg-card-h"><h4>{o.title}</h4>{o.text && <p>{o.text}</p>}</div>
    {o.mark && <Badge tone={props.tone}>{o.mark}</Badge>}
    {props.action}
  </header>}
  {tg.has(kids) && <div className="tg-card-b">{kids}</div>}
</section>
