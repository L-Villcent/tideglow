const style = {}
if (props.bg ?? props.background) style.background = props.bg ?? props.background
if (props.ink ?? props.color) style.color = props.ink ?? props.color
return <div className="tg-win" style={style}>
  <div className="tg-win-t"><span>{props.title ?? ''}</span><i /><i /><i /></div>
  <div className="tg-win-b" style={props.style ?? {}}>{props.children ?? <Lines n={4} />}</div>
</div>
