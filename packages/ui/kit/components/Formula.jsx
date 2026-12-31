// A formula and each of its quantities. What it calculates is not run here, @tideglow/math does it
const vars = props.vars ?? props.variables ?? props.items ?? props.data
return tg.sum(props, { kind: 'formula', tex: tg.tex(props), vars, lets: props.lets ?? props.let, calc: props.calc ?? props.expr ?? props.compute, out: props.out ?? props.output ?? props.result, solve: props.solve ?? props.find, detail: props.detail ?? props.extra }, [{ t: tg.tex(props) }, ...tg.signs(vars), ...tg.signs([props.out ?? props.output ?? props.result])])
