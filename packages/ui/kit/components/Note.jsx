// One thing to mind: a line on the left, its colour says how serious
const tone = tg.tone(props.tone ?? props.type) ?? 'accent'
return <aside className="tg-note" data-tone={tone}><div>{(props.title ?? props.label) && <b>{props.title ?? props.label}</b>}<span>{props.children ?? props.text}</span></div></aside>
