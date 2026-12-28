// A row of pictures that scrolls sideways
const items = tg.items(props, 'pictures', 'images').map((x) => tg.isEl(x.title) ? { el: x.title } : { el: <Picture query={x.query ?? x.title} caption={x.query ? x.title ?? x.text : x.text} ratio={props.ratio ?? '4/3'} {...x} wip={x.wip} title={undefined} text={undefined} />, x })
return <div className="tg-gal" data-n={Math.min(items.length, 4)}>{props.title && <h4 className="tg-h">{props.title}</h4>}<div className="tg-gal-b">{items.map((p, i) => <div key={i}>{p.el}</div>)}</div></div>
