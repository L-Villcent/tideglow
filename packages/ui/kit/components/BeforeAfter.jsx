// Drag the line in the middle. Both pictures have to be the same size
const [v, set] = useState(50)
return <figure className="tg-ba" style={{ '--v': v + '%' }}><div className="tg-ba-b"><div data-side="b">{props.before}</div><div data-side="a">{props.after}</div><u /><input type="range" min={0} max={100} value={v} aria-label={tg.t('beforeAfter')} onChange={(e) => set(+e.target.value)} /></div><figcaption><span>{props.beforeLabel ?? tg.t('before')}</span><span>{props.afterLabel ?? tg.t('after')}</span></figcaption></figure>
