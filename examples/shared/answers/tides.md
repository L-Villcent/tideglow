Because the Moon stretches the sea into an oval with **two bulges**: one facing the Moon, one on the far side. As the Earth turns, every coast passes both of them in a day.

```tideglow
const [h, setH] = useState(0)
const a = (h / 24.8) * 2 * Math.PI
const level = Math.round(120 * Math.cos(2 * a))
const x = 170 + 62 * Math.cos(a), y = 120 - 62 * Math.sin(a)

<svg viewBox="0 0 560 240">
  <ellipse cx="170" cy="120" rx="104" ry="72" fill="var(--soft)" />
  <circle cx="170" cy="120" r="62" fill="var(--sheet)" stroke="var(--ink)" strokeWidth="1.5" />
  <text x="170" y="125" fontSize="15" textAnchor="middle" fill="var(--muted)">Earth</text>
  <circle cx={x} cy={y} r="7" fill="var(--accent)" />
  <text x={170 + 92 * Math.cos(a)} y={125 - 86 * Math.sin(a)} fontSize="14" fontWeight="600" textAnchor="middle" fill="var(--accent)">coast</text>
  <circle cx="490" cy="120" r="20" fill="var(--muted)" />
  <text x="490" y="166" fontSize="15" textAnchor="middle" fill="var(--muted)">Moon</text>
  <path d="M300 120H444m-9 -6l9 6l-9 6" fill="none" stroke="var(--line)" strokeWidth="2" />
  <text x="372" y="106" fontSize="14" textAnchor="middle" fill="var(--muted)">pull</text>
</svg>
<Slider label="Hours passed" min={0} max={24.8} step={0.2} value={h} onChange={setH} unit="h" />
<Stats items={[{ label: 'Water level', value: level, unit: 'cm', tone: 'accent' }, { label: 'Right now', value: level > 90 ? 'High tide' : level < -90 ? 'Low tide' : Math.sin(2 * a) > 0 ? 'Going out' : 'Coming in' }]} />
```

The far bulge is the surprising one. The Moon pulls hardest on the water nearest to it, less on the centre of the Earth, and least on the water behind. That water is simply **left behind**.

```tideglow
<Bars title="Pull of the Moon, centre of the Earth = 100" items={[{ label: 'Sea facing the Moon', value: 103.4 }, { label: 'Centre of the Earth', value: 100 }, { label: 'Sea on the far side', value: 96.8 }]} max={104} />
<Ask options={['Why is high tide 50 minutes later every day?', 'Does the Sun cause tides too?']} />
```
