// What there is around one place
const city = props.city ?? props.area, home = tg.spot(props.from ?? props.center ?? props.near ?? props.home, city)
const list = tg.arr(props.places ?? props.items ?? props.stops).map((s) => tg.spot(s, city)).filter(Boolean).slice(0, 20)
if (!home || !list.length) return null
return tg.map(props, { kind: 'near', mode: tg.go(props.mode) ?? 'foot', home, list }, [{ name: '', list }])
