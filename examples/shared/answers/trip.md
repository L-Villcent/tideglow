Two days are enough: **one for the old town, one for the coast**. The old town is all hills, so climb in the morning and take the tram down.

```tideglow
<Schedule days={[
  { title: 'Day 1: old town', art: <Picture query="Alfama" en="Alfama" />, items: [{ time: '9:00', title: 'São Jorge Castle', text: 'at opening time, for the view' }, { time: '11:30', title: 'Alfama', text: 'down the steps' }, { time: '15:00', title: 'Tram 28', text: 'from the terminus, to get a seat' }, { time: '18:30', title: 'Santa Luzia', text: 'wait for the sunset' }] },
  { title: 'Day 2: Belém and the coast', art: <Picture query="Jerónimos Monastery" en="Jerónimos Monastery" />, items: [{ time: '9:30', title: 'Jerónimos Monastery', text: 'the cloister first' }, { time: '11:30', title: 'Custard tarts', text: 'sit inside, no queue' }, { time: '14:00', title: 'Cascais', text: 'forty minutes by train' }, { time: '17:00', title: 'Boca do Inferno', text: 'twenty minutes along the sea' }] },
]} />
```

It does not cost much. Most of it is the room.

```tideglow
const [n, setN] = useState(2)
const [room, setRoom] = useState(95)

<Stepper label="People" min={1} max={6} value={n} onChange={setN} />
<Slider label="Room per night" min={50} max={220} step={5} value={room} onChange={setRoom} unit="€" />
<Split title="Both days together" unit="€" items={[{ label: 'Room', value: room * 2 * Math.ceil(n / 2) }, { label: 'Food', value: 70 * n }, { label: 'Tickets', value: 25 * n }, { label: 'Transport', value: 16 * n }]} />
<Ask options={['What if it rains?', 'Swap day 2 for Sintra']} />
```
