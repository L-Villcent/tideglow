// Either <Tab title> inside, and it switches by itself, or options, value and onChange from outside
const panes = tg.arr(props.children).filter((c) => c?.tag === Tab)
const opts = panes.length ? panes.map((p, i) => ({ label: p.props.title ?? p.props.label ?? i + 1, key: p.props.value ?? i, icon: p.props.icon })) : tg.arr(props.options ?? props.items ?? props.labels).map((o) => ({ ...tg.one(o), icon: o?.icon }))
const [mine, save] = useState(null)
const given = props.value !== undefined && !panes.length ? props.value : mine ?? props.defaultValue ?? opts[0]?.key
const at = Math.max(0, opts.findIndex((o) => o.key === given || o.label === given))
const go = (o) => { save(o.key); props.onChange?.(o.key) }
return <div className="tg-tabs" data-n={opts.length}>
  {opts.length > 0 && <div className="tg-tabs-x"><div className="tg-tabs-b" role="tablist" aria-label={props.label}>{opts.map((o, i) => <button type="button" key={i} role="tab" aria-selected={i === at} onClick={() => go(o)}>{o.icon && <Icon name={o.icon} size={15} />}{o.label}</button>)}</div></div>}
  {panes.length > 0 ? <div className="tg-tabs-p" key={'p' + at} data-moved={mine != null}>{panes[at]}</div> : tg.arr(props.children).length > 0 && <div className="tg-tabs-p">{props.children}</div>}
</div>
