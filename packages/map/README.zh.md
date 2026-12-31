# @tideglow/map

回答里的地图：带路线和时刻的行程、附近的好去处、怎么去、在哪里。
配合 [@tideglow/ui](https://github.com/L-Villcent/tideglow/tree/main/packages/ui) 使用。[English](https://github.com/L-Villcent/tideglow/blob/main/packages/map/README.md)

模型只写地点的名称。位置、路线、距离、爬升和到达时刻都由服务查出，不由模型编写。

| | |
|---|---|
| `Trip` | 一天或几天的行程：地图上的路线、可拖动的时间条、带照片的各站 |
| `Nearby` | 某处附近的地点，以及各有多远 |
| `Directions` | 从一处到另一处：步行、骑行、开车 |
| `Place` | 一个地点的位置 |

默认使用 [OpenStreetMap](https://www.openstreetmap.org)，不需要密钥。中国大陆可以[另接高德](#中国大陆接入高德)。

```sh
npm install @tideglow/map @tideglow/ui
```

## 接入三处

**1. 服务器**负责查找。公共服务靠捐助运行，使用前先读[使用规则](#公共服务的使用规则)。

```ts
import { mapServer, openStreetMap } from '@tideglow/map/server'

export const maps = mapServer({
  osm: openStreetMap({ app: 'MyChat/1.0 (https://my.chat)' }),   // 写自己的应用名称和网址，不要照抄
})
```

`maps` 接收 `Request`，返回 `Response`：

```ts
export const POST = maps                                         // Next.js，app/api/maps/route.ts
Bun.serve({ routes: { '/api/maps': { POST: maps } } })           // Bun

import { node } from '@tideglow/map/node'                        // Express 和 node:http
app.post('/api/maps', node(maps))
```

**2. 页面**负责绘制。

```ts
import { createMaps } from '@tideglow/map'

createUI({ maps: createMaps({ server: '/api/maps' }), /* … */ })
```

**3. 告知模型**可以使用地图。

```ts
getPrompt({ locale: 'zh', maps: true })
```

能访问服务器上这个地址的人都能使用它。应用有用户时，调用 `maps` 前先检查身份，并限制次数。

## 公共服务的使用规则

不另外设置时使用下面几项服务，每一项都可以更换。

| 用途 | 服务 | 要求 |
|---|---|---|
| 名称 → 位置 | [Nominatim](https://nominatim.openstreetmap.org) | [使用政策](https://operations.osmfoundation.org/policies/nominatim/)：**整个应用每秒最多 1 次请求**，写明应用名称，缓存结果，不大量使用 |
| 路线 | [routing.openstreetmap.de](https://routing.openstreetmap.de/about.html)，由 FOSSGIS 运营 | 每秒最多 1 次请求，写明应用名称，不大量使用 |
| 底图 | [OpenFreeMap](https://openfreemap.org) | 标注来源。[条款](https://openfreemap.org/tos/)，不保证始终可用 |
| 高度 | [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) | [标注数据来源](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) |

- **是否使用公共的 Nominatim 由接入者决定，责任也由接入者承担。** 使用政策要求这是了解规则之后的决定，请先读完。偶尔查询的小型应用可以使用，不适合再转给他人使用的平台。
- 请求按每项服务每秒一次排队，缓存里有的不再查询。这只在**同一个进程内**有效。多个进程或无服务器函数（Serverless）需要改用自己的服务器。
- 每个新地点约需一秒，有八个新地点的卡片约十秒填满，之后立即显示。
- 地图上标有数据来源和「修正地图」的链接。这是许可的要求，请保留。高度数据的来源需要写在应用里的某处，例如「关于」页面。
- 服务器只发出地点的名称和位置，不发送对话的其他内容。底图由浏览器直接加载，因此 OpenFreeMap 和 AWS 能看到正在查看的区域。

用户较多，或需要更稳定时：

```ts
openStreetMap({
  app: 'MyChat/1.0 (https://my.chat)',
  nominatim: process.env.NOMINATIM,       // 自建或付费的服务器。使用政策要求不发布新版本也能更换
  routing: process.env.ROUTING,           // OSRM，带 /routed-foot、/routed-bike、/routed-car。也可以写 { foot, bike, car }
  gapMs: 0,                               // 自己的服务器不需要间隔
})
mapServer({ osm, cache: { get: (key) => …, set: (key, value, ms) => … } })   // Redis 或数据库。默认在内存里
createMaps({
  server: '/api/maps',
  tiles: { vector: 'https://…/tiles.json', height: false },                    // 图层结构与 OpenMapTiles 相同的瓦片
  credit: [{ name: '© OpenStreetMap', url: 'https://www.openstreetmap.org/copyright' }],
})
```

## 中国大陆：接入高德

OpenStreetMap 在中国大陆的餐馆很少，也没有公共交通。高德两样都有，另有评分、人均、营业时间和路况。需要在[高德开放平台](https://console.amap.com)申请自己的 Key，类型选「Web 服务」：

```ts
import { amap, mapServer, openStreetMap } from '@tideglow/map/server'

mapServer({
  osm: openStreetMap({ app: 'MyChat/1.0 (https://my.chat)' }),
  amap: amap({ key: process.env.AMAP_KEY }),   // 只放在服务器上
})
getPrompt({ locale: 'zh', maps: 'amap' })      // 模型由此得知有地铁和公交
```

此后中国大陆的地点由高德查找，其他地方仍用 OpenStreetMap。Key 的额度用完时，自动改用 OpenStreetMap。
重新打开历史对话时，这类卡片需要点「更新」才会查找：高德不允许保存结果，因此没有保存。

**启用前先读[高德的服务协议](https://lbs.amap.com/pages/terms/)。** 以下是对 2025 年 12 月版本的理解，以原文为准：

- 个人 Key 的免费额度只用于个人研究和学习，其他用途需要向高德购买许可。
- 服务面向中国大陆的开发者和位于中国大陆的服务器。在其他地区使用，需要事先书面告知高德并取得许可。
- 结果不得存储，也不得通过自己的接口提供给他人。服务器上的地址只供自己的页面使用。
- 协议约定的违约金很高。不确定时先询问高德。

在中国大陆向公众展示地图的网站，通常需要使用经过审核、带审图号的地图，见[《地图管理条例》](https://www.gov.cn/zhengce/content/2015-12/14/content_10403.htm)。OpenFreeMap 的底图没有审图号，这个问题需要接入者自行解决。

## 选项

`createMaps`

| | |
|---|---|
| `server` | 服务器上的地址，或接收问题、返回答案的函数 |
| `tiles`、`credit` | 更换底图，以及相应的来源标注 |
| `words` | 更换界面文字。自带中文和英文 |
| `worker` | 此包的 `worker.js` 的位置，见下 |
| `onError` | 查找出错时调用。界面上只显示重试按钮 |

`mapServer` 接收 `osm`、`amap`、`cache`、`onError`。`amap` 另有 `gapMs`、`allow()` 和 `onUse(kind)`，用于自行限制用量。其余见类型说明。

颜色和字体沿用 `createUI` 的 `vars`，各站的照片来自 `findPicture`。

## 文件

| | 大小 | 压缩后 | |
|---|---|---|---|
| `@tideglow/map` | 167 KB | 59 KB | 随应用加载 |
| [MapLibre](https://maplibre.org) 及其 Worker | 1.5 MB | 424 KB | 出现第一张地图时加载 |
| `@tideglow/map/server` | 34 KB | 17 KB | 在服务器上，需要 Node 20 或更新版本 |

Vite 6 和 7 的开发服务器需要指明 Worker 的位置，其他情况下写上也没有影响：

```ts
import worker from '@tideglow/map/worker.js?url'
createMaps({ server: '/api/maps', worker })
```

使用严格的内容安全策略（CSP）时，加入 `connect-src https://tiles.openfreemap.org https://s3.amazonaws.com` 和 `img-src blob: data:`；接入高德时再加 `img-src https://*.autonavi.com https://*.amap.com`。

## 其他说明

- 找不到或无法确定的地点会直接注明，不会标在别处。
- 「在手机上打开」显示二维码，链接到 Google 地图，中国大陆的地点链接到高德地图。二维码在页面里生成，不发送任何内容。
- 中国大陆以外没有公共交通：免费的服务不提供。
- 已在 Chrome 和 Edge 中检查，并用 Chrome 的手机模拟检查了窄屏。Firefox、Safari 和真实手机尚未检查。高德部分用录制的数据检查。

MIT。来自他处的部分见 `dist` 里的 THIRD_PARTY_NOTICES.txt。
