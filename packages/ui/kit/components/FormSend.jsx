// Last line of a form: a few words and the button. With words, not every question needs an answer
const all = tg.form || []
tg.form = null
const [said, say] = useState(false)
const left = all.filter((q) => !q.ok).length
return <div className="tg-foot">
  <textarea className="tg-text tg-say" data-tg-say="1" rows={1} maxLength={2000} aria-label={tg.t('say')} placeholder={tg.t('sayHint')} onChange={(e) => say(!!e.target.value.trim())} />
  <span className="tg-left" role="status">{left && all.length > 1 ? tg.t('left', { n: left }) : ''}</span>
  <button type="button" className="ui-btn tg-send" data-variant="primary" data-tg-send="1" disabled={!said && (!all.length || left > 0)}><span>{props.label}</span></button>
</div>
