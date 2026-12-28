// One step at a time: picture above, words below
const items = tg.items(props, 'steps'), [at0, go] = useState(0), at = Math.min(at0, items.length - 1), x = items[at]
if (!x) return null
const kids = Array.isArray(x.kids) && !tg.isEl(x.kids[0]) ? null : x.kids
return <section className="tg-card tg-st">
  <div className="tg-st-h"><small>{tg.t('stepOf', { i: at + 1, n: items.length })}</small><div className="tg-st-p">{items.map((s, i) => <button type="button" key={i} aria-label={tg.t('step', { i: i + 1 })} data-on={i <= at} onClick={() => go(i)} />)}</div></div>
  <div className="tg-st-b" key={at}>{(x.art ?? kids) && <div className="tg-st-a" data-full={tg.full(x.art)}>{x.art ?? kids}</div>}<h4>{x.title}</h4>{x.text && <p>{x.text}</p>}{x.art && kids}</div>
  <div className="tg-st-f"><button type="button" className="ui-btn" disabled={!at} onClick={() => go(at - 1)}><Icon name="arrow-left" size={15} />{tg.t('previous')}</button><button type="button" className="ui-btn" data-variant={at < items.length - 1 ? 'primary' : ''} onClick={() => go(at < items.length - 1 ? at + 1 : 0)}>{at < items.length - 1 ? <>{tg.t('next')}<Icon name="arrow-right" size={15} /></> : tg.t('again')}</button></div>
</section>
