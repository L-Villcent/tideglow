At one load a day it **pays for itself in about four years**. The real gain is time: more than two hundred hours a year.

```tideglow
const [week, setWeek] = useState(7)
const [price, setPrice] = useState(480)
const hours = Math.round(week * 52 * 0.6)
const save = Math.round(week * 52 * 0.33)
const [years, total] = [Array.from({ length: 11 }, (_, i) => i + ''), Array.from({ length: 11 }, (_, i) => Math.round(save * i - price))]

<Slider label="Loads per week" min={2} max={14} value={week} onChange={setWeek} unit="" />
<Slider label="Price of the machine" min={250} max={1200} step={10} value={price} onChange={setPrice} unit="€" />
<Stats items={[{ label: 'Pays off after', value: (price / save).toFixed(1), unit: 'years', tone: 'accent' }, { label: 'Saved per year', value: save, unit: '€' }, { label: 'Time saved per year', value: hours, unit: 'h' }]} />
<LineChart title="When it starts to pay" unit="€" labels={years} values={total} />
```

Two things matter more than the price:

```tideglow
<ProsCons pros={['Built-in holds a whole day of dishes', 'Tabletop needs no new cabinet and moves with you']} cons={['Built-in takes a 60 cm cabinet', 'Tabletop has no room for a large pan']} />
<Note title="Measure the pipes first" tone="warn">More than two metres from the sink needs an extra connection.</Note>
```
