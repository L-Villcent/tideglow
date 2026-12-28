const o = tg.one({ ...props, tag: props.tag ?? props.badge }), [small, big] = tg.split(o.label)
if (props.wip && !o.art) return null
// Short texts: pictures side by side. Long ones: picture on the left
const size = (n) => n == null || typeof n === 'boolean' ? 0 : typeof n === 'object' ? (Array.isArray(n) ? n.reduce((a, x) => a + size(x), 0) : n.props ? (n.tag === 'p' || typeof n.tag !== 'string' ? 12 : 0) + size(n.props.children) : 0) : String(n).trim().length
return <article className="tg-op" data-art={!!o.art} data-photo={o.art?.tag === Picture} data-long={size(o.note) + size(props.children) > 44}>
  {o.art && <div className="tg-op-a" data-full={tg.full(o.art)}>{o.art}</div>}
  <div className="tg-op-b">
    {small && <small>{small}</small>}
    <div className="tg-op-h"><h3>{big}</h3>{o.tag && <span className="tg-tag">{o.tag}</span>}</div>
    {o.note && <p>{o.note}</p>}
    {props.children && <div className="tg-op-x">{props.children}</div>}
  </div>
</article>
