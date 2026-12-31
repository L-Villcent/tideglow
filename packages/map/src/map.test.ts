// npm test. Only what needs no browser
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { blend } from './atlas'
import { costOf, chinaNow, jams, lineName, openAt, rideLine, rideName, stuck } from './facts'
import { climb, clock, Day, frame, type Hop, type Leg, merc, metres, Path, type Pos, roads, slices, strays, toT, toX, unmerc, unpack } from './geo'
import { fit, gcj, link, mainland } from './link'
import { another, parseSpec, type Spec, type Spot, specKey, whoKey } from './spec'
import { en, Say, zh } from './words'

const Z = new Say('zh-CN')
const E = new Say('en')
const near = (a: number, b: number, off = 1e-6) => assert.ok(Math.abs(a - b) <= off, `${a} is not ${b}`)
const A: Pos = [135.7844, 34.9943]
const B: Pos = [135.7811, 35.0007]
const C: Pos = [135.7785, 35.0036]
const ROME: Pos = [12.5, 41.9]
const spot = (name: string, stay?: number): Spot => ({ name, stay, kind: 'see' })
const leg = (m: number, s: number, up = 0): Leg => ({ m, s, line: [], steps: [['', m, up]] })
const spec = (o: object): Spec | null => parseSpec(JSON.stringify(o), Z)

test('spec: what is wrong is nothing, what is unknown is left out', () => {
  for (const x of [undefined, '', '{', 'null', '[]', '{"kind":"trip"}', '{"kind":"trip","days":[{"list":[]}]}', '{"kind":"near","home":{"name":"x"}}', '{"kind":"way","a":{"name":"x"}}', '{"kind":"globe"}']) assert.equal(parseSpec(x, Z), null, x)
  const s = spec({ kind: 'trip', title: 'x'.repeat(999), mode: 'rocket', evil: 1, days: [{ start: 9999, list: [{ name: ' 甲 ', stay: -5, text: 'y'.repeat(999), pos: [1, 2] }, { name: '' }, 3, null] }] })
  assert.ok(s?.kind === 'trip')
  assert.equal(s.mode, 'foot')
  assert.ok(!('evil' in s) && (s.title?.length ?? 0) < 200)
  assert.equal(s.days[0]!.start, 540)
  assert.equal(s.days[0]!.list.length, 1)
  assert.ok(s.days[0]!.list[0]!.name === '甲' && !('pos' in s.days[0]!.list[0]!) && s.days[0]!.list[0]!.stay === undefined)
})
test('spec: ways to go, each once', () => {
  const way = (modes: unknown) => { const s = spec({ kind: 'way', a: { name: 'a' }, b: { name: 'b' }, modes }); return s?.kind === 'way' ? s.modes : null }
  assert.deepEqual(way(['foot', 'foot', 'x', 'car']), ['foot', 'car'])
  assert.deepEqual(way(null), ['transit', 'car', 'bike', 'foot'])
})
test('spec: is it another map, or the same one going on?', () => {
  const way = (a: string, more = {}) => spec({ kind: 'way', a: { name: a }, b: { name: 'End' }, ...more })!
  const trip = (...L: string[]) => spec({ kind: 'trip', days: [{ list: L.map((name) => ({ name })) }] })!
  assert.equal(another(way('North'), way('South')), true)
  assert.equal(another(way('North'), way('North', { title: 'There', modes: ['car'] })), false)
  assert.equal(another(way('North'), trip('North')), true)
  assert.equal(another(way('Nor', { wip: true }), way('North')), false)
  assert.equal(another(trip('a', 'b'), trip('a', 'c')), false)
  assert.equal(another(trip('a', 'b'), trip('d')), true)
  assert.notEqual(specKey(way('a')), specKey(way('b')))
})
test('spec: who answers is asked once for a city', () => {
  const at = (name: string, city?: string): Spot => ({ name, kind: 'see', city })
  assert.equal(whoKey([at('a', '北京'), at('b')]), whoKey([at('c', '北京')]))
  assert.notEqual(whoKey([at('a', '北京')]), whoKey([at('a', '京都')]))
  assert.equal(whoKey([at('a'), at('b'), at('c')]), whoKey([at('a'), at('b')]))
  assert.notEqual(whoKey([at('a'), at('b')]), whoKey([at('b')]))
})

test('geo: there and back', () => {
  const [x, y] = unmerc(...merc(A))
  near(x, A[0]); near(y, A[1])
  assert.ok(metres(A, B) > 700 && metres(A, B) < 820)
  assert.deepEqual(unpack('_p~iF~ps|U_ulLnnqC_mqNvxq`@'), [[-120.2, 38.5], [-120.95, 40.7], [-126.453, 43.252]])
  assert.deepEqual(unpack(''), [])
})
test('geo: everything fits into the frame, inside its margins', () => {
  const f = frame([A, B, C], 700, 330, { l: 64, r: 64, t: 40, b: 52 }, 15)
  const s = 512 * 2 ** f.zoom
  const o = merc(f.center)
  for (const p of [A, B, C]) {
    const q = merc(p)
    const x = (q[0] - o[0]) * s + 350
    const y = (q[1] - o[1]) * s + 165
    assert.ok(x > 63.9 && x < 636.1 && y > 39.9 && y < 278.1, `${x}, ${y}`)
  }
  near(frame([A], 700, 330, { l: 0, r: 0, t: 0, b: 0 }, 14).zoom, 14)
})
test('geo: along a line', () => {
  const p = new Path()
  p.add([A, A, B]); p.add([B, C])
  assert.equal(p.line.length, 3)
  assert.deepEqual(p.point(0), A)
  near(p.point(1)![0], C[0])
  assert.equal(new Path().point(0.5), null)
})
test('geo: a day', () => {
  const pos: Record<string, Pos | null> = { a: A, b: B, c: C, no: null }
  const day = (names: string[], l: Leg | null = leg(1000, 900, 20)) => new Day(names.map((n) => spot(n, 30)), 510, (s) => pos[s.name]!, () => l)
  const d = day(['a', 'b', 'c'])
  assert.deepEqual(d.halts.map((h) => h.in), [510, 555, 600])
  assert.deepEqual([d.t1, d.m, climb(d)], [630, 2000, 40])
  assert.deepEqual(d.where(500), { k: 0, i: 0 })
  assert.equal(d.where(547).i, -1)
  assert.deepEqual(d.where(9999), { k: 1, i: 2 })
  const S = slices(d)
  assert.deepEqual(S.map((s) => s.i), [0, -1, 1, -1, 2])
  near(S.at(-1)!.x + S.at(-1)!.w, 1)
  for (const t of [510, 530, 547, 560, 600, 630]) near(toT(S, toX(S, t)), t, 1e-4)
  // A place that was not found takes its time, and the way goes past it
  const no = day(['a', 'no', 'c'])
  assert.ok(!no.halts[1]!.leg && no.halts[2]!.leg)
  assert.deepEqual(no.path.line, [A, C])
  // No way: a straight line, and no distance
  const none = day(['a', 'b'], null)
  assert.equal(none.m, 0)
  assert.deepEqual(none.path.line, [A, B])
})
test('geo: too far from the others was the wrong place; of two, nobody knows', () => {
  assert.deepEqual([...strays([A, B, ROME, C], 25_000)], [2])
  assert.equal(strays([A, ROME], 25_000).size, 0)
})
test('geo: roads', () => {
  const R = roads([['五条通', 900, 0], ['', 20, 0], ['五条坂', 500, 30], ['清水坂', 400, 25]], 'foot', Z)
  near(R.reduce((a, r) => a + r.w, 0), 1)
  assert.ok(R[0]!.k === 'line' && R[0]!.name === '五条通' && R.at(-1)!.k === 'up')
  assert.equal(roads([['Hill Road', 1000, 90]], 'car', E)[0]!.k, 'line')
})

test('words: both languages have the same places to fill in', () => {
  const holes = (s: string) => [...new Set(s.match(/\{\w+\}/g))].sort().join()
  for (const k of Object.keys(en) as (keyof typeof en)[]) assert.equal(holes(zh[k]), holes(en[k]), k)
})
test('words: times and distances', () => {
  assert.deepEqual([510, 599.6, 1441].map(clock), ['8:30', '10:00', '0:01'])
  assert.deepEqual([0.2, 40, 60, 65].map((x) => Z.span(x)), ['1 分', '40 分', '1 小时', '1 小时 5 分'])
  assert.deepEqual([0.2, 40, 60, 65].map((x) => E.span(x)), ['1 min', '40 min', '1 h', '1 h 5 min'])
  assert.deepEqual([3, 554, 996, 8386, 12400].map((x) => Z.far(x)), ['10 米', '550 米', '1.0 公里', '8.4 公里', '12 公里'])
  assert.deepEqual([3, 554, 996, 8386, 12400].map((x) => E.far(x)), ['10 m', '550 m', '1.0 km', '8.4 km', '12 km'])
  assert.equal(new Say('en', { min: '{n} minutes' }).span(5), '5 minutes')
})

test('facts: is it open?', () => {
  const at = (h: number, m = 0) => h * 60 + m
  const say = (hours: string, t: number) => openAt({ hours }, t, Z)
  assert.deepEqual(say('10:00-22:00', at(20, 40)), { on: true, say: '营业到 22:00', mark: '' })
  assert.deepEqual(say('10:00-20:00', at(20, 40)), { on: false, say: '已打烊，营业到 20:00', mark: '未营业' })
  assert.equal(say('11:00-14:00 17:00-21:30', at(15))?.say, '17:00 开始营业')
  assert.equal(say('11:00-14:00 17:00-21:30', at(18))?.say, '营业到 21:30')
  assert.equal(say('17:00–次日02:00', at(1))?.say, '营业到 2:00')
  assert.equal(say('17:00-02:00', at(3))?.on, false)
  assert.equal(say('24小时营业', at(3))?.on, true)
  assert.equal(say('周一休息', at(3))?.on, false)
  assert.equal(say('以店内公告为准', at(3)), null)
  assert.equal(openAt(undefined, 0, Z), null)
  assert.equal(openAt({ open: [600, 1320] }, at(12), E)?.on, true)
  assert.equal(chinaNow(Date.UTC(2026, 0, 1, 20, 5)), at(4, 5))
})
test('facts: traffic', () => {
  const r = jams([['ok', 4000], ['jam', 30], ['slow', 2000], ['', 500], ['jam', 1400]])
  assert.deepEqual(r.parts.map((x) => x.k), ['ok', 'slow', 'line', 'jam'])
  near(r.parts.reduce((a, x) => a + x.w, 0), 1)
  assert.deepEqual(r.sums.map((x) => x.k), ['ok', 'slow', 'jam'])
  assert.equal(stuck({ ...leg(1, 1), jam: [['ok', 900], ['jam', 300], ['slow', 50], ['jam', 120]] }), 420)
  assert.equal(stuck(null), 0)
})
test('facts: public transport', () => {
  const ride = (name: string, s = 600, way: Hop['way'] = 'metro'): Hop => ({ k: 'ride', m: 1000, s, line: [], name, way, halts: ['甲', '乙'] })
  assert.equal(lineName(ride('杭州地铁1号线(湘湖--萧山国际机场)')), '1 号线')
  assert.equal(lineName(ride('夜班318路')), '夜班 318 路')
  assert.equal(rideLine([ride('1路'), ride('2路'), ride('3路')], Z), '1 路，换乘 2 次')
  assert.equal(rideName([ride('1路', 300, 'bus'), ride('地铁1号线', 900)], Z), '地铁')
  assert.equal(costOf({ ...leg(1, 1), parts: [ride('地铁 1 号线')], fare: 4 }, Z), '1 号线，4 元')
  assert.equal(costOf(leg(1, 1), Z), '')
})

const p = (name: string, x: number, y: number) => ({ name, pos: [x, y] as Pos })
test('link: positions for AMap', () => {
  const [x, y] = gcj([116.39123, 39.90692])
  near(x, 116.39747, 5e-4); near(y, 39.90832, 5e-4)
})
test('link: AMap only for mainland China', () => {
  for (const q of [[116.4, 39.9], [120.2, 30.25], [114.06, 22.55], [76, 39.47], [126.6, 45.8], [110.3, 20], [91.1, 29.65], [87.6, 43.8], [121.6, 38.9], [102.7, 25], [118.1, 24.5]] as Pos[]) assert.equal(mainland(q), true, String(q))
  for (const q of [[135.77, 35], [126.98, 37.57], [114.17, 22.3], [121.56, 25.03], [113.54, 22.19], [105.85, 21.03], [106.9, 47.9], [85.3, 27.7], [127.7, 26.2], [131.9, 43.1], [77.2, 28.6], [2.35, 48.86]] as Pos[]) assert.equal(mainland(q), false, String(q))
})
test('link: addresses', () => {
  const P = [p('断桥', 120.1471, 30.2604), p('灵隐寺 A&B', 120.0967, 30.2437)]
  assert.match(link({ to: 'amap', kind: 'spots', P, say: '' }), /^https:\/\/uri\.amap\.com\/marker\?markers=120\.15\d+,30\.25\d+,%E6%96%AD%E6%A1%A5%7C120\.10\d+,30\.24\d+,%E7%81%B5%E9%9A%90%E5%AF%BA%20A%26B&callnative=1$/)
  assert.match(link({ to: 'amap', kind: 'way', P, go: 'transit', say: '' }), /navigation\?from=120\..*&to=120\..*&mode=bus&callnative=1$/)
  const G = [p('a', 135.7, 35), p('b', 135.71, 35.01), p('c', 135.72, 35.02)]
  assert.equal(link({ to: 'google', kind: 'spots', P: G.slice(0, 1), say: '' }), 'https://www.google.com/maps/search/?api=1&query=35.00000%2C135.70000')
  assert.equal(link({ to: 'google', kind: 'spots', P: G, go: 'foot', say: '' }), 'https://www.google.com/maps/dir/?api=1&origin=35.00000%2C135.70000&destination=35.02000%2C135.72000&waypoints=35.01000%2C135.71000&travelmode=walking')
  const many = Array.from({ length: 14 }, (_, i) => p(`${i}`, 120 + i / 100, 30))
  assert.equal(link({ to: 'amap', kind: 'spots', P: many, say: '' }).split('%7C').length, 10)
  assert.equal(fit('google', many).length, 11)
  assert.equal(link({ to: 'amap', kind: 'spots', P: [], say: '' }), '')
})

test('atlas: new colours up to here, the old ones after', () => {
  assert.deepEqual(blend([[0, 'a'], [0.4, 'b'], [0.7, 'c']], [[0, 'x'], [0.5, 'y']], 0.5), [[0, 'x'], [0.5, 'y'], [0.7, 'c']])
  assert.deepEqual(blend([[0, 'a'], [0.4, 'b'], [0.7, 'c']], [[0, 'x'], [0.5, 'y']], 0.45), [[0, 'x'], [0.45, 'b'], [0.7, 'c']])
})
