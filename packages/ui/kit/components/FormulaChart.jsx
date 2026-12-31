// A formula and its graph. The curve is calculated by @tideglow/math
const vars = props.vars ?? props.variables ?? props.params
return tg.sum(props, { kind: 'chart', tex: tg.tex(props), vars, lets: props.lets ?? props.let, y: props.y ?? props.calc ?? props.expr, x: props.x, yUnit: props.yUnit ?? props.unit, range: props.yRange ?? props.range, marks: props.marks ?? props.parts }, [{ t: tg.tex(props) }, ...tg.signs(vars)])
