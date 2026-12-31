// @tideglow/map: map cards for @tideglow/ui. createUI({ maps: createMaps({ server: '/api/maps' }) })
import type { Cards } from '@tideglow/ui'
import type { Credit } from './card'
import { MapLayer, PLACES } from './layer'
import { TILES, type Tiles } from './style'
import { type AskServer, post, Wire } from './wire'
import { Say, type Words } from './words'

export type { Credit } from './card'
export type { Answers, Ask, By, Go, HopSent, JamSent, LegSent, No, PlaceAsk, PlaceFound, Pos, Reply, StepSent } from './protocol'
export type { Tiles } from './style'
export type { AskServer } from './wire'
export type { Words } from './words'

export interface MapsOptions {
  /** Where the server half of this package answers (`@tideglow/map/server`), or a function that asks it */
  server: string | URL | AskServer
  /** Your own words for the cards */
  words?: Partial<Words>
  /** Another base map. Has to have the layers of OpenMapTiles */
  tiles?: Partial<Tiles>
  /** Whom to name on the map. Default: OpenStreetMap, OpenMapTiles and OpenFreeMap, who ask for it. Set it when `tiles` is set */
  credit?: Credit[]
  /** Where `worker.js` of this package is. Default: next to this file */
  worker?: string | URL
  /** Something went wrong with the server; the reader only sees a button to try again */
  onError?(why: string): void
}
const CREDIT: Credit[] = [
  { name: '© OpenStreetMap', url: 'https://www.openstreetmap.org/copyright' },
  { name: '© OpenMapTiles', url: 'https://openmaptiles.org/' },
  { name: 'OpenFreeMap', url: 'https://openfreemap.org/' },
]

export function createMaps(options: MapsOptions): Cards {
  let locale = 'en'
  const ask = typeof options.server === 'function' ? options.server : post(options.server)
  const wire = new Wire(ask, () => locale, (why) => options.onError?.(why))
  const setup = { tiles: { ...TILES, ...options.tiles }, ...(options.worker ? { worker: options.worker } : {}) }
  return {
    places: PLACES,
    open(port, held) {
      locale = port.locale
      const say = new Say(port.locale, options.words)
      // The servers for ways ask for this link, too
      const credit = options.credit ?? [...CREDIT, { name: say.t('fix'), url: 'https://www.openstreetmap.org/fixthemap' }]
      return new MapLayer({ say, wire, setup, credit }, port, held)
    },
  }
}
