// Picks a chart by type. Also takes content={{ chartType, xKey, series, data }}
const c = props.content ?? {}, p = { ...c, ...props, content: undefined }, type = String(p.type ?? p.chartType ?? p.kind ?? 'line').toLowerCase()
if (c.meta) p.title ??= c.meta.title
if (Array.isArray(p.data) && p.xKey && Array.isArray(p.series) && p.series[0]?.dataKey) {
  p.labels = p.data.map((d) => d[p.xKey])
  p.unit ??= p.series[0].valueSuffix ?? p.series[0].valuePrefix
  if (/pie|donut/.test(type)) p.items = p.data.map((d) => ({ title: d[p.xKey], value: d[p.series[0].dataKey] }))
  p.series = p.series.map((s) => ({ name: s.label ?? s.dataKey, values: p.data.map((d) => d[s.dataKey]) }))
  if (!/pie|donut|scatter/.test(type)) p.data = undefined
}
if (/pie|donut/.test(type)) return <PieChart {...p} />
if (/scatter|point|bubble/.test(type)) return <ScatterChart {...p} />
if (/bar|column/.test(type)) return /h|row/.test(p.orientation ?? p.layout ?? '') ? <Bars {...p} /> : <BarChart {...p} stacked={p.stacked ?? /stack/.test(type)} />
return <LineChart {...p} />
