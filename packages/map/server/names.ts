// Is what was found the place that was meant? And how to write its area and its hours.
// A wrong mark is worse than none: a name that does not fit, or fits several places, counts as not found.

/** Traditional Chinese and Japanese characters to simplified ones, those common in names of places. In each group, all become the last */
const SAME = `閣阁 銀银 龍竜龙 橋桥 東东 車车 駅驛站 園园 國国 圓円圆 館舘馆 廣広广 場塲场 門门 宮宫 島嶋岛 濱浜滨 灣湾 鐵鉄铁 樓楼 廟庙 齋斎斋 縣県县 區区 澤沢泽 瀧滝泷 櫻桜樱 鳥鸟 馬马 魚鱼
雞鶏鸡 飯饭 麵麺麪面 華华 葉叶 黃黄 陽阳 陰阴 會会 學学 醫医 藥薬药 書书 觀観观 靈霊灵 寶寳宝 藏蔵藏 臺台 萬万 壽寿 壹弌一 錢銭钱 傳伝传 應応应 經経经 綠緑绿 紅红 長长 張张 間间 關関关 開开
險険险 雲云 電电 氣気气 歸帰归 歷歴历 淨浄净 淺浅 溫温 湯汤 熱热 獨独 產産产 發発髮发 總総总 聖圣 聲声 舊旧 莊荘庄 藝芸艺 蘭兰 蘆芦 蘇苏 號号 覺覚觉 譽誉 豐豊丰 貓猫 貝贝 賓宾 軒轩 遊游 運运
邊辺边 鄉郷乡 鎮鎭镇 鏡镜 鐘鍾钟 鎌镰 倉仓 雙双 靜静 頂顶 頭头 風风 飛飞 騨驒 鳳凤 鶴鹤 鷹鹰 鷺鹭 鹽塩盐 麥麦 齒歯齿 龜亀龟 條条 圖図图 團団团 壺壷壶 夢梦 奧奥 實実实 峽峡 嶺岭 嶽岳 帶帯带
廳庁厅 廚厨 彌弥 德徳德 戀恋 戰戦战 戶戸户 攝摂摄 數数 晝昼 曉暁晓 榮栄荣 樂楽乐 樹树 澀渋涩 濟済济 瀨瀬濑 營営营 爐炉 獻献 畫画 當当 疊畳叠 眞真 禪禅 禮礼 稻稲 穀谷 築筑 絲糸丝 續続续 聽聴听
與与 處処处 蟲虫 衛卫 見见 親亲 訪访 詩诗 語语 讀読读 貴贵 賀贺 轉転转 農农 連连 鄰隣邻 裡裏里 鋪舗舖铺 錦锦 鍋锅 鶯莺 陳陈 陸陆 階阶 際际 雜雑杂 離离 難难 靑青 韓韩 願愿 餅饼 魯鲁 鮮鲜
鴨鸭 麗丽 齊斉齐 內内 冰氷冰 劍剣剑 劇剧 劉刘 勝胜 參参 吳呉吴 單単单 嚴厳严 巖岩 庫库 廈厦 徑径 後后 惠恵惠 愛爱 慶庆 來来 業业 橫横 歐欧 滿満满 漢汉 潤润 澗涧 灘滩 燈灯 獅狮 環环 盤盘
碼码 窯窑 節节 紀纪 紙纸 細细 網网 綾绫 線线 緣縁缘 織织 繡绣 義义 聯联 臨临 興兴 蓮莲 薩萨 藍蓝 誠诚 賢贤 軍军 輝辉 輪轮 達达 遠远 鄭郑 鈴铃 銅铜 霧雾 順顺 頤颐 類类 騰腾 鯉鲤 鯨鲸 鰻鳗
鴻鸿 鵝鹅 鵬鹏 鷗鸥 壇坛 舍舎舍 專専专 對対对 徹彻 從従从 拂払拂 揚扬 擴拡扩 栃枥 樣様样 檜桧 瀋沈 瓊琼 祿禄 粹粋粹 縱縦纵 繩縄绳 龐庞 驚惊 點点 黨党 齡齢龄 ヶケ`
const SIMPLE = new Map(SAME.split(/\s+/).flatMap((g) => {
  const c = [...g]
  return c.slice(0, -1).map((x): [string, string] => [x, c.at(-1)!])
}))
export const simple = (s: string) => [...s].map((c) => SIMPLE.get(c) ?? c).join('')
/** For comparing names: case, width, spaces, accents, marks, 'The', what stands in brackets at the end, and the kind of Chinese characters do not count */
export const fold = (s: string) => simple(s.normalize('NFKC').toLowerCase().replace(/^the\s+(?=\S)/, '').replace(/\s*[（(][^（()）]*[)）]\s*$/, '').normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ''))

/** What Nominatim says about one place */
export interface Found {
  category?: string
  type?: string
  addresstype?: string
  importance?: number
  lat?: string
  lon?: string
  name?: string
  display_name?: string
  boundingbox?: string[]
  address?: Record<string, string | undefined>
  namedetails?: Record<string, string> | null
  extratags?: Record<string, string> | null
}

// —— the same name? ——
const NAME_KEY = /^(?:name|alt_name|official_name|short_name|loc_name|int_name|nat_name|reg_name|old_name)(?::(?!etymology|pronunciation|prefix|suffix|signed|source)[\w-]+)?$/
/** All its names in all languages, folded */
export const namesOf = (r: Found) => [...new Set([r.name ?? '', ...Object.entries(r.namedetails ?? {}).flatMap(([k, v]) => (NAME_KEY.test(k) ? String(v).split(/[;/]/) : []))].map(fold).filter(Boolean))]

const HAN = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u
export const isAdmin = (r: Found) => r.category === 'boundary' || r.category === 'place'
export const isRail = (r: Found) => r.category === 'railway' || /^(?:station|train_station)$/.test(r.type ?? '')
const STATION = /(?:(?:火车|高铁|地铁)?车?站|(?:railway|train)?station)$/
const ADMIN = /(?:市|县|区|府|都|省|镇|乡|村|町|州)$/
/** For regions in an address: 'Kyoto Prefecture', 'State of New York' */
const REGION = /^(?:cityof|stateof|provinceof)|(?:市|县|区|府|都|省|镇|乡|村|町|州|prefecture|province|state)$/g
/** Words at the end of a name that may be left out for this kind of thing */
function tailOf(r: Found): RegExp | null {
  if (isRail(r)) return STATION
  if (isAdmin(r)) return ADMIN
  if (r.type === 'museum') return /(?:museum|gallery)$/
  return /^(?:amenity|tourism|historic|building)$/.test(r.category ?? '') ? /(?:temple|shrine)$/ : null
}
function cut(s: string, tail: RegExp | null): string {
  const t = tail ? s.replace(tail, '') : s
  return t.length > 1 ? t : s
}
/** Stations are often just called 'Kyoto' on the map. '' when the name is not one of a station */
export function withoutStation(s: string): string {
  if (/(?:服务|加油|充电|补给|驿)站$/.test(s)) return ''
  const t = s.replace(/(?:(?:火车|高铁|地铁)?[车車]?站|駅|\s*(?:Railway |Train )?Station)$/iu, '').trim()
  return t.length > 1 && t !== s.trim() ? t : ''
}

/** A few more characters make it another place: 清水寺前 is a bus stop, 建仁寺町 a street */
const ELSE = /[前口道路街东西南北上下新旧里町村站店桥\d]/
function near(a: string, b: string): boolean {
  const [s, l] = a.length <= b.length ? [a, b] : [b, a]
  if (!l.includes(s)) return false
  const more = l.replace(s, '')
  return HAN.test(l) ? s.length >= 3 && s.length >= l.length * 0.75 && !ELSE.test(more) : s.length >= 6 && s.length >= l.length * 0.7 && !/\d/.test(more)
}
/** 2: one of its names is this; 1: almost; 0: no */
export function matches(wants: string[], r: Found): 0 | 1 | 2 {
  const W = wants.map(fold).filter(Boolean)
  const H = namesOf(r)
  const tail = tailOf(r)
  if (W.some((w) => H.some((h) => h === w || cut(h, tail) === cut(w, tail)))) return 2
  return W.some((w) => H.some((h) => near(w, h))) ? 1 : 0
}

// —— in this city? ——
/** 'Paris' in 'Paris, France' */
export const headOf = (city: string) => city.split(/[,，、]/)[0]!.trim() || city
const region = (s: string) => cut(fold(s), REGION)
/**
 * Is one of these names in the address (display_name: from small to large, itself first)? The address may be in another language than the name,
 * so give all names of the city when they are known. Part by part: 东京都 does not have 京都 in it, but 巴厘岛乌布 counts as 乌布
 */
export function inCity(line: string, names: string[]): boolean {
  const want = new Set(names.map(region).filter(Boolean))
  return line.split(/[,/;]/).slice(1).map(region).some((p) => p.length > 1 && (want.has(p) || (HAN.test(p) && [...want].some((w) => w.endsWith(p)))))
}
/** Only 京都 or 杭州, without 市. (都 is part of the name there, so two characters never have it) */
export const bareCity = (s: string) => /^\p{Script=Han}{2,}$/u.test(s) && !(s.length > 2 && ADMIN.test(simple(s)))

// —— how to write it ——
/** 'zh-CN' for all that is read in simplified characters. Without a locale: from the letters of the name */
export function localeOf(locale: unknown, name = ''): string {
  const s = typeof locale === 'string' ? locale.trim().replaceAll('_', '-') : ''
  if (!/^[a-z]{2,3}(?:-[a-z\d]{1,8}){0,3}$/i.test(s)) return /[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(name) ? 'ja' : /\p{Script=Han}/u.test(name) ? 'zh-CN' : 'en'
  return /^zh(?!-(?:hant|tw|hk|mo))/i.test(s) ? 'zh-CN' : s
}
const AREA_MAX = 60
/** 'Kyoto, Higashiyama Ward', '京都市东山区': the city (or town, county, state) and the part of it */
export function areaOf(address: Found['address'], line = '', locale = 'en'): string {
  const a = address ?? {}
  const show = locale === 'zh-CN' ? simple : (s: string) => s
  const read = (k: string) => show((a[k] ?? '').split(/[/;]/)[0]!.trim())
  const first = (...keys: string[]) => keys.map(read).find(Boolean) ?? ''
  const up = first('city', 'town', 'municipality', 'county', 'village', 'state_district', 'province', 'state') || first('country')
  const han = HAN.test(up)
  const write = (city: string, part: string) => {
    const s = han ? city + part : `${city}, ${part}`
    return part && s.length <= AREA_MAX ? s : city.slice(0, AREA_MAX)
  }
  // In China, `city` is often a district, and the city it belongs to is only in the line
  if (han ? /[区县區縣]$/.test(up) : a.country_code === 'cn' && / District$/.test(up)) {
    const parts = show(line).split(/\s*,\s*/)
    const over = parts[parts.indexOf(up) + 1] ?? ''
    if (parts.includes(up) && (han ? /市$/.test(over) : over)) return write(over, up)
  }
  const down = (han ? ['city_district', 'borough', 'suburb', 'district', 'town', 'county'] : ['borough', 'suburb', 'city_district', 'district']).map(read)
    .find((v) => v && v !== up && (han ? /^\p{Script=Han}+[区县镇乡市村町]$/u.test(simple(v)) : !HAN.test(v)))
  return write(up, down ?? '')
}

/** Only one stretch which is the same every day: 'Mo-Su 09:00-17:30', '24/7'. In minutes; the end is after 1440 when it is past midnight */
export function hoursOf(raw: unknown): [number, number] | null {
  const s = String(raw ?? '').trim().replace(/;$/, '')
  if (s === '24/7') return [0, 1440]
  const m = /^(?:Mo-Su(?:,\s?PH)?:? +)?(\d{1,2}):(\d\d) ?- ?(\d{1,2}):(\d\d)$/.exec(s)
  if (!m) return null
  const [h1, m1, h2, m2] = m.slice(1).map(Number) as [number, number, number, number]
  const [a, b] = [h1 * 60 + m1, h2 * 60 + m2]
  if (h1 > 23 || m1 > 59 || m2 > 59 || b > 30 * 60 || a === b) return null
  return [a, b < a ? b + 1440 : b]
}
