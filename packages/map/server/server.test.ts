// npm test
// No network: answers have the shape of real ones. The shift of AMap is only a few waves here and has nothing to do with the real one. The key is made up.
import assert from 'node:assert/strict'
import { createServer, request } from 'node:http'
import { test } from 'node:test'
import { deflateSync } from 'node:zlib'
import type { LegSent, PlaceFound, Pos } from '../src/protocol'
import { choosePoi, hopsOf, shifter } from './amap'
import { climbs, probeOf, readPng } from './climb'
import { amap, mapServer, memoryCache, openStreetMap, type AMapOptions, type MapServerOptions, type OpenStreetMapOptions } from './index'
import { metres, pack, thin, unpack } from './line'
import { areaOf, bareCity, fold, hoursOf, inCity, localeOf, matches, withoutStation, type Found } from './names'
import { get, Later, turn } from './net'
import { node } from './node'
import { readRoute } from './osm'
import { choosePlace, chooseCity, cleanPlace } from './places'

const KEY = 'abcdef0123456789abcdef0123456789'
const APP = 'TestApp/1.0 (https://app.example)'
const good = (o: object) => ({ status: '1', info: 'OK', infocode: '10000', ...o })
const bad = (code: number) => ({ status: '0', info: 'secret text', infocode: String(code) })

// —— made-up places ——
const place = (name: string, lat: number, lon: number, o: Found & { names?: Record<string, string> } = {}): Found => ({
  category: 'amenity', type: 'place_of_worship', importance: 0.4, lat: String(lat), lon: String(lon), name,
  display_name: `${name}, 東山区, 京都市, 京都府, 日本`, address: { suburb: '東山区', city: '京都市', province: '京都府', country: '日本', country_code: 'jp' },
  boundingbox: [lat - 0.01, lat + 0.01, lon - 0.01, lon + 0.01].map(String), ...o, namedetails: { name, ...o.names },
})
const area = (addresstype: string, names: Record<string, string>, box: number[], address: Record<string, string>, importance = 0.7): Found => ({
  category: 'boundary', type: 'administrative', addresstype, importance, lat: String((box[0]! + box[1]!) / 2), lon: String((box[2]! + box[3]!) / 2), name: names['name:en'] ?? names.name, namedetails: names, address, boundingbox: box.map(String),
})
// As they answer with accept-language=en
const KYOTO = area('city', { name: '京都市', 'name:en': 'Kyoto', 'name:zh': '京都市' }, [34.8749, 35.3212, 135.559, 135.8784], { city: 'Kyoto', province: 'Kyoto Prefecture', country_code: 'jp' }, 0.709)
const TOKYO = area('province', { name: '東京都', 'name:en': 'Tokyo', 'name:zh': '东京都/東京都', 'name:ja': '東京' }, [20.21, 35.9, 135.85, 154.2], { province: 'Tokyo', country_code: 'jp' }, 0.834)
const NEW_YORK = area('city', { name: 'New York', 'name:en': 'New York', 'name:zh': '纽约;紐約', alt_name: 'New York City', official_name: 'City of New York' }, [40.4766, 40.9176, -74.2588, -73.7002], { city: 'New York', state: 'New York', country_code: 'us' }, 0.75)
const NEW_YORK_STATE = area('state', { name: 'New York', 'name:en': 'New York', 'name:zh': '纽约州;紐約州' }, [40.4766, 45.0159, -79.762, -71.791], { state: 'New York', country_code: 'us' }, 0.816)
const PARIS = area('city', { name: 'Paris', 'name:zh': '巴黎', 'name:en': 'Paris' }, [48.8156, 48.9022, 2.2241, 2.4698], { city: 'Paris', state: 'Ile-de-France', country_code: 'fr' }, 0.897)
const HANGZHOU = area('city', { name: '杭州市', 'name:en': 'Hangzhou' }, [29.18, 30.57, 118.33, 120.73], { city: 'Hangzhou', state: 'Zhejiang', country_code: 'cn', 'ISO3166-2-lvl4': 'CN-ZJ' })
const HONG_KONG = area('city', { name: '香港', 'name:en': 'Hong Kong' }, [22.1, 22.6, 113.8, 114.5], { city: 'Hong Kong', country_code: 'cn', 'ISO3166-2-lvl3': 'CN-HK' })
const KIYOMIZU = place('清水寺', 34.994303, 135.7844389, { names: { 'name:en': 'Kiyomizu-dera' }, extratags: { opening_hours: 'Mo-Su 06:00-18:00' } })

// —— a made-up internet ——
type Answer = object | Uint8Array | number | string | undefined
interface World {
  asked: { url: URL; init: RequestInit }[]
  said: string[]
  used: string[]
  q(): string[]
  amap(): string[]
  server: ReturnType<typeof mapServer>
}
interface Setup extends Omit<MapServerOptions, 'osm' | 'amap'> {
  osm?: Partial<OpenStreetMapOptions> | false
  amap?: Partial<AMapOptions> | false
  /** By question, by path of AMap */
  names?: Record<string, Found[]>
  they?: Record<string, Answer | ((u: URL) => Answer)>
  route?: (u: URL) => Answer
  height?: (u: URL) => Answer
}
const reply = (a: Answer) => (typeof a === 'number' ? new Response(null, { status: a }) : new Response((a instanceof Uint8Array || typeof a === 'string' ? a : JSON.stringify(a)) as string))
function world({ osm = {}, amap: am = false, names = {}, they = {}, route, height, ...o }: Setup = {}): World {
  const w = { asked: [], said: [], used: [] } as unknown as World
  globalThis.fetch = (async (raw: string, init: RequestInit) => {
    const url = new URL(raw)
    w.asked.push({ url, init })
    if (url.hostname.startsWith('nominatim')) return reply(names[url.searchParams.get('q')! + (url.searchParams.get('layer') ? ' poi' : '')] ?? [])
    if (url.hostname.startsWith('routing')) return reply(route?.(url) ?? { code: 'Ok', durations: [[0, 60, 70]], distances: [[0, 80, 90]], sources: [{ distance: 1 }], destinations: [{ distance: 1 }, { distance: 1 }, { distance: 1 }] })
    if (url.hostname === 's3.amazonaws.com') return reply(height?.(url) ?? slope(1))
    assert.equal(url.origin, 'https://restapi.amap.com')
    if (url.pathname.endsWith('/convert')) return reply(convert(url.searchParams))
    const r = they[url.pathname]
    return reply((typeof r === 'function' ? r(url) : r) ?? bad(30001))
  }) as typeof fetch
  w.q = () => w.asked.filter((a) => a.url.hostname.startsWith('nominatim')).map(({ url: { searchParams: p } }) => p.get('q')! + (p.get('layer') ? ' poi' : '') + (p.get('bounded') ? ' in' : ''))
  w.amap = () => w.asked.filter((a) => a.url.hostname === 'restapi.amap.com' && !a.url.pathname.endsWith('/convert')).map((a) => a.url.pathname)
  w.server = mapServer({
    onError: (m) => w.said.push(m), ...o,
    ...(osm && { osm: openStreetMap({ app: APP, gapMs: 1, ...osm }) }),
    ...(am && { amap: amap({ key: KEY, gapMs: 0, onUse: (k) => w.used.push(k), ...am }) }),
  })
  return w
}
const placeOf = async (w: World, o: object) => ((await w.server.ask({ ask: 'place', ...o })) as { place: PlaceFound | null }).place
const legsOf = async (w: World, o: object) => ((await w.server.ask({ ask: 'route', ...o })) as unknown as { legs: (LegSent | null)[] }).legs
const nearly = (a: Pos, b: Pos, m = 5) => assert.ok(metres(a, b) < m, `${metres(a, b).toFixed(1)} m`)

// —— names ——
test('comparing names: characters, case, marks, "The" do not count; a gate, a road, a direction more is another place', () => {
  assert.equal(fold('銀閣寺'), fold('银阁寺'))
  assert.equal(fold('Kiyomizu-dera'), fold('kiyomizu dera'))
  assert.equal(fold('龍安寺（京都）'), '龙安寺')
  assert.equal(fold('Musée d’Orsay'), fold("musee d'orsay"))
  assert.equal(fold('The British Museum'), fold('British Museum'))
  const r = (name: string, o: Found & { names?: Record<string, string> } = {}) => place(name, 35, 135, o)
  assert.equal(matches(['银阁寺'], r('慈照寺', { names: { alt_name: '東山慈照寺;銀閣寺' } })), 2)
  assert.equal(matches(['Kiyomizu-dera'], r('清水寺', { names: { 'name:en': 'Kiyomizudera Temple' } })), 2)
  assert.equal(matches(['Louvre'], r('Musée du Louvre', { category: 'tourism', type: 'museum', names: { 'name:en': 'Louvre Museum' } })), 2)
  assert.equal(matches(['清水寺'], r('慈照寺', { names: { 'name:etymology': '清水寺' } })), 0)
  assert.equal(matches(['祇园白川筋'], r('祇園白川')), 1)
  for (const [a, b] of [['清水寺', '清水寺前'], ['清水寺', '清水寺道'], ['建仁寺', '建仁寺町'], ['京都', '京都站'], ['圆山公园', '圆山'], ['Central', 'Central Park'], ['Paris', 'Paris Bar']] as const) assert.equal(matches([a], r(b)), 0, `${a} ${b}`)
  const rail = (name: string) => r(name, { category: 'railway', type: 'station' })
  assert.equal(matches(['京都站'], rail('京都')), 2)
  assert.equal(matches(['Kyoto Station'], rail('Kyoto')), 2)
  assert.equal(matches(['京都站'], r('京都')), 0)
  assert.equal(withoutStation('京都駅'), '京都')
  assert.equal(withoutStation('Kyoto Station'), 'Kyoto')
  for (const s of ['加油站', '高速服务站', '清水寺', '站', 'Kyoto']) assert.equal(withoutStation(s), '')
  assert.ok(bareCity('京都') && bareCity('杭州') && !bareCity('京都市') && !bareCity('东京都') && !bareCity('Kyoto'))
})
test('is the city in the address: 東京都 does not have 京都 in it, New York is not York', () => {
  const kyoto = ['京都市', 'Kyoto']
  assert.ok(inCity('清水寺, 東山区, 京都市, 京都府, 日本', ['京都']))
  assert.ok(inCity('Amanohashidate, Miyazu, Kyoto Prefecture, Japan', kyoto))
  assert.ok(inCity('天橋立, 宮津市, 京都府, 日本', kyoto))
  assert.ok(!inCity('清水寺, 台東区, 东京都/東京都, 日本', kyoto))
  assert.ok(inCity('某寺, 乌布, 巴厘省', ['巴厘岛乌布']))
  assert.ok(!inCity('京都, 新宿区, 日本', ['京都']), 'its own name does not count')
  assert.ok(!inCity('Minster, York, England', ['New York']))
  assert.ok(inCity('Niagara Falls, Niagara County, New York, United States', ['纽约', 'New York']))
  assert.ok(inCity('中央公园, New York County, 纽约;紐約, 纽约州;紐約州', ['纽约']))
})
test('area: simplified characters only for those who read them; city and district', () => {
  const a = { suburb: '東山区', city: '京都市', province: '京都府' }
  assert.equal(areaOf(a, '', 'zh-CN'), '京都市东山区')
  assert.equal(areaOf(a, '', 'ja'), '京都市東山区')
  assert.equal(areaOf({ suburb: '大安區', city: '臺北市' }, '', 'zh-TW'), '臺北市大安區')
  assert.equal(areaOf({ suburb: 'Higashiyama Ward', city: 'Kyoto' }), 'Kyoto, Higashiyama Ward')
  assert.equal(areaOf({ suburb: '7th Arrondissement', city_district: 'Paris', city: 'Paris' }), 'Paris, 7th Arrondissement')
  assert.equal(areaOf({ suburb: '7th Arrondissement', city: '巴黎' }, '', 'zh-CN'), '巴黎')
  assert.equal(areaOf({ county: 'New York County', city: '纽约;紐約' }, '', 'zh-CN'), '纽约')
  assert.equal(areaOf({ suburb: '灵隐街道', city: '西湖区', state: '浙江省', country_code: 'cn' }, '灵隐寺, 灵隐街道, 西湖区, 杭州市, 浙江省, 中国', 'zh-CN'), '杭州市西湖区')
  assert.equal(areaOf({ city: 'Xihu District', country_code: 'cn' }, 'Lingyin Temple, Xihu District, Hangzhou, Zhejiang, China'), 'Hangzhou, Xihu District')
  assert.equal(areaOf({}), '')
  assert.ok(areaOf({ city: 'C'.repeat(50), suburb: 'S'.repeat(50) }).length <= 60)
  assert.deepEqual(['zh', 'zh-Hans-CN', 'zh_CN', 'zh-TW', 'zh-Hant', 'en-US', 'ja'].map((l) => localeOf(l)), ['zh-CN', 'zh-CN', 'zh-CN', 'zh-TW', 'zh-Hant', 'en-US', 'ja'])
  assert.deepEqual(['清水寺', '清水の寺', 'Paris'].map((n) => localeOf('en&q=x', n)), ['zh-CN', 'ja', 'en'])
})
test('hours: only what is the same every day', () => {
  const all: [unknown, [number, number] | null][] = [['Mo-Su 09:00-17:30', [540, 1050]], ['06:00-18:00', [360, 1080]], ['24/7', [0, 1440]], ['00:00-24:00', [0, 1440]], ['Mo-Su,PH 18:00-02:00', [1080, 1560]], ['18:00-26:00', [1080, 1560]]]
  for (const s of ['Mo-Fr 09:00-17:00', 'Mo-Su 09:00-12:00,13:00-17:00', 'sunrise-sunset', '25:00-26:00', '09:00-09:00', '', undefined, [], '<b>']) all.push([s, null])
  for (const [s, want] of all) assert.deepEqual(hoursOf(s), want, String(s))
})
test('choosing: a bus stop gives way to the temple; outside, other names, two far apart: none', () => {
  const kyoto = chooseCity('京都', [TOKYO, KYOTO])!
  assert.equal(kyoto.cc, 'jp')
  assert.ok(kyoto.wide?.includes('京都市') && kyoto.wide.includes('kyoto'))
  assert.ok(kyoto.box[0] < 135.559 && kyoto.box[3] > 35.3212)
  assert.equal(chooseCity('京都', [TOKYO]), null)
  assert.equal(chooseCity('东京', [TOKYO])!.wide, undefined)
  assert.ok(chooseCity('New York', [NEW_YORK_STATE, NEW_YORK])!.box[3] < 41.1, 'the city, though the state is better known')
  assert.ok(chooseCity('纽约', [NEW_YORK_STATE, NEW_YORK])!.wide)
  assert.equal(chooseCity('Paris, France', [PARIS])!.cc, 'fr')
  const stop = place('清水寺', 34.99784, 135.7771, { category: 'highway', type: 'bus_stop', importance: 0.9 })
  assert.deepEqual(choosePlace(['清水寺'], [stop, KIYOMIZU], { area: kyoto, locale: 'zh-CN' }), { pos: [135.784439, 34.994303], area: '京都市东山区', open: [360, 1080], cn: false })
  assert.equal(choosePlace(['清水寺'], [place('清水寺', 35.5, 139.7)], { area: kyoto }), null)
  const shop = (lat: number, importance = 0.0001) => place('星巴克', lat, 135.77, { importance })
  assert.equal(choosePlace(['星巴克'], [shop(35.0), shop(35.05)], { area: kyoto }), null)
  assert.ok(choosePlace(['星巴克'], [shop(35.0), shop(35.001)], { area: kyoto }))
  assert.equal(choosePlace(['清水寺'], [{ ...KIYOMIZU, lat: '89' }, { ...KIYOMIZU, lon: 'x' }, {}, { name: '清水寺' }]), null)
})
test('cleaning: control characters and brackets go, long names are cut', () => {
  assert.deepEqual(cleanPlace({ name: ' 清水寺\n<b>', local: 3, city: '京都' }), { name: '清水寺 b', local: '', city: '京都' })
  assert.equal(cleanPlace({ name: 'x'.repeat(999) })!.name.length, 80)
  for (const p of [null, 3, {}, { name: ' ' }, { name: ['a'] }, { city: '京都' }]) assert.equal(cleanPlace(p), null)
})

// —— requests ——
test('queue: one at a time, starts apart; the service wants a break: nobody asks', async () => {
  const at: number[] = []
  let running = 0
  const job = async () => {
    at.push(Date.now())
    assert.equal(++running, 1)
    await new Promise((r) => setTimeout(r, 5))
    running--
  }
  await Promise.all([1, 2, 3].map((i) => turn(`https://queue.example/${i}`, 40, job)))
  assert.ok(at[1]! - at[0]! >= 38 && at[2]! - at[1]! >= 38)
  await assert.rejects(turn('https://queue.example', 1, async () => { throw new Later('busy', 60_000) }))
  let asked = false
  await assert.rejects(turn('https://queue.example', 1, async () => { asked = true }), (e: Later) => e.wait > 50_000)
  assert.equal(asked, false)
  await turn('https://other.example', 1, async () => {})
})
test('requests: no redirects, a limit, and errors that say nothing about the question', async () => {
  const from = (r: () => Response) => { globalThis.fetch = (async () => r()) as unknown as typeof fetch }
  const ask = () => get('https://a.example/?key=secret&q=清水寺', { who: 'It', max: 10 })
  const fails = (wait: number) => assert.rejects(ask(), (e: Later) => e instanceof Later && e.wait === wait && !/secret|清水|example/.test(e.message + String(e.cause ?? '')))
  from(() => new Response(null, { status: 429, headers: { 'retry-after': '7' } }))
  await fails(7000)
  from(() => new Response(null, { status: 503 }))
  await fails(5000)
  from(() => new Response(null, { status: 403 }))
  await fails(600_000)
  from(() => new Response('x', { status: 500 }))
  await fails(0)
  from(() => new Response('x'.repeat(11)))
  await fails(0)
  from(() => { throw new Error('https://a.example/?key=secret') })
  await fails(0)
  from(() => new Response(null, { status: 404 }))
  assert.equal(await ask(), null)
  const w = world({ names: { Kyoto: [KYOTO] } })
  await placeOf(w, { name: 'Kiyomizu-dera', city: 'Kyoto' })
  for (const { init } of w.asked) {
    assert.equal(init.redirect, 'manual')
    assert.ok(init.signal)
    assert.deepEqual(init.headers, { Accept: 'application/json', 'User-Agent': APP })
  }
})
test('app is required and has to be your own; at least one service', () => {
  for (const app of [undefined, '', '  ', 'Mozilla/5.0 (X11)', 'node', 'node-fetch/1.0', 'MapPreview/1.0', 'curl/8', '我的应用/1.0']) assert.throws(() => openStreetMap({ app } as OpenStreetMapOptions), /`app` has to name/)
  for (const app of [APP, 'NodeMaps/2 (me@maps.example)']) assert.ok(openStreetMap({ app }))
  assert.throws(() => openStreetMap({ app: APP, nominatim: 'nominatim.example' }), /address/)
  assert.throws(() => amap({ key: '' }), /key/)
  assert.throws(() => mapServer({}), /both/)
})

// —— places ——
test('places: city first (京都 needs 市), inside it the local name first; the city only once', async () => {
  const w = world({ names: { 京都: [TOKYO], 京都市: [KYOTO], 銀閣寺: [place('銀閣寺', 35.0269, 135.7983)], 南禅寺: [place('南禅寺', 35.0115, 135.7927)] } })
  const [a, b] = await Promise.all([placeOf(w, { name: '银阁寺', local: '銀閣寺', city: '京都' }), placeOf(w, { name: '南禅寺', local: 'Nanzenji', city: '京都' })])
  assert.deepEqual([a!.pos, b!.pos], [[135.7983, 35.0269], [135.7927, 35.0115]])
  assert.equal('cn' in a!, false)
  assert.deepEqual(w.q().sort(), ['京都', '京都市', '銀閣寺 in', 'Nanzenji in', '南禅寺 in'].sort())
})
test('places: found whatever the language of the city, of the name and of the answer', async () => {
  const en = { ...KIYOMIZU, name: 'Kiyomizu-dera', display_name: 'Kiyomizu-dera, Higashiyama Ward, Kyoto, Kyoto Prefecture, Japan', address: { suburb: 'Higashiyama Ward', city: 'Kyoto', province: 'Kyoto Prefecture', country_code: 'jp' } }
  for (const city of ['Kyoto', '京都', '京都市', 'Kyoto, Japan', 'kyoto']) for (const locale of ['en', 'zh']) for (const name of ['Kiyomizu-dera', '清水寺']) {
    const found = [locale === 'en' ? en : KIYOMIZU]
    const w = world({ names: { Kyoto: [KYOTO], kyoto: [KYOTO], 京都: [TOKYO], 京都市: [KYOTO], 'Kyoto, Japan': [KYOTO], 'Kiyomizu-dera': found, 清水寺: found } })
    assert.deepEqual(await placeOf(w, { name, city, locale }), { pos: [135.784439, 34.994303], area: locale === 'en' ? 'Kyoto, Higashiyama Ward' : '京都市东山区', open: [360, 1080] }, `${city} ${locale} ${name}`)
    assert.equal(w.asked.at(-1)!.url.searchParams.get('accept-language'), locale === 'en' ? 'en' : 'zh-CN')
  }
})
test('places: not in the city, but in the state with its name; no such city: it has to be in the address; stations', async () => {
  const far = place('天橋立', 35.57, 135.19, { names: { 'name:en': 'Amanohashidate' }, display_name: 'Amanohashidate, Miyazu, Kyoto Prefecture, Japan', address: { city: 'Miyazu', province: 'Kyoto Prefecture', country_code: 'jp' } })
  const w = world({ names: { 京都: [KYOTO], Paris: [PARIS], '天桥立, 京都': [far], '京都 poi': [place('京都', 34.9862, 135.76, { category: 'railway', type: 'station' })], '某寺, 无此城': [place('某寺', 35, 135)], 'X Bar, Paris': [place('X Bar', 48.8, 2.3)] } })
  assert.deepEqual(await placeOf(w, { name: '天桥立', city: '京都', locale: 'en' }), { pos: [135.19, 35.57], area: 'Miyazu' })
  assert.deepEqual((await placeOf(w, { name: '京都站', city: '京都' }))!.pos, [135.76, 34.9862])
  assert.equal(await placeOf(w, { name: '某寺', city: '无此城' }), null)
  assert.equal(await placeOf(w, { name: 'X Bar', city: 'Paris' }), null)
  assert.ok(!w.q().includes('X Bar, Paris'), 'Paris is no state')
})
test('places: kept, also "none" and in the cache given; a locale has its own; a cache that fails does not matter', async () => {
  const kept = new Map<string, [string, number]>()
  const cache = { get: async (k: string) => kept.get(k)?.[0], set: async (k: string, v: string, ms: number) => void kept.set(k, [v, ms]) }
  const names = { Kyoto: [KYOTO], 'Kiyomizu-dera': [KIYOMIZU] }
  const w = world({ names, cache })
  const ask = { name: 'Kiyomizu-dera', city: 'Kyoto', locale: 'en' }
  const [a, b] = await Promise.all([placeOf(w, ask), placeOf(w, ask)])
  assert.deepEqual(a, b)
  assert.equal(await placeOf(w, { ...ask, name: 'Nothing' }), null)
  const n = w.asked.length
  assert.equal(n, 4, 'city, place, and nothing twice')
  await placeOf(w, ask)
  await placeOf(w, { ...ask, name: 'Nothing' })
  assert.equal(w.asked.length, n)
  assert.deepEqual([...kept.values()].map(([, ms]) => ms / 86_400_000).sort((x, y) => x - y), [3, 90, 90])
  await placeOf(w, { ...ask, locale: 'zh' })
  assert.equal(w.asked.length, n + 1)
  assert.deepEqual(await placeOf(world({ cache }), ask), a)
  const broken = world({ names, cache: { get: () => { throw new Error('清水寺') }, set: async () => { throw new Error('清水寺') } } })
  assert.deepEqual(await placeOf(broken, ask), a)
  assert.deepEqual([...new Set(broken.said)], ['The cache failed'])
})
test('nominatim: another server, or none', async () => {
  const w = world({ osm: { nominatim: 'https://nominatim.own.example/maps/' }, names: { 清水寺: [KIYOMIZU] } })
  assert.ok(await placeOf(w, { name: '清水寺' }))
  assert.equal(w.asked[0]!.url.origin + w.asked[0]!.url.pathname, 'https://nominatim.own.example/maps/search')
  const off = world({ osm: { nominatim: false } })
  assert.equal(await placeOf(off, { name: '清水寺' }), null)
  assert.equal(off.asked.length, 0)
})
test('memory: a limit in number and size, what is old goes', () => {
  const c = memoryCache({ most: 2, bytes: 100 })
  c.set('a', '1', 1e6)
  c.set('b', '2', 1e6)
  assert.equal(c.get('a'), '1')
  c.set('c', '3', 1e6)
  assert.deepEqual(['a', 'b', 'c'].map((k) => c.get(k)), ['1', undefined, '3'])
  c.set('d', 'x'.repeat(48), 1e6)
  assert.deepEqual(['a', 'c', 'd'].map((k) => !!c.get(k)), [false, false, true])
  c.set('e', 'x'.repeat(99), 1e6)
  assert.equal(c.get('e'), undefined)
  c.set('f', '1', -1)
  assert.equal(c.get('f'), undefined)
})

// —— ways ——
const leg = (lon: number, lat: number, names: string[]) => ({
  distance: names.length * 100, duration: names.length * 80,
  steps: [...names.map((name, i) => ({ name, distance: 100, geometry: pack([[lon + i * 0.0011, lat], [lon + i * 0.0011 + 0.0011, lat]]) })), { name: '', distance: 0, geometry: pack([[lon + names.length * 0.0011, lat], [lon + names.length * 0.0011, lat]]) }],
})
const osrm = (legs: object[], far: number[] = []) => ({ code: 'Ok', routes: [{ legs }], waypoints: Array.from({ length: legs.length + 1 }, (_, i) => ({ distance: far[i] ?? 5 })) })
/** A PNG that uses all five filters */
function png(rgb: Uint8Array): Uint8Array {
  const row = 256 * 3
  const raw = new Uint8Array((row + 1) * 256)
  for (let y = 0; y < 256; y++) {
    raw[y * (row + 1)] = y % 5
    for (let x = 0; x < row; x++) {
      const o = y * row + x
      const [a, b, c] = [x > 2 ? rgb[o - 3]! : 0, y ? rgb[o - row]! : 0, x > 2 && y ? rgb[o - row - 3]! : 0]
      const p = a + b - c
      const [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)]
      raw[y * (row + 1) + 1 + x] = rgb[o]! - [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][y % 5]!
    }
  }
  const chunk = (kind: string, data: Uint8Array) => {
    const b = Buffer.alloc(12 + data.length)
    b.writeUInt32BE(data.length)
    b.write(kind, 4, 'latin1')
    b.set(data, 8)
    return b
  }
  const head = Buffer.alloc(13)
  head.writeUInt32BE(256, 0)
  head.writeUInt32BE(256, 4)
  head[8] = 8
  head[9] = 2
  const z = deflateSync(raw)
  return new Uint8Array(Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', z.subarray(0, 50)), chunk('IDAT', z.subarray(50)), chunk('IEND', Buffer.alloc(0))]))
}
/** `up` metres higher with every pixel to the east */
function slope(up: number): Uint8Array {
  const rgb = new Uint8Array(256 * 256 * 3)
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
    const h = 32768 + 100 + x * up
    rgb.set([h >> 8, h & 255, (h % 1) * 256], (y * 256 + x) * 3)
  }
  return png(rgb)
}
const A: Pos = [135.01, 35]
const B: Pos = [135.0111, 35]

test('lines: encoded as everybody does; thinner, but never 5 metres off', () => {
  const P: Pos[] = [[-120.2, 38.5], [-120.95, 40.7], [-126.453, 43.252]]
  assert.equal(pack(P), '_p~iF~ps|U_ulLnnqC_mqNvxq`@')
  assert.deepEqual(unpack(pack(P)), P)
  const long = Array.from({ length: 200 }, (_, i): Pos => [135 + i * 0.0001, 35 + Math.sin(i / 20) * 0.001])
  const T = thin(long)
  assert.ok(T.length < 40 && T.length > 5)
  assert.deepEqual([T[0], T.at(-1)], [long[0], long.at(-1)])
})
test('reading a way: too far from any road on foot is no way, by car it is', () => {
  const r = readRoute(osrm([leg(135, 35, ['A', '']), leg(135.0022, 35, ['B'])], [5, 5, 2000]), 'foot', 2)
  assert.deepEqual([r.legs[0]!.m, r.legs[0]!.s, r.legs[0]!.steps], [200, 160, [['A', 100, 0], ['', 100, 0]]])
  assert.deepEqual(unpack(r.legs[0]!.line), [[135, 35], [135.0022, 35]])
  assert.equal(r.legs[1], null)
  assert.ok(readRoute(osrm([leg(135, 35, ['A'])], [5, 2000]), 'car', 1).legs[0])
  assert.equal(unpack(readRoute(osrm([leg(135, 35, [])]), 'foot', 1).legs[0]!.line).length, 2)
  for (const b of [{ code: 'NoRoute' }, { code: 'Ok' }, { code: 'Ok', routes: [{ legs: [] }] }, null]) assert.deepEqual(readRoute(b, 'foot', 2).legs, [null, null])
})
test('climbs: heights along the way; all filters of PNG; long ways take coarser tiles', async () => {
  const rgb = Uint8Array.from({ length: 256 * 256 * 3 }, (_, i) => (i * 7919) >> 5)
  assert.deepEqual(await readPng(png(rgb) as Uint8Array<ArrayBuffer>), rgb)
  await assert.rejects(readPng(png(rgb).slice(0, 5000) as Uint8Array<ArrayBuffer>))
  await assert.rejects(readPng(new Uint8Array(100)))
  const { probe } = readRoute(osrm([leg(135.01, 35, ['A', 'B', 'C'])]), 'bike', 1)
  assert.equal(probe!.z, 12)
  const tile = await readPng(slope(2) as Uint8Array<ArrayBuffer>)
  const [up] = climbs(probe!, new Map(probe!.tiles.map((k) => [k, tile])))
  // A pixel is 360 / 2^20 degrees, so 0.0011 degrees are 3.2 of them, 2 m each
  assert.ok(Math.abs(up![1]! - 6.4) < 0.3 && up!.every((x) => x > 0), String(up))
  const long = probeOf([{ line: [[130, 35], [133, 36]], ends: [1] }])!
  assert.ok(long.z < 12 && long.tiles.length <= 12)
})
test('route: with climbs, kept; no heights: 0, and kept for an hour only; no way: leg by leg; transit is not asked', async () => {
  let broken = false
  const times: number[] = []
  const store = memoryCache()
  const w = world({
    cache: { get: store.get, set: (k, v, ms) => { times.push(ms / 3600_000); store.set(k, v, ms) } },
    route: (u) => (u.pathname.split(';').length > 2 ? 400 : u.pathname.includes('136') ? 400 : osrm([leg(135.01, 35, ['A'])])), height: () => (broken ? 500 : slope(1)),
  })
  const [one] = await legsOf(w, { go: 'foot', points: [A, B] })
  assert.ok(one!.steps[0]![2] > 1, String(one!.steps[0]![2]))
  assert.equal(w.asked[0]!.url.pathname, '/routed-foot/route/v1/foot/135.01,35;135.0111,35')
  const n = w.asked.length
  assert.deepEqual(await legsOf(w, { go: 'foot', points: [A, B] }), [one])
  assert.equal(w.asked.length, n)
  const legs = await legsOf(w, { go: 'bike', points: [A, B, [136, 35]] })
  assert.deepEqual([!!legs[0], legs[1]], [true, null])
  assert.equal(w.asked.length, n + 3, 'the same heights are not asked for again')
  broken = true
  const w2 = world({ osm: { height: 'https://s3.amazonaws.com/other/{z}/{x}/{y}.png' }, cache: { get: () => undefined, set: (_k, _v, ms) => times.push(ms / 3600_000) }, route: () => osrm([leg(135.01, 35, ['A'])]), height: () => 500 })
  assert.equal((await legsOf(w2, { go: 'foot', points: [A, B] }))[0]!.steps[0]![2], 0)
  assert.deepEqual(times, [720, 720, 1])
  assert.deepEqual(await legsOf(w, { go: 'transit', points: [A, B] }), [null])
})
test('routing: own servers, one of them left out, or none', async () => {
  const route = () => osrm([leg(135.01, 35, ['A'])])
  const w = world({ route, osm: { height: false, routing: { car: 'https://routing.own.example/' } } })
  assert.ok((await legsOf(w, { go: 'car', points: [A, B] }))[0])
  assert.equal(w.asked[0]!.url.href, 'https://routing.own.example/route/v1/driving/135.01,35;135.0111,35?overview=false&steps=true&geometries=polyline')
  assert.deepEqual(await legsOf(w, { go: 'foot', points: [A, B] }), [null])
  assert.deepEqual(await legsOf(world({ osm: { routing: false } }), { go: 'car', points: [A, B] }), [null])
})
test('table: from the first to the others; points that are wrong: nothing, and nobody is asked', async () => {
  const w = world()
  assert.deepEqual(await w.server.ask({ ask: 'table', go: 'car', points: [A, B, [135.02, 35]] }), { ok: true, to: [{ m: 80, s: 60 }, { m: 90, s: 70 }] })
  const n = w.asked.length
  for (const o of [{ go: 'fly', points: [A, B] }, { go: 'constructor', points: [A, B] }, { go: 'foot', points: [A, [181, 0]] }, { go: 'foot', points: [A, [NaN, 0]] }, { go: 'foot', points: [A, ['1', 2]] }, { go: 'foot', points: [A, [1, 2, 3]] }]) assert.deepEqual(await legsOf(w, o), [null])
  assert.deepEqual(await legsOf(w, { go: 'foot' }), [])
  assert.equal((await legsOf(w, { go: 'foot', points: Array(99).fill(A) })).length, 13)
  assert.equal(w.asked.length, n)
})

// —— AMap ——
const wave = ([x, y]: Pos): Pos => [0.0045 + 0.0002 * Math.sin(x * 6 * Math.PI) + 0.0004 * Math.sin(y * 2), -0.0023 + 0.0002 * Math.sin(y * 6 * Math.PI) + 0.0003 * Math.cos(x * 2)]
const theirs = (p: Pos): Pos => [p[0] + wave(p)[0], p[1] + wave(p)[1]]
const say = (p: Pos) => p.map((v) => v.toFixed(6)).join(',')
const convert = (q: URLSearchParams) => good({ locations: q.get('locations')!.split('|').map((s) => say(theirs(s.split(',').map(Number) as Pos))).join(';') })
const lineOf = (P: Pos[]) => P.map((p) => say(theirs(p))).join(';')
const WEST: Pos = [120.0968, 30.2408]
const MID: Pos = [120.12, 30.25]
const EAST: Pos = [120.1512, 30.2587]
const POI = {
  id: 'B0', name: '灵隐寺', location: say(theirs(WEST)), typecode: '110205', pname: '浙江省', cityname: '杭州市', adname: '西湖区', address: '法云弄1号', citycode: '0571',
  business: { opentime_today: '07:00-18:15', opentime_week: '周一至周日 07:00-18:15', rating: '4.9', cost: '75.00', tel: [], alias: '云林禅寺' },
  photos: [{ title: '大雄宝殿', url: 'http://store.is.autonavi.com/showpic/abc' }, { title: [], url: 'https://aos-comment.amap.com/B0/1.jpg' }, { title: 'x', url: 'https://example.org/1.jpg' }, { url: 'https://amap.com.example.org/1.jpg' }],
}

test('who: AMap if more than half is in mainland China; only OpenStreetMap is asked', async () => {
  const names = { Hangzhou: [HANGZHOU], 杭州: [HANGZHOU], 香港: [HONG_KONG], 京都市: [KYOTO], 灵隐寺: [place('灵隐寺', 30.24, 120.09, { address: { city: '杭州市', country_code: 'cn', 'ISO3166-2-lvl4': 'CN-ZJ' } })], 清水寺: [KIYOMIZU] }
  const w = world({ amap: {}, names })
  const who = async (...cities: string[]) => ((await w.server.ask({ ask: 'who', places: cities.map((city, i) => ({ name: `Place ${i}`, city })) })) as { by: string }).by
  assert.equal(await who('杭州', 'Hangzhou', '京都'), 'amap')
  assert.equal(await who('杭州', '京都'), 'osm')
  assert.equal(await who('香港'), 'osm')
  assert.equal(await who('Nowhere'), 'osm')
  assert.equal(await who('杭州', ''), 'amap')
  assert.equal(await who(''), 'osm')
  const bare = async (server: World['server'], ...L: string[]) => ((await server.ask({ ask: 'who', places: L.map((name) => ({ name })) })) as { by: string }).by
  assert.equal(await bare(w.server, '灵隐寺', '灵隐寺', '清水寺'), 'amap', 'the first two')
  assert.equal(await bare(w.server, '灵隐寺', '清水寺'), 'osm')
  for (const places of [undefined, 'x', [null]]) assert.deepEqual(await w.server.ask({ ask: 'who', places }), { ok: true, by: 'osm' })
  assert.equal(w.amap().length, 0)
  assert.equal(w.q().filter((q) => q === '杭州').length, 1)
  assert.equal(await bare(world({ amap: { allow: () => false }, names }).server, '灵隐寺'), 'osm')
  assert.equal(await bare(world({ osm: false, amap: {} }).server, 'Paris'), 'amap')
  assert.equal(await bare(world({ osm: { nominatim: false }, amap: {} }).server, '灵隐寺'), 'amap')
  assert.equal(await bare(world({ names }).server, '灵隐寺'), 'osm')
})
test('AMap, place: our position, all fields, photos only from their hosts; together only while it is asked for', async () => {
  const w = world({ amap: {}, names: { Hangzhou: [HANGZHOU] }, they: { '/v5/place/text': good({ pois: [POI] }) } })
  const { pos, ...rest } = (await placeOf(w, { name: 'Lingyin Temple', local: '灵隐寺', city: 'Hangzhou', by: 'amap' }))!
  nearly(pos, WEST)
  assert.deepEqual(rest, {
    area: '杭州市西湖区', address: '法云弄1号', open: [420, 1095], rating: 4.9, cost: 75,
    photos: [{ url: 'https://store.is.autonavi.com/showpic/abc', title: '大雄宝殿' }, { url: 'https://aos-comment.amap.com/B0/1.jpg' }],
  })
  const q = w.asked.find((a) => a.url.pathname === '/v5/place/text')!.url.searchParams
  assert.deepEqual(Object.fromEntries(q), { keywords: '灵隐寺', region: '杭州市', city_limit: 'true', page_size: '5', show_fields: 'business,photos', key: KEY })
  const n = w.amap().length
  await Promise.all([1, 2, 3].map(() => placeOf(w, { name: '灵隐寺', by: 'amap' })))
  assert.equal(w.amap().length, n + 1)
  await placeOf(w, { name: '灵隐寺', by: 'amap' })
  assert.equal(w.amap().length, n + 2)
  assert.deepEqual([...new Set(w.used)].sort(), ['other', 'search'])
  assert.equal(w.used.length, w.asked.filter((a) => a.url.hostname === 'restapi.amap.com').length)
})
test('AMap, place: [] is nothing; hours that are not simple stay text; what is not alike is none', async () => {
  let pois: unknown = [{ ...POI, name: '故宫博物院', pname: '北京市', cityname: '北京市', adname: '北京市', address: [], business: { opentime_today: '08:30-12:00 13:00-17:00', rating: [], cost: [] }, photos: [] }]
  const w = world({ osm: false, amap: {}, they: { '/v5/place/text': () => good({ pois }) } })
  const { pos: _, ...rest } = (await placeOf(w, { name: '故宫博物院' }))!
  assert.deepEqual(rest, { area: '北京市', hours: '08:30-12:00 13:00-17:00' })
  for (const v of [[], undefined, [{ ...POI, name: '灵隐寺停车场' }], [{ ...POI, location: [] }], [null]]) {
    pois = v
    assert.equal(await placeOf(w, { name: '灵隐寺' }), null)
  }
  assert.equal(await placeOf(w, { name: '灵隐寺', by: 'osm' }), null, 'there is no OpenStreetMap')
})
test('AMap: the most alike goes first; two of a name and kind far apart: none', () => {
  const p = (name: string, o = {}) => ({ ...POI, name, business: {}, ...o })
  const pick = (want: string, ...L: object[]) => choosePoi([want], L)?.p.name
  assert.equal(pick('灵隐寺', p('灵隐寺-售票处'), p('灵隐寺')), '灵隐寺')
  assert.equal(pick('云林禅寺', POI), '灵隐寺')
  assert.equal(pick('杭州灵隐寺', p('灵隐寺')), '灵隐寺')
  assert.equal(pick('西湖', p('杭州西湖风景名胜区')), '杭州西湖风景名胜区')
  assert.equal(pick('楼外楼', p('楼外楼(城西店)'), p('楼外楼(孤山路总店)')), '楼外楼(孤山路总店)')
  assert.equal(pick('灵隐寺', p('灵隐寺地铁站'), p('灵隐路')), undefined)
  assert.equal(pick('灵隐寺大雄宝殿', p('灵隐寺')), undefined)
  assert.equal(pick('人民公园', p('人民公园'), p('人民公园', { location: '121.47,31.23' })), undefined)
  assert.equal(pick('人民公园', p('人民公园'), p('人民公园', { location: '121.47,31.23', typecode: '150500' })), '人民公园')
})
test('AMap, positions: there and back within 5 metres, one request for a city; long lines do not jump; the sea', async () => {
  let asked = 0
  const s = shifter(async (_k, _p, p) => { asked++; assert.ok(p.locations!.split('|').length <= 40); return convert(new URLSearchParams(p)) })
  const P = Array.from({ length: 200 }, (_, i): Pos => [120.08 + (i % 20) * 0.004, 30.2 + Math.floor(i / 20) * 0.006])
  const [there, again] = await Promise.all([s.to(P), s.to(P)])
  assert.deepEqual(there, again)
  assert.equal(asked, 1)
  there.forEach((q, i) => nearly(q, theirs(P[i]!)))
  ;(await s.from(P.map(theirs))).forEach((q, i) => nearly(q, P[i]!))
  const long = Array.from({ length: 3000 }, (_, i): Pos => [116.4 + i * 0.0017, 39.9 - i * 0.0029])
  const Q = await s.to(long)
  assert.ok(asked <= 7, String(asked))
  for (let i = 1; i < long.length; i++) for (const k of [0, 1] as const) assert.ok(Math.abs(Q[i]![k] - long[i]![k] - (Q[i - 1]![k] - long[i - 1]![k])) < 0.00005)
  const coast = shifter(async (_k, _p, p) => ({ locations: p.locations!.split('|').map((t) => { const [x, y] = t.split(',').map(Number) as Pos; return x > 122 ? `${x},${y}` : `${x + 0.004},${y - 0.002}` }).join(';') }))
  nearly((await coast.to([[122.03, 30.01]]))[0]!, [122.034, 30.008], 1)
  let odd = true
  const wrong = shifter(async (_k, _p, p) => (odd ? { locations: '1,2' } : convert(new URLSearchParams(p))))
  await assert.rejects(wrong.to([WEST]), Later)
  odd = false
  nearly((await wrong.to([WEST]))[0]!, theirs(WEST))
})
test('AMap, by car: traffic in order, toll, lights, taxi; what is missing is left out', async () => {
  const steps = [
    { road_name: '灵隐路', step_distance: '3000', polyline: lineOf([WEST, [120.11, 30.246], MID]), tmcs: [{ tmc_status: '畅通', tmc_distance: '1000' }, { tmc_status: '畅通', tmc_distance: '500' }, { tmc_status: '缓行', tmc_distance: '1500' }] },
    { road_name: [], step_distance: '3200', polyline: { polyline: lineOf([MID, EAST]) }, tmcs: [{ tmc_status: '拥堵', tmc_distance: '1000' }, { tmc_status: '严重拥堵', tmc_distance: '1200' }, { tmc_status: '未知', tmc_distance: '1000' }] },
  ]
  let route: object = { taxi_cost: '23', paths: [{ distance: '6200', cost: { duration: '1080', tolls: '5', traffic_lights: '7' }, steps }] }
  const w = world({ amap: {}, they: { '/v5/direction/driving': () => good({ route }) } })
  const go = async () => (await legsOf(w, { go: 'car', points: [WEST, EAST], by: 'amap' }))[0]
  const { line, ...rest } = (await go())!
  assert.deepEqual(rest, { m: 6200, s: 1080, steps: [['灵隐路', 3000, 0], ['', 3200, 0]], jam: [['ok', 1500], ['slow', 1500], ['jam', 2200], ['', 1000]], toll: 5, lights: 7, taxi: 23 })
  nearly(unpack(line)[0]!, WEST)
  nearly(unpack(line).at(-1)!, EAST)
  route = { taxi_cost: [], paths: [{ distance: '10', cost: { duration: '9', tolls: '0', taxi: '12.5' }, steps: [{ step_distance: '10', polyline: lineOf([WEST, EAST]) }] }] }
  assert.deepEqual(Object.keys((await go())!).sort(), ['line', 'm', 's', 'steps', 'taxi'])
  route = { paths: [] }
  assert.equal(await go(), null)
})
test('AMap, on foot: leg by leg, one without a way; times added up', async () => {
  let n = 0
  const w = world({ amap: {}, they: { '/v5/direction/walking': () => (++n === 1 ? good({ route: { paths: [{ distance: '900', steps: [{ road: '法云弄', step_distance: '900', cost: { duration: '700' }, polyline: lineOf([WEST, MID]).replaceAll(';', ',') }] }] } }) : bad(20803)) } })
  const legs = await legsOf(w, { go: 'foot', points: [WEST, MID, EAST], by: 'amap' })
  assert.equal(legs.length, 2)
  assert.ok(legs.includes(null))
  const one = legs.find(Boolean)!
  assert.deepEqual([one.m, one.s, one.steps], [900, 700, [['法云弄', 900, 0]]])
})
test('AMap, public transport: walk, metro, walk; the city code once; a plan with a taxi is passed over', async () => {
  const walk = (m: number, s: number, P: Pos[]) => ({ distance: String(m), cost: { duration: String(s) }, steps: [{ distance: String(m), polyline: lineOf(P) }] })
  const metro = {
    walking: walk(300, 260, [WEST, [120.1, 30.241]]), exit: { name: 'B口' }, railway: [], taxi: [],
    bus: { buslines: [{ name: '地铁1号线(湘湖--萧山国际机场)', type: '地铁线路', distance: '5200', cost: { duration: '900' }, polyline: lineOf([[120.1, 30.241], MID, [120.15, 30.258]]), departure_stop: { name: '龙翔桥(地铁站)' }, arrival_stop: { name: '凤起路' }, via_stops: [{ name: '定安路' }, { name: '城站' }] }] },
  }
  const plan = { distance: '5900', cost: { duration: '1500', transit_fee: '4.0' }, segments: [metro, { walking: walk(400, 340, [[120.15, 30.258], EAST]), bus: { buslines: [] } }] }
  let transits: object[] = [plan]
  const w = world({ amap: {}, they: { '/v3/geocode/regeo': good({ regeocode: { addressComponent: { citycode: '0571' } } }), '/v5/direction/transit/integrated': () => good({ route: { transits } }) } })
  const go = async () => (await legsOf(w, { go: 'transit', points: [WEST, EAST], by: 'amap' }))[0]
  const one = (await go())!
  assert.deepEqual([one.m, one.s, one.fare], [5900, 1500, 4])
  assert.deepEqual(one.parts!.map(({ line: _, ...p }) => p), [
    { k: 'walk', m: 300, s: 260 },
    { k: 'ride', name: '地铁 1 号线', way: 'metro', from: '龙翔桥', to: '凤起路', m: 5200, s: 900, via: ['定安路', '城站'], exit: 'B口' },
    { k: 'walk', m: 400, s: 340 },
  ])
  nearly(unpack(one.line).at(-1)!, EAST)
  nearly(unpack(one.parts![1]!.line)[0]!, [120.1, 30.241])
  const n = w.amap().filter((p) => p.endsWith('regeo')).length
  transits = [{ ...plan, segments: [{ taxi: { price: '20', distance: '3000' } }, metro] }, { ...plan, distance: '1' }]
  assert.equal((await go())!.m, 1)
  transits = []
  assert.equal(await go(), null)
  assert.equal(w.amap().filter((p) => p.endsWith('regeo')).length, n)
  const rail = { trip: 'G7301', name: '上海--杭州', distance: '159000', time: '3600', departure_stop: { name: '上海虹桥', location: '121.32,31.19' }, arrival_stop: { name: '杭州东', location: '120.21,30.29' }, via_stop: [{ name: '嘉兴南', location: '120.7,30.7' }] }
  const [hop] = hopsOf([{ railway: rail }])
  assert.deepEqual({ ...hop, P: hop!.P.length }, { k: 'ride', name: 'G7301', way: 'rail', from: '上海虹桥', to: '杭州东', m: 159000, s: 3600, via: ['嘉兴南'], P: 3 })
})
test('AMap, table: asked the other way round; on foot only what is near', async () => {
  let results = [{ origin_id: '1', distance: '900', duration: '700' }, { origin_id: '2', distance: '0', duration: '0', info: 'x', code: '2' }]
  const w = world({ amap: {}, they: { '/v3/distance': () => good({ results }) } })
  const points = [WEST, [120.3, 30.3], [120.1, 30.242], MID]
  assert.deepEqual(await w.server.ask({ ask: 'table', go: 'foot', points, by: 'amap' }), { ok: true, to: [null, { m: 900, s: 700 }, null] })
  const q = w.asked.find((a) => a.url.pathname === '/v3/distance')!.url.searchParams
  assert.deepEqual([q.get('type'), q.get('origins')!.split('|').length], ['3', 2])
  nearly(q.get('destination')!.split(',').map(Number) as Pos, theirs(WEST))
  results = [{ origin_id: '3', distance: '3', duration: '3' }, { origin_id: '1', distance: '1', duration: '1' }]
  assert.deepEqual(await w.server.ask({ ask: 'table', go: 'car', points, by: 'amap' }), { ok: true, to: [{ m: 1, s: 1 }, null, { m: 3, s: 3 }] })
  const n = w.asked.length
  for (const go of ['bike', 'transit']) assert.deepEqual(await w.server.ask({ ask: 'table', go, points, by: 'amap' }), { ok: true, to: [null, null, null] })
  assert.equal(w.asked.length, n)
})
test('AMap gone: none given, not allowed, quota used up (only that kind), key refused (both); not again after that', async () => {
  const gone = { ok: false, gone: true }
  const search = { ask: 'place', name: '灵隐寺', by: 'amap' }
  const drive = { ask: 'route', go: 'car', points: [WEST, EAST], by: 'amap' }
  for (const am of [false, { allow: () => false }] as const) {
    const w = world({ amap: am })
    for (const q of [search, drive, { ...drive, ask: 'table' }]) assert.deepEqual(await w.server.ask(q), gone)
    assert.equal(w.asked.length + w.said.length, 0)
  }
  const over = world({ amap: {}, they: { '/v5/place/text': bad(10044), '/v5/direction/driving': good({ route: {} }) } })
  assert.deepEqual([await over.server.ask(search), await over.server.ask(search)], [gone, gone])
  assert.deepEqual(over.amap(), ['/v5/place/text'])
  assert.deepEqual(await over.server.ask(drive), { ok: true, legs: [null] })
  assert.deepEqual(over.said, ['place: AMap: the quota is used up (10044)'])
  const refused = world({ amap: {}, they: { '/v5/place/text': bad(10001) } })
  assert.deepEqual([await refused.server.ask(search), await refused.server.ask(drive)], [gone, gone])
})
test('for a moment not: ask again; nothing about the question or the key in logs and answers', async () => {
  let n = 0
  const w = world({ amap: {}, names: { 杭州: [HANGZHOU] }, they: { '/v5/place/text': bad(30001), '/v5/direction/driving': bad(10021), '/v5/direction/walking': () => (++n === 1 ? bad(10021) : good({ route: { paths: [] } })) }, route: () => 500 })
  const all = await Promise.all([
    w.server.ask({ ask: 'place', name: '灵隐寺', city: '杭州', by: 'amap' }), w.server.ask({ ask: 'route', go: 'car', points: [WEST, EAST], by: 'amap' }), w.server.ask({ ask: 'route', go: 'car', points: [WEST, EAST] }),
  ])
  assert.deepEqual(all, [{ ok: false, retry: true }, { ok: false, retry: true, wait: 5000 }, { ok: false, retry: true }])
  assert.deepEqual(w.said.sort(), ['place: AMap answered 30001', 'route: AMap is busy (10021)', 'route: The route service answered 500'])
  assert.deepEqual(await legsOf(w, { go: 'foot', points: [WEST, EAST], by: 'amap' }), [null], 'busy once, then there')
})

// —— HTTP ——
test('HTTP: only POST, only JSON, only questions, not too long', async () => {
  const { server } = world({ names: { 清水寺: [KIYOMIZU] } })
  const post = (body?: string) => server(new Request('https://app.example/map', { method: 'POST', body }))
  const ok = await post(JSON.stringify({ ask: 'place', name: '清水寺' }))
  assert.equal(ok.status, 200)
  assert.match(ok.headers.get('content-type')!, /^application\/json/)
  assert.equal(((await ok.json()) as { ok: boolean }).ok, true)
  for (const body of [undefined, '', 'x', 'null', '[]', '{}', '{"ask":"toString"}']) assert.equal((await post(body)).status, 400, body)
  assert.equal((await post(JSON.stringify({ ask: 'place', name: 'x'.repeat(21_000) }))).status, 413)
  assert.equal((await server(new Request('https://app.example/map'))).status, 405)
  await assert.rejects(server.ask({ ask: 'tile' }), TypeError)
})
test('node: with and without a body parser', async (t) => {
  const { server } = world({ names: { 清水寺: [KIYOMIZU] } })
  const body = JSON.stringify({ ask: 'place', name: '清水寺' })
  const handler = node(server)
  const http = createServer(async (req, res) => {
    const kind = req.url!.slice(1)
    if (kind === 'parsed' || kind === 'text') {
      let s = ''
      for await (const c of req) s += c
      Object.assign(req, { body: kind === 'text' ? s : JSON.parse(s) })
    } else if (kind === 'empty') Object.assign(req, { body: {} })
    await handler(req, res)
  })
  await new Promise<void>((r) => http.listen(0, '127.0.0.1', r))
  t.after(() => http.close())
  const ask = (path: string, method = 'POST', send = body) => new Promise<[number, string]>((ok, no) => {
    const r = request({ port: (http.address() as { port: number }).port, host: '127.0.0.1', path, method, agent: false }, async (res) => {
      let s = ''
      for await (const c of res) s += c
      ok([res.statusCode!, s])
    })
    r.on('error', no)
    r.end(method === 'POST' ? send : undefined)
  })
  for (const path of ['/raw', '/parsed', '/text', '/empty']) {
    const [status, s] = await ask(path)
    assert.equal(status, 200, path)
    assert.deepEqual(JSON.parse(s).place.pos, [135.784439, 34.994303])
  }
  assert.equal((await ask('/raw', 'GET'))[0], 405)
  assert.equal((await ask('/raw', 'POST', ''))[0], 400)
  assert.equal((await ask('/raw', 'POST', 'x'.repeat(300_000)))[0], 413)
})
