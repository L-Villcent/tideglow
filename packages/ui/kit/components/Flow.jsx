// Steps and what leads where: places are worked out here. A long text shows below when its step is pressed
const list = tg.items(props, 'nodes', 'steps').map((x) => ({ ...x, id: String(x.id ?? x.key ?? x.title) }))
const link = (e) => Array.isArray(e) ? { a: String(e[0]), b: String(e[1]), t: e[2] } : typeof e === 'string' ? (([a, b]) => ({ a, b }))(e.split(/\s*(?:->|→)\s*/)) : { a: String(e.from ?? e.source ?? e.a), b: String(e.to ?? e.target ?? e.b), t: e.label ?? e.text }
let edges = Array.isArray(props.edges ?? props.links) ? (props.edges ?? props.links).filter((e) => e && !e.wip).map(link) : list.slice(1).map((x, i) => ({ a: list[i].id, b: x.id }))
const name = (id) => list.find((x) => x.id === id) ?? list.find((x) => x.title === id)
for (const e of edges) for (const k of ['a', 'b']) { const hit = name(e[k]); if (hit) e[k] = hit.id; else if (!props.wip && e[k] && e[k] !== 'undefined') list.push({ id: e[k], title: e[k] }) }
edges = edges.filter((e) => e.a !== e.b && list.some((x) => x.id === e.a) && list.some((x) => x.id === e.b)).slice(0, 80)
if (!list.length) return null
const [picked, pick] = useState(null)
const N = new Map(list.slice(0, 40).map((x) => { const lines = tg.wrap(x.title, 9, 3), sub = x.text && tg.wide(x.text) <= 12 ? x.text : null; return [x.id, { x, lines, sub, w: Math.max(64, Math.max(...lines.map(tg.wide), sub ? tg.wide(sub) * 0.86 : 0) * 14 + 34), h: lines.length * 20 + (sub ? 17 : 0) + 20, L: 0 }] }))
// Layers: turn the edges that go back, then put every node after all it comes from
const mark = {}, back = new Set(), walk = (id) => { mark[id] = 1; for (const e of edges) if (e.a === id) { if (mark[e.b] === 1) back.add(e); else if (!mark[e.b]) walk(e.b) } mark[id] = 2 }
const starts = [...N.keys()].filter((id) => !edges.some((e) => e.b === id)); for (const id of [...starts, ...N.keys()]) if (!mark[id]) walk(id)
const fwd = edges.filter((e) => !back.has(e))
for (let i = 0; i < N.size; i++) for (const e of fwd) N.get(e.b).L = Math.max(N.get(e.b).L, N.get(e.a).L + 1)
const deep = Math.max(...[...N.values()].map((n) => n.L)) + 1
const row = (props.direction ?? props.dir) ? /right|row|lr|horizontal|横/i.test(props.direction ?? props.dir) : (() => { const w = []; for (const n of N.values()) w[n.L] = Math.max(w[n.L] ?? 0, n.w); return w.reduce((a, x) => a + x, 0) + (deep - 1) * (edges.some((e) => e.t) ? 84 : 48) < 700 })()
// An edge across several layers takes a place in each of them and so keeps clear of the nodes
const lay = Array.from({ length: deep }, () => []); for (const n of N.values()) lay[n.L].push(n)
for (const e of fwd) { const a = N.get(e.a), b = N.get(e.b); e.via = []; for (let l = a.L + 1; l < b.L; l++) { const d = { w: 14, h: 14, L: l, thin: true }; lay[l].push(d); e.via.push(d) } e.path = [a, ...e.via, b] }
const near = new Map(); for (const e of fwd) e.path.forEach((n, i) => { if (i) { near.set(n, [...(near.get(n) ?? []), e.path[i - 1]]); near.set(e.path[i - 1], [...(near.get(e.path[i - 1]) ?? []), n]) } })
const span = (n) => row ? n.h : n.w, gap = row ? 18 : 24
for (const l of lay) { let p = 0; for (const n of l) { n.c = p + span(n) / 2; p += span(n) + gap } for (const n of l) n.c -= (p - gap) / 2 }
for (let r = 0; r < 14; r++) for (const l of r % 2 ? lay : [...lay].reverse()) {
  for (const n of l) { const q = (near.get(n) ?? []).filter((m) => r > 9 || (r % 2 ? m.L < n.L : m.L > n.L)); n.z = q.length ? q.reduce((a, m) => a + m.c, 0) / q.length : n.c }
  if (r < 8) l.sort((a, b) => a.z - b.z)
  let p = -1e9; for (const n of l) { n.c2 = Math.max(n.z, p + span(n) / 2); p = n.c2 + span(n) / 2 + gap }
  const off = l.reduce((a, n) => a + n.c2 - n.z, 0) / l.length; for (const n of l) n.c = n.c2 - off
}
let m = 0; for (const [i, l] of lay.entries()) { const t = Math.max(...l.map((n) => row ? n.w : n.h)); for (const n of l) n.m = m + t / 2; m += t + (row ? (edges.some((e) => e.t && N.get(e.a).L === i) ? 84 : 48) : edges.some((e) => e.t && N.get(e.a).L === i) ? 54 : 36) }
const every = lay.flat(), lo = Math.min(...every.map((n) => n.c - span(n) / 2)), hi = Math.max(...every.map((n) => n.c + span(n) / 2)), pad = back.size ? 34 : 3
for (const n of every) { const c = n.c - lo + 3; n.X = row ? n.m + 3 : c; n.Y = row ? c : n.m + 3 }
const W = Math.max(...every.map((n) => n.X + n.w / 2)) + 3 + (row ? 0 : pad), H = Math.max(...every.map((n) => n.Y + n.h / 2)) + 3 + (row ? pad : 0)
const end = (n, s) => n.thin ? [n.X, n.Y] : row ? [n.X + (s * n.w) / 2, n.Y] : [n.X, n.Y + (s * n.h) / 2]
const curve = (e) => { let d = ''; e.path.forEach((n, i) => { if (!i) return; const [x, y] = end(e.path[i - 1], 1), [u, v0] = end(n, -1), last = i === e.path.length - 1, u2 = row && last ? u - 5 : u, v = !row && last ? v0 - 5 : v0, h = row ? (u2 - x) / 2 : (v - y) / 2; d += (i > 1 ? '' : 'M' + x + ',' + y) + (row ? 'C' + (x + h) + ',' + y + ' ' + (u2 - h) + ',' + v + ' ' : 'C' + x + ',' + (y + h) + ' ' + u2 + ',' + (v - h) + ' ') + u2 + ',' + v }); return d }
const tip = (x, y, a) => <path className="tg-fl-h" d="M-7,-4L0,0L-7,4Z" transform={'translate(' + x + ' ' + y + ') rotate(' + a + ')'} />
const long = list.filter((x) => x.text && tg.wide(x.text) > 12), cur = list.find((x) => x.id === picked) ?? long[0], live = (e) => picked != null && (e.a === picked || e.b === picked)
return <figure className="tg-flow">{props.title && <h4 className="tg-h">{props.title}</h4>}<div className="tg-flow-x"><svg viewBox={'0 0 ' + Math.ceil(W) + ' ' + Math.ceil(H)} width={Math.ceil(W)} height={Math.ceil(H)} style={{ minWidth: Math.min(W, Math.max(300, W * 0.72)) }} role="img" aria-label={props.title ?? tg.t('flow')}>
  {fwd.map((e, i) => { const a = e.path[0], b = e.path.at(-1), [x, y] = end(b, -1), q = e.path[1], [sx, sy] = end(a, 1), [tx, ty] = end(q, -1); return <g key={e.a + e.b + i} className="tg-fl-e" data-on={live(e)}><path d={curve(e)} pathLength="1" fill="none" />{tip(x, y, row ? 0 : 90)}{e.t && <text x={(sx + tx) / 2} y={(sy + ty) / 2 + 4} textAnchor="middle">{e.t}</text>}</g> })}
  {[...back].map((e, i) => { const a = N.get(e.a), b = N.get(e.b); return row ? <g key={'b' + i} className="tg-fl-e" data-back="true" data-on={live(e)}><path d={'M' + a.X + ',' + (a.Y + a.h / 2) + 'C' + a.X + ',' + (H + 6) + ' ' + b.X + ',' + (H + 6) + ' ' + b.X + ',' + (b.Y + b.h / 2 + 5)} fill="none" />{tip(b.X, b.Y + b.h / 2, -90)}{e.t && <text x={(a.X + b.X) / 2} y={H - 3} textAnchor="middle">{e.t}</text>}</g> : <g key={'b' + i} className="tg-fl-e" data-back="true" data-on={live(e)}><path d={'M' + (a.X + a.w / 2) + ',' + a.Y + 'C' + (W + 6) + ',' + a.Y + ' ' + (W + 6) + ',' + b.Y + ' ' + (b.X + b.w / 2 + 5) + ',' + b.Y} fill="none" />{tip(b.X + b.w / 2, b.Y, 180)}{e.t && <text x={W - 4} y={(a.Y + b.Y) / 2} textAnchor="end">{e.t}</text>}</g> })}
  {[...N.values()].map((n) => { const k = String(n.x.kind ?? n.x.type ?? ''), ask = /ask|decision|if|判断/.test(k), r = /start|end|begin|finish/.test(k) ? n.h / 2 : 9, c = 9, x = n.X - n.w / 2, y = n.Y - n.h / 2, t = n.Y - ((n.lines.length - 1) * 20 + (n.sub ? 17 : 0)) / 2 + 5; return <g key={n.x.id} className="tg-fl-n" data-tone={n.x.tone} data-on={cur === n.x && long.length > 0} data-ask={ask} data-go={long.length > 0} onClick={() => pick(picked === n.x.id ? null : n.x.id)}>{ask ? <path d={'M' + (x + c) + ',' + y + 'H' + (x + n.w - c) + 'L' + (x + n.w) + ',' + n.Y + 'L' + (x + n.w - c) + ',' + (y + n.h) + 'H' + (x + c) + 'L' + x + ',' + n.Y + 'Z'} /> : <rect x={x} y={y} width={n.w} height={n.h} rx={r} />}{n.lines.map((l, i) => <text key={i} x={n.X} y={t + i * 20} textAnchor="middle">{l}</text>)}{n.sub && <text className="tg-fl-s" x={n.X} y={t + n.lines.length * 20 - 2} textAnchor="middle">{n.sub}</text>}</g> })}
</svg></div>{cur?.text && long.length > 0 && <p className="tg-fl-t" key={cur.id}><b>{cur.title}</b>{cur.text}</p>}</figure>
