// Finds photos by name in Wikipedia and Wikimedia Commons, for findPicture. Needs no page: runs in browsers and on servers.
// Better none than a wrong one: the first hit of a search often shows something else, so a name has to match.
// Only photos under a free licence.
//   1. page, if it is an article or a file there; 2. the article with exactly this name; 3. a file in Commons whose name is mostly this
import type { Picture, PictureAsk } from './pictures'

export interface WikimediaOptions {
  /** Who is asking: the name of your app and an address, such as 'MyChat/1.0 (https://my.chat)'. Wikimedia wants to know this from servers */
  agent?: string
  /** Wikipedias to look in first, such as ['de']. Default: from the letters of the name, then English */
  languages?: readonly string[]
  /** src is the photo itself instead of its address. For a server that fetches photos for browsers which cannot reach Wikimedia */
  inline?: boolean
  /** Width in pixels */
  width?: number
  fetch?: typeof fetch
}
interface Hit {
  title: string
  host: string
  file: string
  src: string | null
}
interface Info {
  src: string
  page: string
  author?: string
  license?: string
}
interface Page {
  title: string
  index?: number
  missing?: boolean
  pageimage?: string
  thumbnail?: { source: string }
  pageprops?: Record<string, unknown>
  varianttitles?: Record<string, string>
  imageinfo?: { url: string; thumburl?: string; descriptionurl: string; mime: string; width: number; height: number; extmetadata?: Record<string, { value?: string }> }[]
}
interface Step {
  from: string
  to: string
  tofragment?: string
}
interface Answer {
  pages?: Page[]
  normalized?: Step[]
  converted?: Step[]
  redirects?: Step[]
}

const SELF = 'Tideglow (https://github.com/L-Villcent/tideglow)'
const COMMONS = 'commons.wikimedia.org'
/** Their limit for clients that say who they are is 200 a minute, and three at a time */
const PER_MINUTE = 150
const AT_ONCE = 3
/** Photos of one answer are asked for together */
const BATCH_MS = 40
const BATCH = 40
const WAIT_MAX = 25_000
const LIMIT_MS = 12_000
const NAME_MAX = 120
const KEPT = 300
/** For inline: larger ones are left out */
const BYTES_MAX = 4 << 20
/** Smaller or longer ones are icons and banners */
const SIDE_MIN = 240
const LONG_MAX = 3.2

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))
const PARAMS = { action: 'query', format: 'json', formatversion: '2', origin: '*' }

/** For comparing names: case, width, spaces, accents and marks do not count, nor does what stands in brackets at the end */
const bare = (s: string) => s.normalize('NFKC').toLowerCase().replace(/\s*\([^()]*\)\s*$/, '')
const plain = (s: string) => bare(s).normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, '')
const noEnd = (file: string) => file.replace(/^File:/i, '').replace(/\.\w+$/, '')
const SMALL = new Set(['the', 'and', 'for', 'with', 'from', 'photo', 'image', 'picture'])
/** Is every word of the name in the name of the file? */
function nameHas(file: string, name: string): boolean {
  const f = plain(noEnd(file))
  const words = bare(name).split(/[\s\-_/·,，、]+/).map(plain).filter((w) => w.length > 1 && !SMALL.has(w))
  return words.length > 0 && words.every((w) => f.includes(w.length > 4 ? w.replace(/s$/, '') : w))
}
/** … and is it about little else? An ambassador who holds a book is not a photo of the book */
function mostlyAbout(file: string, name: string): boolean {
  const letters = (s: string) => plain(s).replace(/\d+/g, '').length
  return nameHas(file, name) && letters(name) >= letters(noEnd(file)) * 0.35
}
/** A redirect often leads to something else: from a work to its author, from a kind to the whole family */
function sameThing(name: string, titles: string[], file: string, fragment?: string): boolean {
  const n = plain(name)
  const all = titles.map(plain)
  return all.includes(n) || nameHas(file, name) || (!fragment && all.some((t) => t.includes(n)))
}
const LETTERS: [RegExp, string][] = [
  [/[\p{Script=Hiragana}\p{Script=Katakana}]/u, 'ja'],
  [/\p{Script=Hangul}/u, 'ko'],
  [/\p{Script=Han}/u, 'zh'],
  [/\p{Script=Cyrillic}/u, 'ru'],
  [/\p{Script=Arabic}/u, 'ar'],
  [/\p{Script=Greek}/u, 'el'],
  [/\p{Script=Hebrew}/u, 'he'],
  [/\p{Script=Thai}/u, 'th'],
  [/\p{Script=Devanagari}/u, 'hi'],
]
/** What is special in their addresses goes, so a name stays a name */
const clean = (s: unknown) => (typeof s === 'string' ? s.normalize('NFKC').replace(/[\p{C}|#<>[\]{}]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX) : '')
const text = (html = '') => html.replace(/<[^<>]*>/g, '').replace(/&amp;/g, '&').replace(/&(?:nbsp|#160);/g, ' ').replace(/&quot;|&#34;/g, '"').replace(/&#0?39;/g, "'").replace(/\s+/g, ' ').trim()
const fits = (w: number, h: number) => Math.min(w, h) >= SIDE_MIN && Math.max(w / h, h / w) <= LONG_MAX

/** A findPicture that looks in Wikipedia and Wikimedia Commons. It sends them the names of the photos, and nothing else */
export function wikimediaPictures(options: WikimediaOptions = {}): (ask: Partial<PictureAsk>) => Promise<Picture | null> {
  const { agent, languages = [], inline = false, width = 960 } = options
  const get = options.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a))
  const who = agent ? `${agent} ${SELF}` : SELF
  // Browsers do not let a page set User-Agent; servers send both
  const headers: Record<string, string> = { 'Api-User-Agent': who, ...(typeof document === 'undefined' ? { 'User-Agent': who } : {}) }

  // —— one at a time, not too many a minute ——
  const sent: number[] = []
  const queue: (() => void)[] = []
  let running = 0
  let closed = 0
  async function turn<T>(f: () => Promise<T>): Promise<T> {
    const end = Date.now() + WAIT_MAX
    if (running >= AT_ONCE) await new Promise<void>((r) => queue.push(r))
    else running++
    try {
      for (;;) {
        const now = Date.now()
        while (sent.length && sent[0]! <= now - 60_000) sent.shift()
        const wait = Math.max(closed - now, sent.length >= PER_MINUTE ? sent[0]! + 60_000 - now : 0)
        if (wait <= 0) break
        if (now + wait > end) throw new Error('Wikimedia is busy')
        await sleep(wait)
      }
      sent.push(Date.now())
      return await f()
    } finally {
      const next = queue.shift()
      if (next) next()
      else running--
    }
  }
  async function api(host: string, params: Record<string, string>): Promise<Answer> {
    return turn(async () => {
      const r = await get(`https://${host}/w/api.php?${new URLSearchParams({ ...PARAMS, ...params })}`, { headers, credentials: 'omit', signal: AbortSignal.timeout(LIMIT_MS) })
      if (r.status === 429 || r.status === 503) closed = Date.now() + Math.min(Math.max(Number(r.headers.get('retry-after')) || 5, 5), 3600) * 1000
      if (!r.ok) throw new Error(`Wikimedia answered ${r.status}`)
      const d = (await r.json()) as { error?: { code: string }; query?: Answer }
      // A search that is too busy says so with status 200
      if (d.error) throw new Error(`Wikimedia: ${d.error.code}`)
      return d.query ?? {}
    })
  }
  /** The search is often too busy for a moment, more so for several at once: one after the other, and again a little later */
  let last: Promise<unknown> = Promise.resolve()
  async function patient(f: () => Promise<Answer>): Promise<Answer> {
    const end = Date.now() + WAIT_MAX
    const next = () => {
      const p = last.then(() => {
        if (Date.now() > end) throw new Error('Wikimedia is busy')
        return f()
      })
      last = p.catch(() => {})
      return p
    }
    for (const ms of [1000, 2000, 4000]) {
      try {
        return await next()
      } catch (e) {
        if (!/too-busy/.test(String(e))) throw e
        await sleep(ms)
      }
    }
    return next()
  }
  const pools = new Map<string, { titles: Set<string>; done: Promise<Answer> }>()
  function together(host: string, params: Record<string, string>, title: string): Promise<Answer> {
    const key = host + params.prop
    let p = pools.get(key)
    if (!p || p.titles.size >= BATCH) {
      const titles = new Set<string>()
      const done = sleep(BATCH_MS).then(() => {
        if (pools.get(key)?.titles === titles) pools.delete(key)
        return api(host, { ...params, titles: [...titles].join('|') })
      })
      pools.set(key, (p = { titles, done }))
    }
    p.titles.add(title)
    return p.done
  }
  /** Where a name ends up, and over which redirect */
  function follow(q: Answer, title: string): { page?: Page; hop?: Step } {
    const step = (list: Step[] | undefined, x: string) => list?.find((s) => s.from === x)
    let at = step(q.normalized, title)?.to ?? title
    at = step(q.converted, at)?.to ?? at
    let hop: Step | undefined
    for (let i = 0; i < 3; i++) {
      const r = step(q.redirects, at)
      if (!r) break
      hop = r
      at = r.to
    }
    return { page: q.pages?.find((p) => p.title === at), hop }
  }

  // —— where to look ——
  async function article(lang: string, name: string, sure = false): Promise<Hit | null> {
    const host = `${lang}.wikipedia.org`
    const q = await together(host, { prop: 'pageimages|pageprops|info', inprop: 'varianttitles', ppprop: 'disambiguation', piprop: 'name|thumbnail', pithumbsize: String(width), pilicense: 'free', pilimit: '50', redirects: '1', converttitles: '1' }, name)
    const { page, hop } = follow(q, name)
    if (!page?.pageimage || page.missing || (page.pageprops && 'disambiguation' in page.pageprops)) return null
    if (hop && !sure && !sameThing(name, [page.title, ...Object.values(page.varianttitles ?? {})], page.pageimage, hop.tofragment)) return null
    return { title: page.title, host, file: page.pageimage, src: page.thumbnail?.source ?? null }
  }
  const FILE = () => ({ prop: 'imageinfo', iiprop: 'url|size|mime|extmetadata', iiurlwidth: String(width), iiextmetadatafilter: 'Artist|Attribution|AttributionRequired|LicenseShortName|NonFree', iiextmetadatalanguage: languages[0] ?? 'en' })
  function info(p?: Page): Info | null {
    const i = p?.imageinfo?.[0]
    if (!i || !/^image\/(?:png|jpeg|webp|gif|svg\+xml|tiff)$/.test(i.mime) || (i.mime !== 'image/svg+xml' && !fits(i.width, i.height))) return null
    // Covers and posters are there as fair use, which does not hold for other pages
    if (i.extmetadata?.NonFree) return null
    const author = (text(i.extmetadata?.Artist?.value) || text(i.extmetadata?.Attribution?.value)).slice(0, 80)
    // The licence asks for a name, and nobody wrote one down
    if (!author && i.extmetadata?.AttributionRequired?.value === 'true') return null
    const license = text(i.extmetadata?.LicenseShortName?.value).slice(0, 40)
    return { src: i.thumburl ?? i.url, page: i.descriptionurl, ...(author && { author }), ...(license && { license }) }
  }
  async function fileOf(host: string, file: string): Promise<Info | null> {
    const title = `File:${file.replace(/^File:/i, '').replaceAll('_', ' ')}`
    return info(follow(await together(host, FILE(), title), title).page)
  }
  async function search(name: string): Promise<Info | null> {
    const q = await patient(() => api(COMMONS, { ...FILE(), generator: 'search', gsrnamespace: '6', gsrlimit: '10', gsrsearch: `${name.replace(/[:"~*?\\]/g, ' ')} filetype:bitmap` }))
    for (const p of (q.pages ?? []).sort((a, b) => (a.index ?? 0) - (b.index ?? 0))) {
      const i = mostlyAbout(p.title, name) ? info(p) : null
      if (i) return i
    }
    return null
  }
  async function fromArticle(hit: Hit | null): Promise<Info | null> {
    // The author and the licence belong to the photo, so it waits for them
    const i = hit && (await fileOf(hit.host, hit.file))
    return i && { ...i, src: hit!.src ?? i.src }
  }
  async function fromPage(page: string): Promise<Info | null> {
    if (!/^https:\/\//i.test(page) || !URL.canParse(page)) return null
    const u = new URL(page)
    const name = /^\/(?:wiki|zh[a-z-]*)\/(.+)$/.exec(u.pathname)?.[1]
    const lang = /^([a-z-]{2,12})(?:\.m)?\.wikipedia\.org$/.exec(u.hostname)?.[1]
    if (!name) return null
    const title = clean(decodeURIComponent(name).replaceAll('_', ' '))
    if (lang) return fromArticle(await article(lang, title, true))
    return u.hostname === COMMONS && /^File:/i.test(title) ? fileOf(COMMONS, title) : null
  }

  async function look(ask: PictureAsk): Promise<Picture | null> {
    const { query, en, page } = ask
    const own = LETTERS.find(([re]) => re.test(query))?.[1]
    const steps = [
      page && (() => fromPage(page)),
      ...(query ? [...new Set([...(own ? [own] : []), ...languages, ...(own ? [] : ['en'])])].map((l) => async () => fromArticle(await article(l, query))) : []),
      en && (en !== query || own) && (async () => fromArticle(await article('en', en))),
      (en || query) && (() => search(en || query)),
    ].filter((s) => typeof s === 'function')
    let failed: unknown = null
    for (const step of steps) {
      try {
        const i = await step()
        const src = i && (inline ? await data(i.src) : i.src)
        if (src) return { src, credit: { name: new URL(i.page).hostname === COMMONS ? 'Wikimedia Commons' : 'Wikipedia', page: i.page, author: i.author, license: i.license } }
      } catch (e) {
        failed = e
      }
    }
    // Not the same as "there is none": it may be asked for again
    if (failed) throw failed
    return null
  }
  async function data(src: string): Promise<string | null> {
    return turn(async () => {
      const r = await get(src, { headers, signal: AbortSignal.timeout(LIMIT_MS) })
      if (!r.ok) throw new Error(`Wikimedia answered ${r.status}`)
      const type = (r.headers.get('content-type') ?? '').split(';')[0]!
      const b = new Uint8Array(await r.arrayBuffer())
      if (!/^image\/(?:png|jpeg|webp|gif)$/.test(type) || b.length > BYTES_MAX) return null
      let s = ''
      for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000))
      return `data:${type};base64,${btoa(s)}`
    })
  }

  const kept = new Map<string, Promise<Picture | null>>()
  return (raw) => {
    const ask = { query: clean(raw?.query), en: clean(raw?.en), page: typeof raw?.page === 'string' ? raw.page.slice(0, 1000) : '' }
    const key = JSON.stringify(ask)
    let p = kept.get(key)
    if (!p) {
      p = look(ask)
      kept.set(key, p)
      p.catch(() => kept.delete(key))
      if (kept.size > KEPT) kept.delete(kept.keys().next().value!)
    }
    return p
  }
}
