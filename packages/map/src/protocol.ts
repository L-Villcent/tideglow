// What the page and the server say to each other: one POST with JSON, one answer with JSON.
// Positions are always [longitude, latitude] in WGS 84, whoever was asked. `line` is an encoded polyline (precision 5, latitude first).

export type Pos = readonly [lon: number, lat: number]
/** Who looks things up: OpenStreetMap services, or AMap (高德) for mainland China */
export type By = 'osm' | 'amap'
export type Go = 'foot' | 'bike' | 'car' | 'transit'

export interface PlaceAsk {
  name: string
  /** The name as it is written there */
  local?: string
  city?: string
}
export type Ask =
  | { ask: 'who'; places: PlaceAsk[] }
  | ({ ask: 'place'; by?: By; locale?: string } & PlaceAsk)
  | { ask: 'route'; by?: By; go: Go; points: Pos[] }
  | { ask: 'table'; by?: By; go: Go; points: Pos[] }

export interface PlaceFound {
  pos: Pos
  /** 'Kyoto, Higashiyama Ward' */
  area?: string
  /** Hours the same every day, in minutes after midnight; the end may be after 1440. [0, 1440]: always open */
  open?: [number, number]
  /** Hours as text, when they are not that simple */
  hours?: string
  // AMap only
  address?: string
  rating?: number
  /** Per person, CNY */
  cost?: number
  photos?: { url: string; title?: string }[]
}
/** [name of the road, metres, metres up] */
export type StepSent = [string, number, number]
/** [state, metres] in order along the road */
export type JamSent = ['ok' | 'slow' | 'jam' | '', number]
export type HopSent =
  | { k: 'walk'; m: number; s: number; line: string }
  | { k: 'ride'; name: string; way: 'metro' | 'bus' | 'rail'; from: string; to: string; via?: string[]; m: number; s: number; line: string; exit?: string }
export interface LegSent {
  m: number
  s: number
  line: string
  steps: StepSent[]
  // AMap only
  jam?: JamSent[]
  /** CNY */
  toll?: number
  lights?: number
  /** CNY */
  taxi?: number
  /** Public transport, CNY */
  fare?: number
  parts?: HopSent[]
}
export interface Answers {
  who: { by: By }
  /** null: there is none, or it is not certain which one is meant */
  place: { place: PlaceFound | null }
  /** One for each pair of neighbours; null: no way between them */
  route: { legs: (LegSent | null)[] }
  /** From the first point to each of the others */
  table: { to: ({ m: number; s: number } | null)[] }
}
/** retry: not now, ask again after `wait` ms. gone: AMap cannot be used at the moment, ask OpenStreetMap */
export type No = { ok: false; retry: true; wait?: number } | { ok: false; gone: true }
export type Reply<K extends keyof Answers> = ({ ok: true } & Answers[K]) | No
