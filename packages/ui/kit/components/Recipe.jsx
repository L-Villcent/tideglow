// Change the servings and the amounts follow. Steps that need waiting get a timer
const base = Math.max(1, tg.num(props.serves ?? props.servings) ?? 2), [n0, set] = useState(null), n = n0 ?? base, k = n / base
const parts = tg.arr(props.ingredients ?? props.items).map((x) => tg.item(x)), steps = tg.arr(props.steps).map(tg.item)
const read = (x) => { const v = x.value ?? x.time; if (typeof v === 'number') return [v, x.unit]; const m = /^([\d.]+)\s*(.*)$/.exec(String(v ?? '')); return m ? [+m[1], x.unit ?? m[2]] : [null, v] }
const groups = [...new Set(parts.map((x) => x.group).filter(Boolean))], rows = (list) => <ul>{list.map((x, i) => { const [q, u] = read(x); return <li key={i}><span>{x.title}{x.text && <small>{x.text}</small>}</span><b key={q == null ? '' : tg.amount(q * k)}>{q == null ? u : <>{tg.amount(q * k)}{u && <em>{u}</em>}</>}</b></li> })}</ul>
return <section className="tg-card tg-rc">
  <header><div className="tg-card-h">{props.title && <h4>{props.title}</h4>}{props.note && <p>{props.note}</p>}</div><Stepper value={n} min={1} max={24} unit={props.unit ?? tg.t('servings', { n })} onChange={set} /></header>
  <div className="tg-rc-g">{parts.length > 0 && <div className="tg-rc-i">{groups.length ? groups.map((g) => <div key={g}><h5>{g}</h5>{rows(parts.filter((x) => x.group === g))}</div>) : rows(parts)}</div>}
    {steps.length > 0 && <ol className="tg-steps">{steps.map((s, i) => { const t = tg.num(s.minutes), sec = tg.num(s.seconds); return <li key={i}><span className="tg-step-i">{i + 1}</span><div>{s.text ? <><b>{s.title}</b><p>{s.text}</p></> : <p>{s.title}</p>}{(t || sec) && <Timer small minutes={t ?? 0} seconds={sec ?? 0} label={t ? tg.t('minutes', { n: t }) : tg.t('seconds', { n: sec })} />}</div></li> })}</ol>}</div>
</section>
