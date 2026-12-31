// A trip: the stops of each day in order. Only names, how long to stay and a sentence; positions and ways are looked up by the map outside
const spots = (x) => tg.arr(x).map((s) => tg.spot(s, props.city ?? props.area)).filter(Boolean).slice(0, 14)
const src = tg.arr(props.days ?? props.groups)
const days = (src.length ? src : [{ stops: props.stops ?? props.places ?? props.items, start: props.start }]).slice(0, 10).map((d, i) => {
  const [small, big] = tg.split(d.name ?? d.title ?? d.label), at = d.start ?? d.time ?? props.start, h = typeof at === 'number' ? at : tg.isClock(at) ? tg.when(at) : null
  return { name: tg.cut(big ?? small, 14) ?? tg.t('day', { n: i + 1 }), start: h != null && h >= 0 && h < 24 ? Math.round(h * 60) : 540, list: spots(d.stops ?? d.places ?? d.items) }
}).filter((d) => d.list.length)
if (!days.length) return null
return tg.map(props, { kind: 'trip', mode: tg.go(props.mode ?? props.by) ?? 'foot', days }, days.length > 1 ? days : [{ ...days[0], name: '' }])
