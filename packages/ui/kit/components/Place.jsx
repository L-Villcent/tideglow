// One place: where it is and what it looks like
const x = tg.spot({ ...props, name: props.name ?? props.place ?? props.title }, props.city)
if (!x) return null
return tg.map({ ...props, title: props.title ?? x.name }, { kind: 'one', x }, [{ name: '', list: x.text ? [x] : [] }])
