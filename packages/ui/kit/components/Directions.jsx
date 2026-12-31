// From one place to another, several ways compared
const a = tg.spot(props.from ?? props.start ?? props.origin, props.city), b = tg.spot(props.to ?? props.end ?? props.destination, props.city)
if (!a || !b) return null
const want = tg.arr(props.modes ?? props.mode ?? props.by).map(tg.go).filter(Boolean)
return tg.map(props, { kind: 'way', a, b, modes: [...new Set(want.length ? want : ['transit', 'car', 'bike', 'foot'])] }, [{ name: '', list: [a, b] }])
