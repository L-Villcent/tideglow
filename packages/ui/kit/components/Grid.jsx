const n = Math.min(4, Math.max(1, Math.round(tg.num(props.cols ?? props.columns ?? 2) ?? 2)))
return <div className="tg-grid" data-n={n} data-cards={tg.arr(props.children).some((c) => c?.tag === Card)}>{props.children}</div>
