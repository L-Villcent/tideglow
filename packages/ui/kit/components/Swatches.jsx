const colors = tg.arr(props.colors ?? props.items ?? props.children).map((c) => typeof c === 'string' ? { hex: c } : { hex: c.hex ?? c.color ?? c.value, name: c.name ?? c.label ?? c.role, note: c.note })
return <div className="tg-sw">
  {(props.title ?? props.label) && <div className="tg-sw-t">{props.title ?? props.label}</div>}
  <div className="tg-sw-row">{colors.map((c, i) => <div className="tg-sw-c" key={i}>
    <div className="tg-sw-p" style={{ background: c.hex }} />
    {c.name && <span className="tg-sw-n">{c.name}</span>}
    <code>{/^#/.test(c.hex) ? c.hex.toUpperCase() : c.hex}</code>
  </div>)}</div>
</div>
