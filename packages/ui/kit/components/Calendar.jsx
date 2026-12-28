// One month. marks says which day, or which days, and what for
const m = /^(\d{4})\D+(\d{1,2})/.exec(String(props.month ?? props.from ?? '')) ?? [0, 2026, 1], y = +m[1], mo = +m[2] - 1
const days = new Date(Date.UTC(y, mo + 1, 0)).getUTCDate(), sun = !!(props.sundayFirst ?? tg.t('sundayFirst')), lead = (new Date(Date.UTC(y, mo, 1)).getUTCDay() + (sun ? 0 : 6)) % 7
const dayOf = (v) => { if (typeof v === 'number') return v; const s = String(v ?? ''), f = /^(\d{4})\D(\d{1,2})\D(\d{1,2})/.exec(s); if (f) return Math.round((Date.UTC(+f[1], f[2] - 1, +f[3]) - Date.UTC(y, mo, 1)) / 864e5) + 1; const d = /(\d{1,2})日?$/.exec(s); return d ? +d[1] : null }
const marks = tg.items(props, 'marks', 'events').map((x) => ({ ...x, a: dayOf(x.date ?? x.from ?? x.day ?? x.time), b: dayOf(x.to ?? x.date ?? x.from ?? x.day ?? x.time) })).filter((x) => x.a != null)
const [sel, set] = useState(null), hit = (d) => marks.filter((x) => d >= x.a && d <= x.b), show = sel ? hit(sel) : []
return <figure className="tg-cal"><h4 className="tg-h">{props.title ?? tg.month(y, mo + 1)}</h4>
  <div className="tg-cal-g">{tg.weekdays(sun).map((w, i) => <small key={i}>{w}</small>)}
    {Array.from({ length: lead }, (_, i) => <span key={'e' + i} />)}
    {Array.from({ length: days }, (_, i) => { const d = i + 1, h = hit(d), x = h[0]; return <button type="button" key={d} data-has={h.length > 0} data-tone={x?.tone} data-from={x && x.a === d} data-to={x && x.b === d} data-sel={sel === d} disabled={!h.length} onClick={() => set(sel === d ? null : d)}><b>{d}</b>{x && (x.a === d || (lead + i) % 7 === 0) && <em>{x.title}</em>}{h.length > 1 && <i>+{h.length - 1}</i>}</button> })}</div>
  {show.length > 0 && <div className="tg-cal-d" key={sel}><b>{tg.date(mo + 1, sel)}</b>{show.map((x, i) => <p key={i}>{x.title}{x.text && <small>{x.text}</small>}</p>)}</div>}
</figure>
