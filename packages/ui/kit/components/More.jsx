// Details, folded until wanted
const [open, set] = useState(null), on = open ?? !!props.open
return <div className="tg-more" data-on={on}>
  <button type="button" aria-expanded={on} onClick={() => set(!on)}><span>{props.title ?? props.label ?? tg.t('details')}</span><Icon name="chevron-down" size={16} /></button>
  {on && <div className="tg-more-b">{props.children}</div>}
</div>
