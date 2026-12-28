// Holds the place until its name is complete, then the page looks for it
const alt = String(props.alt ?? props.caption ?? props.query ?? tg.t('picture'))
const r = String(props.ratio ?? '3/2').match(/^\s*([\d.]+)\s*[\/:x]?\s*([\d.]*)/)
const ratio = r ? Math.min(3, Math.max(0.6, r[1] / (r[2] || 1))) : 1.5
return <figure className="tg-pic" data-tg-pic={props.wip ? undefined : '1'} data-tg-query={String(props.query ?? alt).slice(0, 120)} data-tg-en={String(props.en ?? '').slice(0, 120)} data-tg-page={String(props.page ?? '').slice(0, 1000)}>
  <div className="tg-pic-s" data-tg-slot="1" role="img" aria-label={alt} style={{ aspectRatio: ratio + ' / 1', maxWidth: ratio < 1 ? Math.round(ratio * 480) + 'px' : null }}><span>{props.wip ? props.alt ?? props.caption ?? '' : alt}</span></div>
  <figcaption>{props.caption && <span>{props.caption}</span>}<span data-tg-src="1" /></figcaption>
</figure>
