const n = Math.min(12, Math.max(1, Number(props.n ?? props.count ?? 3) || 3)), w = [92, 78, 86, 64, 90, 72]
return <div className="tg-lines">{Array.from({ length: n }, (_, i) => <i key={i} style={{ width: (n > 1 && i === n - 1 ? 46 : w[i % 6]) + '%', ...(props.color ? { background: props.color, opacity: 1 } : {}) }} />)}</div>
