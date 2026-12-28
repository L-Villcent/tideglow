// What people may ask next: a press sends the sentence. text is on the button, ask is what gets sent (the same if left out)
const items = tg.arr(props.options ?? props.items ?? props.children).map((o) => typeof o === 'object' && !tg.isEl(o) ? { t: o.text ?? o.label ?? o.title, a: o.ask ?? o.message ?? o.prompt } : { t: o }).filter((o) => o.t)
return <div className="tg-ask">{items.slice(0, 5).map((o, i) => <button type="button" key={i} data-tg-ask={String(o.a ?? o.t).slice(0, 400)}>{o.t}<Icon name="arrow-up-right" size={14} /></button>)}</div>
