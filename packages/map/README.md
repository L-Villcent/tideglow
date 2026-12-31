# @tideglow/map

Maps in the answers of a language model: a day out with its route and times, what is good nearby, how to get there, where a place is.
An addition to [@tideglow/ui](https://github.com/L-Villcent/tideglow/tree/main/packages/ui). [中文](https://github.com/L-Villcent/tideglow/blob/main/packages/map/README.zh.md)

The model only writes names. Positions, routes, distances, climbs and arrival times are looked up, so it cannot make them up.

| | |
|---|---|
| `Trip` | one or several days: the route on the map, a bar to drag through the day, the stops with their photos |
| `Nearby` | places around somewhere, with how far each is |
| `Directions` | from one place to another: on foot, by bike, by car |
| `Place` | where something is |

It works with [OpenStreetMap](https://www.openstreetmap.org), without a key. For mainland China, [AMap (高德)](#mainland-china) can be added.

```sh
npm install @tideglow/map @tideglow/ui
```

## Three places

**1. Your server** looks things up. Read [the rules of the public services](#the-public-services) first: they are run on donations.

```ts
import { mapServer, openStreetMap } from '@tideglow/map/server'

export const maps = mapServer({
  osm: openStreetMap({ app: 'MyChat/1.0 (https://my.chat)' }),   // who is asking: your app, not this example
})
```

It takes a `Request` and returns a `Response`:

```ts
export const POST = maps                                         // Next.js, app/api/maps/route.ts
Bun.serve({ routes: { '/api/maps': { POST: maps } } })           // Bun

import { node } from '@tideglow/map/node'                        // Express and node:http
app.post('/api/maps', node(maps))
```

**2. The page** draws the maps.

```ts
import { createMaps } from '@tideglow/map'

createUI({ maps: createMaps({ server: '/api/maps' }), /* … */ })
```

**3. The model** has to know that there are maps.

```ts
getPrompt({ locale: 'en', maps: true })
```

Whoever can reach the address on your server can use it. If your app has users, check who is asking before you call `maps`, and limit how often.

## The public services

Without other settings, these are used. All of them can be replaced.

| For | Who | What they ask for |
|---|---|---|
| Names → positions | [Nominatim](https://nominatim.openstreetmap.org) | [Its usage policy](https://operations.osmfoundation.org/policies/nominatim/): **at most 1 request a second for your whole app**, the name of your app, results are cached, no heavy use |
| Routes | [routing.openstreetmap.de](https://routing.openstreetmap.de/about.html), run by FOSSGIS | At most 1 request a second, the name of your app, no heavy use |
| The map itself | [OpenFreeMap](https://openfreemap.org) | Attribution. [Terms](https://openfreemap.org/tos/), no guarantee that it is always there |
| Heights | [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) | [Attribution of the sources](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) |

- **Using the public Nominatim is your decision, and you are responsible for it.** Its policy wants a deliberate, informed one, so read it. It is fine for a small app where people ask now and then. It is not for platforms that hand it on to others.
- Requests wait in a queue, one a second for each service, and nothing is asked twice while the cache has it. That only holds **within one process**. With several, or on serverless functions, use servers of your own.
- A new place takes about a second, so a card with eight new ones fills up in about ten. After that it is there at once.
- Whose map it is stands on it, with a link for reporting mistakes. The licences ask for that, so please leave it. The sources of the heights need a line somewhere in your app, such as on the page about it.
- Your server sends the names of the places and their positions, nothing else of the conversation. The browser loads the map itself, so OpenFreeMap and AWS see which part is looked at.

For more people, or more certainty:

```ts
openStreetMap({
  app: 'MyChat/1.0 (https://my.chat)',
  nominatim: process.env.NOMINATIM,       // your own server or a paid one. The policy wants this to be possible without a new release
  routing: process.env.ROUTING,           // OSRM, with /routed-foot, /routed-bike and /routed-car. Or { foot, bike, car }
  gapMs: 0,                               // your own server needs no pause between requests
})
mapServer({ osm, cache: { get: (key) => …, set: (key, value, ms) => … } })   // Redis, a table. Default: in memory
createMaps({
  server: '/api/maps',
  tiles: { vector: 'https://…/tiles.json', height: false },                    // any tiles with the layers of OpenMapTiles
  credit: [{ name: '© OpenStreetMap', url: 'https://www.openstreetmap.org/copyright' }],
})
```

## Mainland China

OpenStreetMap knows few restaurants and no public transport there. AMap (高德) does, and adds ratings, prices, opening hours and traffic. It needs a key of your own, of the type *Web 服务*, from [console.amap.com](https://console.amap.com):

```ts
import { amap, mapServer, openStreetMap } from '@tideglow/map/server'

mapServer({
  osm: openStreetMap({ app: 'MyChat/1.0 (https://my.chat)' }),
  amap: amap({ key: process.env.AMAP_KEY }),
})
getPrompt({ locale: 'zh', maps: 'amap' })   // the model now knows about metro and bus
```

Trips in mainland China then go to AMap, all others to OpenStreetMap. When the quota of the key is used up, OpenStreetMap takes over.
Such cards wait for a press on **Update** when they come from the history: AMap does not allow keeping its answers, so nothing of them is stored.

**Read [AMap's terms](https://lbs.amap.com/pages/terms/) before you turn it on.** As we read them (version of December 2025):

- The free quota of a personal key is for personal study and research. Other uses need a licence from AMap.
- The service is meant for developers and servers in mainland China. From elsewhere, you have to tell AMap in writing first, and need its permission.
- Results must not be stored, and must not be offered to others through an interface of your own. Only let your own page ask your server.
- There are high contractual penalties. If in doubt, ask AMap.

Websites that show maps to the public in mainland China usually need a reviewed map with a review number (审图号), see the [regulation](https://www.gov.cn/zhengce/content/2015-12/14/content_10403.htm). The map of OpenFreeMap has none. This package does not solve that for you.

## Options

`createMaps`

| | |
|---|---|
| `server` | the address of your server half, or a function that gets the question and returns the answer |
| `tiles`, `credit` | another base map, and whom to name on it |
| `words` | your own words. English and Chinese are built in |
| `worker` | where `worker.js` of this package is, see below |
| `onError` | something went wrong. People only see a button to try again |

`mapServer` takes `osm`, `amap`, `cache` and `onError`; `amap` also takes `gapMs`, `allow()` and `onUse(kind)` for limits of your own. The types explain the rest.

Colours and fonts come from `vars` of `createUI`, photos of the stops from its `findPicture`.

## Files

| | Size | Gzipped | |
|---|---|---|---|
| `@tideglow/map` | 167 KB | 59 KB | with your app |
| [MapLibre](https://maplibre.org) and its worker | 1.5 MB | 424 KB | with the first map |
| `@tideglow/map/server` | 34 KB | 17 KB | on your server, Node 20 or newer |

The development servers of Vite 6 and 7 need the address of the worker, and it does no harm elsewhere:

```ts
import worker from '@tideglow/map/worker.js?url'
createMaps({ server: '/api/maps', worker })
```

With a strict Content-Security-Policy, add `connect-src https://tiles.openfreemap.org https://s3.amazonaws.com` and `img-src blob: data:`, and with AMap `img-src https://*.autonavi.com https://*.amap.com`.

## Good to know

- A place that is not found, or not for certain, says so. It never gets a mark somewhere else.
- *Open on your phone* shows a code with a link to Google Maps, or to AMap in mainland China. The code is drawn in the page, nothing is sent.
- There is no public transport outside mainland China: the free services do not have it.
- Checked in Chrome and Edge, and at phone size in Chrome's device emulation. Firefox, Safari and real phones are not checked yet. AMap is checked with recorded answers.

MIT. See THIRD_PARTY_NOTICES.txt in `dist` for the parts that come from elsewhere.
