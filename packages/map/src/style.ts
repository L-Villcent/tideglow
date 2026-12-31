// What the base map looks like: green, water, yellow main roads, houses and names, all a shade lighter than usual, so that the route stands out.
// The tiles have the layers of OpenMapTiles, like those of OpenFreeMap.
import type { LayerSpecification, StyleSpecification } from 'maplibre-gl'

/** Where the base map comes from. Any address with the layers of OpenMapTiles will do */
export interface Tiles {
  /** A TileJSON file */
  vector: string
  /** Heights for the shading of hills, in the terrarium form, with {z} {x} {y}. false: no shading */
  height: string | false
}
export const TILES: Tiles = { vector: 'https://tiles.openfreemap.org/planet', height: 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png' }

export interface Ink {
  land: string
  soft: string
  halo: string
  route: string
  rest: string
}
const INK = {
  light: { land: '#f6f3ec', town: '#f2eee6', wood: '#dbe9cd', park: '#cbe4b9', water: '#a6d3e6', house: '#e9e3d7', houseL: '#ddd5c6', minor: '#ffffff', minorC: '#e2dccf', main: '#fff3cf', mainC: '#ecd79c', big: '#fde0ac', bigC: '#edc27c', rail: '#c4beb1', word: '#3f3d39', soft: '#77736a', wet: '#2f7894', green: '#4c7f43', sign: '#8a857a', halo: '#fbf9f4', case: '#ffffff', route: '#d4502b', rest: '#f0b9a6', dark: '#3d5a3a', lit: '#fffdf2', hs: 0.23 },
  dark: { land: '#262829', town: '#292b2c', wood: '#27352c', park: '#2c4032', water: '#17384c', house: '#303233', houseL: '#3a3c3d', minor: '#3d4042', minorC: '#262829', main: '#565039', mainC: '#26251f', big: '#6e5735', bigC: '#29251d', rail: '#4b4a46', word: '#dedbd3', soft: '#a19e95', wet: '#79b3cf', green: '#86b57d', sign: '#8e8b82', halo: '#1f2122', case: '#1a1b1b', route: '#f58a63', rest: '#75483a', dark: '#000000', lit: '#8fa99a', hs: 0.27 },
} as const
export const inkOf = (dark: boolean) => INK[dark ? 'dark' : 'light']

type Ex = never
const e = (x: unknown): Ex => x as Ex
const cls = (...c: string[]) => ['match', ['get', 'class'], c, true, false]
const grow = (...s: unknown[]) => ['interpolate', ['exponential', 1.45], ['zoom'], ...s]
const ROUND = { 'line-cap': 'round', 'line-join': 'round' }
/** Names are drawn with the browser's own fonts, no glyphs are loaded */
const FONT = ['sans-serif']
/** The name in this language, or as it is written there */
const nameIn = (locale: string): Ex => {
  const [l = 'en'] = locale.toLowerCase().split('-')
  const L = l === 'zh' ? (/hant|tw|hk|mo/i.test(locale) ? ['name:zh-Hant', 'name:zh'] : ['name:zh-Hans', 'name:zh']) : l === 'en' ? ['name:en', 'name:latin'] : [`name:${l}`]
  return e(['coalesce', ...L.map((k) => ['get', k]), ['get', 'name']])
}
/** Of the many shops and sights only those that matter */
const known = (...c: string[]) => ['all', cls(...c), ['<=', ['coalesce', ['get', 'rank'], 99], 30]]

export function baseLayers(dark: boolean, locale: string, hills: boolean): LayerSpecification[] {
  const NAME = nameIn(locale)
  const c = inkOf(dark)
  const L: LayerSpecification[] = [{ id: 'bg', type: 'background', paint: { 'background-color': c.land } }]
  const v = (id: string, type: string, src: string, paint: object, more: object = {}): void => void L.push(e({ id, type, source: 'v', 'source-layer': src, paint, ...more }))
  v('town', 'fill', 'landuse', { 'fill-color': c.town }, { filter: cls('residential', 'commercial', 'industrial', 'retail') })
  v('wood', 'fill', 'landcover', { 'fill-color': c.wood, 'fill-antialias': false }, { filter: cls('wood') })
  v('grass', 'fill', 'landcover', { 'fill-color': c.park }, { filter: cls('grass') })
  v('yard', 'fill', 'landuse', { 'fill-color': c.park, 'fill-opacity': 0.7 }, { filter: cls('cemetery', 'pitch', 'garden') })
  if (hills) L.push(e({ id: 'shade', type: 'hillshade', source: 'dem', paint: { 'hillshade-method': 'igor', 'hillshade-illumination-direction': 315, 'hillshade-shadow-color': c.dark, 'hillshade-highlight-color': c.lit, 'hillshade-accent-color': c.dark, 'hillshade-exaggeration': ['interpolate', ['linear'], ['zoom'], 7, c.hs * 0.62, 11, c.hs] } }))
  v('water', 'fill', 'water', { 'fill-color': c.water })
  v('river', 'line', 'waterway', { 'line-color': c.water, 'line-width': grow(9, 0.7, 14, 2.2, 17, 7) }, { layout: ROUND })
  v('house', 'fill', 'building', { 'fill-color': c.house, 'fill-outline-color': c.houseL, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 13.4, 0, 14.2, 1] }, { minzoom: 13 })
  v('rail', 'line', 'transportation', { 'line-color': c.rail, 'line-width': grow(9, 0.6, 14, 1.8, 17, 4) }, { filter: cls('rail') })
  v('path', 'line', 'transportation', { 'line-color': c.minorC, 'line-width': 1.1, 'line-dasharray': [2.4, 1.6] }, { filter: cls('path', 'track'), minzoom: 14.2 })
  // Four widths of road: first all the edges, then the insides
  const W = { S: [12.6, 0, 13.4, 1.4, 14.5, 3.4, 17, 13], T: [10.5, 0, 12, 1.6, 14, 4.6, 17, 19], M: [8, 0.7, 11, 2, 14, 7, 17, 24], B: [7, 1, 11, 3, 14, 8, 17, 26] }
  const from = { S: 12.8, T: 10.8, M: 7, B: 5 }
  const pick = { S: cls('minor', 'service'), T: cls('tertiary', 'secondary'), M: cls('primary'), B: cls('motorway', 'trunk') }
  const fill = { S: c.minor, T: c.minor, M: c.main, B: c.big }
  const edge = { S: c.minorC, T: c.minorC, M: c.mainC, B: c.bigC }
  const far = ['interpolate', ['linear'], ['zoom'], 7, 0.5, 9, 0.62, 11, 1]
  const all = ['S', 'T', 'M', 'B'] as const
  for (const k of all) v(`${k}c`, 'line', 'transportation', { 'line-color': edge[k], 'line-opacity': far, 'line-width': grow(...W[k].map((x, i) => (i % 2 ? x + (k === 'S' ? 1.1 : 1.5) : x))) }, { filter: pick[k], layout: ROUND, minzoom: from[k] })
  for (const k of all) v(`${k}f`, 'line', 'transportation', { 'line-color': fill[k], 'line-opacity': far, 'line-width': grow(...W[k]) }, { filter: pick[k], layout: ROUND, minzoom: from[k] })
  const w = (color: string, halo = 1.5) => ({ 'text-color': color, 'text-halo-color': c.halo, 'text-halo-width': halo })
  const t = (size: unknown, more: object = {}) => ({ 'text-field': NAME, 'text-font': FONT, 'text-size': size, ...more })
  v('street', 'symbol', 'transportation_name', w(c.sign), { minzoom: 13.2, filter: cls('primary', 'trunk', 'secondary', 'tertiary', 'motorway'), layout: t(11, { 'symbol-placement': 'line', 'symbol-spacing': 420, 'text-padding': 12 }) })
  v('flow', 'symbol', 'waterway', { ...w(c.wet), 'text-halo-color': c.water }, { filter: ['all', ['has', 'name'], ['==', ['get', 'class'], 'river']], layout: t(10.5, { 'symbol-placement': 'line', 'text-letter-spacing': 0.24, 'symbol-spacing': 600, 'text-padding': 30 }) })
  v('wet', 'symbol', 'water_name', w(c.wet, 0), { layout: t(13, { 'text-letter-spacing': 0.15 }) })
  v('sight', 'symbol', 'poi', w(c.green), { minzoom: 13, filter: known('park', 'garden', 'castle', 'attraction', 'zoo', 'place_of_worship'), layout: t(11.5, { 'text-max-width': 7, 'text-padding': 22 }) })
  v('halt', 'symbol', 'poi', w(c.word), { minzoom: 13, filter: known('railway', 'museum'), layout: t(11, { 'text-max-width': 7, 'text-padding': 22 }) })
  v('peak', 'symbol', 'mountain_peak', w(c.green), { minzoom: 12, filter: ['has', 'name'], layout: t(11, { 'text-padding': 26 }) })
  v('area', 'symbol', 'place', w(c.soft), { minzoom: 11.5, filter: cls('suburb', 'quarter', 'village'), layout: t(12, { 'text-letter-spacing': 0.14, 'text-padding': 22 }) })
  v('city', 'symbol', 'place', w(c.word), { filter: cls('town', 'city'), layout: t(['match', ['get', 'class'], 'city', 14.5, 12.5], { 'text-padding': 8, 'symbol-sort-key': ['coalesce', ['get', 'rank'], 20] }) })
  return L
}

export const NONE = 'rgba(0,0,0,0)'
/** How faint the routes are that are not chosen */
export const ALT = 0.5
const EMPTY = { type: 'FeatureCollection', features: [] }
const off = ['step', ['line-progress'], NONE, 2, NONE]
/** The whole style. way: the route; alt: those not chosen; spot: where names of the base map make room for our own */
export function mapStyle(dark: boolean, locale: string, tiles: Tiles): StyleSpecification {
  const line = (id: string, source: string, paint: object): LayerSpecification => e({ id, type: 'line', source, layout: ROUND, paint })
  return e({
    version: 8,
    sources: {
      v: { type: 'vector', url: tiles.vector },
      ...(tiles.height ? { dem: { type: 'raster-dem', tiles: [tiles.height], encoding: 'terrarium', tileSize: 256, minzoom: 5, maxzoom: 12 } } : {}),
      way: { type: 'geojson', lineMetrics: true, data: EMPTY },
      alt: { type: 'geojson', data: EMPTY },
      spot: { type: 'geojson', data: EMPTY },
    },
    layers: [
      ...baseLayers(dark, locale, !!tiles.height),
      line('fall', 'way', { 'line-width': 13, 'line-blur': 9, 'line-translate': [0, 2.5], 'line-gradient': off }),
      line('alt', 'alt', { 'line-color': inkOf(dark).soft, 'line-width': 3.5, 'line-opacity': ALT }),
      line('under', 'way', { 'line-width': 9, 'line-gradient': off }),
      line('way', 'way', { 'line-width': 5, 'line-gradient': off }),
      e({ id: 'keep', type: 'symbol', source: 'spot', layout: { 'text-field': '■', 'text-size': 30, 'text-font': FONT, 'text-allow-overlap': true, 'text-padding': 6 }, paint: { 'text-opacity': 0 } }),
    ],
  })
}
