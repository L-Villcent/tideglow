// Every word a map card says by itself, and how times, distances and prices are written. {x} is filled in; 'one|many' picks by n.
import type { Go } from './protocol'

export const en = {
  comma: ', ',
  /** Between how long to stay and what the model says about a place */
  then: '. ',
  min: '{n} min',
  hour: '{n} h',
  hourMin: '{h} h {m} min',
  metre: '{n} m',
  km: '{n} km',
  price: '¥{n}',
  foot: 'Walk',
  bike: 'Bike',
  car: 'Drive',
  transit: 'Transit',
  how: '{x} {by}',
  byFoot: 'on foot',
  byBike: 'by bike',
  byCar: 'by car',
  byTransit: 'by public transport',
  metro: 'Metro',
  bus: 'Bus',
  rail: 'Train',
  // the map
  zoomOut: 'Zoom out',
  zoomIn: 'Zoom in',
  reset: 'Reset the view',
  ctrlScroll: 'Hold Ctrl and scroll to zoom the map',
  cmdScroll: 'Hold ⌘ and scroll to zoom the map',
  noMap: 'The map cannot be shown',
  noTiles: 'The map could not be loaded',
  retry: 'Try again',
  notFound: 'Not found on the map',
  source: 'Source',
  amap: 'AMap',
  /** To the page of OpenStreetMap about mistakes on the map */
  fix: 'Fix the map',
  asking: 'Asking AMap',
  noAmap: 'AMap cannot be reached',
  update: 'Update',
  updateTraffic: 'Update the traffic',
  updating: 'Updating',
  notUpdated: 'Could not update',
  trafficAt: 'Traffic {t}',
  // on the phone
  phone: 'Open on your phone',
  openIn: 'Open in {app}',
  scan: 'Scan with the camera to open it in {app}',
  google: 'Google Maps',
  copyLink: 'Copy the link',
  copied: 'Copied',
  places: '{n} place|{n} places',
  // photos
  photo: 'View the photo',
  photos: 'Photos',
  previous: 'Previous photo',
  next: 'Next photo',
  close: 'Close',
  openSource: 'Open the source page',
  // a trip
  day: 'Day {n}',
  days: 'Days',
  play: 'Play',
  pause: 'Pause',
  time: 'Time',
  left: 'Scroll left',
  right: 'Scroll right',
  stay: 'Stay {t}',
  start: 'Start',
  leaves: 'Leaves at {t}',
  about: 'about {t}',
  noTraffic: 'without traffic',
  climb: 'about {n} m up',
  jammed: '{d} of heavy traffic',
  to: 'To {name}',
  // nearby
  all: 'All',
  eat: 'Food',
  cafe: 'Coffee',
  see: 'Sights',
  kinds: 'Kind',
  sort: 'Sort by',
  far: 'Distance',
  rating: 'Rating',
  cost: 'Price',
  openNow: 'Open now',
  within: '{n} place, up to {t} {by}|{n} places, up to {t} {by}',
  // the way there
  noRoute: 'No route found',
  carNoTraffic: 'Driving times are without traffic',
  including: 'Leaving at {t}, with {what}',
  waiting: 'waiting times',
  traffic: 'current traffic',
  and: ' and ',
  taxi: 'Taxi about {c}',
  toll: 'Toll {c}',
  lights: '{n} traffic light|{n} traffic lights',
  stops: '{n} stop|{n} stops',
  exit: 'exit {e}',
  change: ' → ',
  changes: '{line}, {n} changes',
  uphill: 'Uphill {d}',
  flat: 'Flat {d}',
  around: 'Around {road}',
  ok: 'Clear',
  slow: 'Slow',
  jam: 'Heavy',
  // hours
  always: 'Open 24 hours',
  closesAt: 'Open until {t}',
  opensAt: 'Opens at {t}',
  closedAt: 'Closed at {t}',
  closedToday: 'Closed today',
  closed: 'Closed',
}
export type Words = typeof en
export const zh: Words = {
  comma: '，',
  then: '，',
  min: '{n} 分',
  hour: '{n} 小时',
  hourMin: '{h} 小时 {m} 分',
  metre: '{n} 米',
  km: '{n} 公里',
  price: '{n} 元',
  foot: '步行',
  bike: '骑行',
  car: '开车',
  transit: '地铁',
  how: '{by} {x}',
  byFoot: '步行',
  byBike: '骑行',
  byCar: '开车',
  byTransit: '地铁',
  metro: '地铁',
  bus: '公交',
  rail: '火车',
  zoomOut: '缩小地图',
  zoomIn: '放大地图',
  reset: '复位',
  ctrlScroll: '按住 Ctrl 并滚动可缩放地图',
  cmdScroll: '按住 ⌘ 并滚动可缩放地图',
  noMap: '无法显示地图',
  noTiles: '无法加载地图',
  retry: '重试',
  notFound: '无法定位',
  source: '地点来源',
  amap: '高德地图',
  fix: '修正地图',
  asking: '正在查询高德地图',
  noAmap: '无法连接高德地图',
  update: '更新',
  updateTraffic: '更新路况',
  updating: '正在更新',
  notUpdated: '无法更新',
  trafficAt: '路况 {t}',
  phone: '在手机上打开',
  openIn: '在{app}中打开',
  scan: '用相机扫码，在{app}中打开',
  google: '谷歌地图',
  copyLink: '复制链接',
  copied: '已复制',
  places: '{n} 个地点',
  photo: '查看照片',
  photos: '照片',
  previous: '上一张',
  next: '下一张',
  close: '关闭',
  openSource: '打开来源网页',
  day: '第 {n} 天',
  days: '日期',
  play: '播放',
  pause: '暂停',
  time: '时间',
  left: '向左',
  right: '向右',
  stay: '停 {t}',
  start: '起点',
  leaves: '{t} 出发',
  about: '约 {t}',
  noTraffic: '不含堵车',
  climb: '爬升约 {n} 米',
  jammed: '拥堵 {d}',
  to: '前往{name}',
  all: '全部',
  eat: '吃饭',
  cafe: '咖啡甜品',
  see: '景点',
  kinds: '类别',
  sort: '排序',
  far: '距离',
  rating: '评分',
  cost: '人均',
  openNow: '营业中',
  within: '{by} {t}以内，{n} 处',
  noRoute: '无法查询路线',
  carNoTraffic: '开车不含堵车',
  including: '{t} 出发，含{what}',
  waiting: '等车',
  traffic: '当前路况',
  and: '和',
  taxi: '打车约 {c}',
  toll: '过路费 {c}',
  lights: '红绿灯 {n} 个',
  stops: '{n} 站',
  exit: '{e}出站',
  change: ' 转 ',
  changes: '{line}，换乘 {n} 次',
  uphill: '上坡 {d}',
  flat: '平路 {d}',
  around: '{road}一带',
  ok: '畅通',
  slow: '缓行',
  jam: '拥堵',
  always: '24 小时开放',
  closesAt: '营业到 {t}',
  opensAt: '{t} 开始营业',
  closedAt: '已打烊，营业到 {t}',
  closedToday: '今日休息',
  closed: '未营业',
}

const BY = { foot: 'byFoot', bike: 'byBike', car: 'byCar', transit: 'byTransit' } as const
/** Words of one language, put to use */
export class Say {
  readonly words: Words
  constructor(readonly locale: string, own: Partial<Words> = {}) {
    this.words = { ...(/^zh/i.test(locale) ? zh : en), ...own }
  }
  /** One of the words, filled in */
  t(key: keyof Words, v: Record<string, string | number> = {}): string {
    const [one, many] = this.words[key].split('|') as [string, string?]
    return (many !== undefined && v.n !== 1 ? many : one).replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? ''))
  }
  /** What there is of these, with commas */
  list(...parts: (string | null | undefined | false | 0)[]): string {
    return parts.filter(Boolean).join(this.words.comma)
  }
  go(g: Go): string {
    return this.words[g]
  }
  by(g: Go): string {
    return this.words[BY[g]]
  }
  /** '6.8 km on foot', '4 min by car' */
  how(g: Go, x: string): string {
    return this.t('how', { x, by: this.by(g) })
  }
  span(min: number): string {
    const m = Math.max(1, Math.round(min))
    const h = Math.floor(m / 60)
    return !h ? this.t('min', { n: m }) : m % 60 ? this.t('hourMin', { h, m: m % 60 }) : this.t('hour', { n: h })
  }
  far(m: number): string {
    return m < 995 ? this.t('metre', { n: Math.max(10, Math.round(m / 10) * 10) }) : this.t('km', { n: (m / 1000).toFixed(m < 1e4 ? 1 : 0) })
  }
  /** Prices only come from AMap, in CNY */
  price(n: number): string {
    return this.t('price', { n: Math.round(n * 10) / 10 })
  }
}
