const opts = tg.arr(props.options ?? props.choices ?? props.items).map(tg.one)
// Still being written: whether options have pictures is not known yet. Wait, instead of drawing one kind and changing to another
const last = tg.arr(props.options ?? props.choices ?? props.items).at(-1)
if (last?.wip && !opts[opts.length - 1].art && (opts.length === 1 || opts.some((o) => o.art))) opts.pop()
const title = String(props.title ?? props.label ?? props.question ?? '').replace(/[?？:：。]\s*$/, '')
const text = props.type === 'text' || !opts.length && !props.wip
const multi = !!(props.multi ?? props.multiple ?? /multi|check/.test(props.type || ''))
const find = (v) => tg.arr(v).map((x) => opts.find((o) => o.key === x || o.label === x)?.label).filter((x) => x != null)
const [mine, save] = useState(() => find(props.value ?? props.defaultValue ?? props.default))
const on = props.onChange && props.value !== undefined ? find(props.value) : mine
const pick = (o) => {
  const next = multi ? (on.includes(o.label) ? on.filter((x) => x !== o.label) : [...on, o.label]) : [o.label]
  save(next)
  const keys = opts.filter((x) => next.includes(x.label)).map((x) => x.key)
  props.onChange?.(multi ? keys : keys[0])
}
if (tg.form) tg.form.push({ title, ok: text || !!props.optional || on.length > 0 })
const pics = !text && opts.some((o) => o.art), notes = opts.some((o) => o.note), note = props.note ?? props.desc
const hint = [multi && tg.t('several'), (props.optional || text) && tg.t('optional')].filter(Boolean).join(tg.t('comma'))
return <div className="tg-q" data-tg-q="1">
  <div className="tg-q-h"><h4 data-tg-title="1">{title}</h4>{hint && <small>{hint}</small>}{note && <p>{note}</p>}</div>
  {text ? <textarea className="tg-text" data-tg-text="1" rows={1} maxLength={400} aria-label={title} placeholder={props.placeholder ?? tg.t('write')} onChange={(e) => props.onChange?.(e.target.value)} />
    : <div className="tg-as" data-kind={pics ? 'pic' : notes ? 'note' : 'word'} data-n={Math.min(opts.length, 7)} role={multi ? 'group' : 'radiogroup'} aria-label={title}>{opts.map((o, i) => <div key={i} className="tg-a" data-tg-opt="1" role={multi ? 'checkbox' : 'radio'} aria-checked={on.includes(o.label)} tabIndex={0} onClick={() => pick(o)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') pick(o) }}>
      {pics && <div className="tg-art" data-full={tg.full(o.art)}>{o.art}</div>}
      <i className="tg-ok" aria-hidden="true" />
      <div className="tg-a-b"><b data-tg-label="1">{o.label}</b>{o.tag && <span className="tg-tag">{o.tag}</span>}{o.note && <p>{o.note}</p>}</div>
    </div>)}</div>}
</div>
