const v = Math.min(5, Math.max(0, tg.num(props.value ?? props.children) ?? 0))
return <span className="tg-rate" role="img" aria-label={tg.t('rating', { v })}><Icon name="star" size={13} />{v.toFixed(1)}</span>
