// One step per line, equals signs aligned. The real one is drawn by @tideglow/math outside of the frame
const all = props.steps ?? props.items ?? props.data ?? props.children
// A step may be written as ['formula', 'why']: do not flatten
const steps = (Array.isArray(all) ? all : tg.arr(all)).filter((x) => x && (typeof x === 'string' || typeof x === 'object'))
return tg.sum(props, { kind: 'derive', steps }, steps.map((s) => (typeof s === 'string' ? { t: s } : Array.isArray(s) ? { t: s[0], n: s[1] } : { t: s.tex ?? s.latex ?? s.formula ?? s.math ?? s.eq, n: s.why ?? s.text ?? s.note ?? s.reason ?? s.desc })))
