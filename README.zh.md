<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://github.com/L-Villcent/tideglow/raw/media/title-dark.gif">
    <img src="https://github.com/L-Villcent/tideglow/raw/media/title-light.gif" width="860" alt="Tideglow">
  </picture>
</p>

<h3 align="center">回答从光里浮现，化为可以操作的界面。</h3>

<p align="center">用于聊天软件和 agent，不限模型，不限前端框架。</p>

<p align="center"><a href="README.md">English</a> · 中文</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://github.com/L-Villcent/tideglow/raw/media/hero-dark-zh.gif">
    <img src="https://github.com/L-Villcent/tideglow/raw/media/hero-light-zh.gif" width="860" alt="聊天里的一个问题。光从输入框涨起，文字从光里出现，随后光分开，化为两天的行程。">
  </picture>
</p>

模型在段落之间写一小段代码，Tideglow 边写边画：图表、行程、计算器、表单、菜谱、流程图。代码在沙箱里运行，界面直接出现在对话中。

这类功能通常叫**生成式 UI（generative UI）**，ChatGPT 中的名称是 **Intelligent UI**。Tideglow 是独立的开源实现，适用于任何模型，与 OpenAI 无关。

## 接入

```sh
npm install @tideglow/ui @tideglow/light
```

**1. 告知模型。** 把说明加进系统提示词。约 9,000 token，内容固定，可以缓存。

```ts
import { getPrompt } from '@tideglow/ui/prompt'

const system = yourPrompt + '\n\n' + getPrompt({ locale: 'zh' })
```

**2. 显示回答。** 每次传入目前为止的全文。

```ts
import { createUI } from '@tideglow/ui'
import { createLight } from '@tideglow/light'

const light = createLight({ page, composer, chat })   // 页面上已有的三个元素
const ui = createUI({ light, onAsk: (text) => send(text) })

light.on()
const message = ui.message(el, { id })
for await (const part of stream) message.update((text += part))
message.update(text, { done: true })
```

Markdown 渲染、颜色、字体和保存位置都可以换成自己的，见[选项](packages/ui/README.md#options)。

可以参考两个小型聊天示例，一个用原生 JavaScript，一个用 React：[examples](examples)。

使用 Vite 6 或 7 时，还需要多写一行，[指明引擎文件的位置](packages/ui/README.md#files)。

## 在 DeepSeek Harness 里使用

[DeepSeek Harness](integrations/dsh/README.zh.md)（DSH）有现成的插件，不需要写代码。打开侧栏的**插件**，点**添加插件**，粘贴下面的地址，启用后完全退出 DSH 再打开：

```
https://github.com/L-Villcent/tideglow/releases/download/dsh-v3.3.1/dsh-tideglow.tgz
```

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://github.com/L-Villcent/tideglow/raw/media/dsh-dark.gif">
    <img src="https://github.com/L-Villcent/tideglow/raw/media/dsh-light.gif" width="860" alt="DSH 里的一次提问：等待时光在输入框上方起伏，文字和图表从光里出现，最后拖动滑块，数字跟着变。">
  </picture>
</p>

[设置和注意事项](integrations/dsh/README.zh.md)

## 可以操作

拖动滑块，数字和图表立即跟着变，不需要再请求模型。设置[保存位置](packages/ui/README.md#options)后，重新打开对话时改动仍在。

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://github.com/L-Villcent/tideglow/raw/media/use-dark-zh.gif">
    <img src="https://github.com/L-Villcent/tideglow/raw/media/use-light-zh.gif" width="860" alt="洗碗机的两个滑块：每周次数和机器价格。回本年数、节省金额和折线图立即跟着变。">
  </picture>
</p>

<details>
<summary>模型写出的代码</summary>

```jsx
const [week, setWeek] = useState(7)
const [price, setPrice] = useState(2800)
const hours = Math.round(week * 52 * 0.6)
const save = Math.round(week * 52 * 1.9)
const [years, total] = [Array.from({ length: 11 }, (_, i) => i + ''), Array.from({ length: 11 }, (_, i) => Math.round(save * i - price))]

<Slider label="每周洗几次" min={2} max={14} value={week} onChange={setWeek} unit="次" />
<Slider label="机器价格" min={1500} max={6000} step={100} value={price} onChange={setPrice} unit="元" />
<Stats items={[{ label: '几年回本', value: (price / save).toFixed(1), unit: '年', tone: 'accent' }, { label: '一年省水电', value: save, unit: '元' }, { label: '一年省时间', value: hours, unit: '小时' }]} />
<LineChart title="第几年开始赚" unit="元" labels={years} values={total} />
```

</details>

## 50 多个组件

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://github.com/L-Villcent/tideglow/raw/media/kit-dark-zh.gif">
    <img src="https://github.com/L-Villcent/tideglow/raw/media/kit-light-zh.gif" width="860" alt="依次出现：三张海报的表单、流程图、两张图表、带滑块的潮汐图、可调份数的菜谱。">
  </picture>
</p>

| 用途 | 组件 |
|---|---|
| **数字** | Stats、BarChart、LineChart、PieChart、ScatterChart、Heatmap、Split、Bars、Table |
| **时间** | Schedule、Plan、Calendar、Timeline、Timer |
| **讲解** | Flow、Cycle、StepThrough、Tree、Layers、Quadrant、Compare、ProsCons、BeforeAfter |
| **动手** | Slider、Stepper、Select、Tabs、Checklist、Quiz、Flashcards、Recipe |
| **提问** | Form、Question、Ask |

没有合适的组件时，模型用 SVG 和同一套控件自行绘制。也可以[添加自己的组件](packages/ui/README.md#options)。

## 真实照片

模型写出名称，对应的真实照片就会显示，下方附来源。点开照片可以看到作者和许可。

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://github.com/L-Villcent/tideglow/raw/media/photos-dark-zh.webp">
    <img src="https://github.com/L-Villcent/tideglow/raw/media/photos-light-zh.webp" width="860" alt="三张照片并排：贝伦塔、里斯本的黄色电车、一盘葡式蛋挞。每张下面是名称和来源。">
  </picture>
  <br><sub>照片：<a href="https://commons.wikimedia.org/wiki/File:Torre_Bel%C3%A9m_April_2009-4a.jpg">Alvesgaspar</a>（CC BY-SA 3.0）、<a href="https://commons.wikimedia.org/wiki/File:Lisbon-Day3-1_(34184431096).jpg">Ajay Suresh</a>（CC BY 2.0）、<a href="https://commons.wikimedia.org/wiki/File:Pasteis_de_Belem.jpg">Mon Œil</a>（CC BY 2.0）</sub>
</p>

**照片默认关闭，需要由接入者开启**，共两处：

```ts
import { wikimediaPictures } from '@tideglow/ui/pictures'

getPrompt({ locale: 'zh', pictures: true })                    // 告知模型
createUI({ findPicture: wikimediaPictures(), /* … */ })        // 查找照片
```

**照片来源可以更换。** 自带的来源是维基百科和 Wikimedia Commons：不需要密钥，只用自由许可的照片，因此电影海报和书籍封面很少。要用自己的图库、图片服务或图片搜索，自行编写这个函数即可：

```ts
const findPicture = async ({ query, en }) => {
  const photo = await searchMyPhotos(query || en)
  return photo && { src: photo.url, credit: { name: '我的图库', author: photo.author } }
}
```

- 没有合适的照片时返回 `null`，照片的位置会自动收起。
- `src` 可以是允许跨域读取（CORS）的图片地址，也可以是 `Blob`。
- 照片的名称会发送给所选的来源。自带的来源不会发送对话的其他内容。
- 浏览器无法访问 Wikimedia 时（例如在中国大陆），可以[由服务器取照片](packages/ui/README.md#photos)。

## 地图

模型写出地点的名称，对应的地图就会显示：路线、每段要多久、几点到哪里。沿时间条拖动，地图随之移动。另有附近的地点、怎么去、在哪里。

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://github.com/L-Villcent/tideglow/raw/media/map-dark-zh.gif">
    <img src="https://github.com/L-Villcent/tideglow/raw/media/map-light-zh.gif" width="860" alt="京都一天：地图上的路线经过六处，下方是各处的照片。拖动时间条，路线逐段填满，当时所在的地点亮起。">
  </picture>
  <br><sub>地图：<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a>。照片：<a href="https://commons.wikimedia.org/wiki/File:Kiyomizu-dera,_Kyoto,_November_2016_-02.jpg">Martin Falbisoner</a>（CC BY-SA 4.0）、<a href="https://commons.wikimedia.org/wiki/File:170923_Kodaiji_Kyoto_Japan09n.jpg">663highland</a>（CC BY-SA 4.0）、<a href="https://commons.wikimedia.org/wiki/File:Yasaka_Shrine_@_Kyoto_(13310608263).jpg">Guilhem Vellut</a>（CC BY 2.0）、<a href="https://commons.wikimedia.org/wiki/File:Chion-in%27s_main_hall_Mieido_front_view_behind_an_incense_altar_in_Kyoto_Japan.jpg">Basile Morin</a>（CC BY-SA 4.0）、<a href="https://commons.wikimedia.org/wiki/File:251213_Nanzen-ji_Kyoto_Japan01s3.jpg">663highland</a>（CC BY-SA 4.0）、<a href="https://commons.wikimedia.org/wiki/File:Ginkakuji_Kyoto03-r.jpg">Oilstreet</a>（CC BY 2.5）</sub>
</p>

```sh
npm install @tideglow/map
```

默认使用 OpenStreetMap，不需要密钥。**地图默认关闭，需要由接入者开启**，共三处：

```ts
import { createMaps } from '@tideglow/map'
import { mapServer, openStreetMap } from '@tideglow/map/server'

const maps = mapServer({ osm: openStreetMap({ app: 'MyChat/1.0 (https://my.chat)' }) })   // 服务器，地址为 /api/maps
createUI({ maps: createMaps({ server: '/api/maps' }), /* … */ })                          // 页面
getPrompt({ locale: 'zh', maps: true })                                                   // 告知模型
```

- 位置、距离和时间都由服务查出，不由模型编写。
- 公共服务靠捐助运行，每秒只允许一次请求。[先读使用规则](packages/map/README.zh.md#公共服务的使用规则)，用户较多时改用自己的服务器。
- 中国大陆可以[另接高德](packages/map/README.zh.md#中国大陆接入高德)，使用自己的 Key，增加评分、人均、营业时间、地铁和路况。

## 公式

推导逐步播放，字母移动到各自的新位置。公式可以直接使用：拖动一个量，结果随之变化，也可以改求其他任何一个。图像显示每个字母的作用。正文里的 LaTeX 同样会排版。

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://github.com/L-Villcent/tideglow/raw/media/math-dark-zh.gif">
    <img src="https://github.com/L-Villcent/tideglow/raw/media/math-light-zh.gif" width="860" alt="求根公式一步步推出来，字母移动到新的位置。房贷：拖动利率，月供跟着变；再反过来，由月供求贷款总额。阻尼振动：拖动滑块，曲线跟着变。">
  </picture>
</p>

```sh
npm install @tideglow/math
```

```ts
import { createMath } from '@tideglow/math'

createUI({ math: createMath(), /* … */ })      // 页面
getPrompt({ locale: 'zh', math: true })        // 告知模型
```

[KaTeX](https://katex.org) 和字体都在包内，出现第一个公式时加载，不需要服务器，也不向任何地方发请求。详见 [packages/math](packages/math/README.zh.md)。

## 单独使用光

`@tideglow/light` 没有依赖，也与模型无关。光充满输入框，等待时低低停在上沿，回答到达时上涨，普通文字和任意 HTML 都可以从光里出现。

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://github.com/L-Villcent/tideglow/raw/media/light-dark-zh.gif">
    <img src="https://github.com/L-Villcent/tideglow/raw/media/light-light-zh.gif" width="860" alt="输入框上的光依次变换颜色和样子：在框内、在框后、沿着边线。">
  </picture>
</p>

```ts
light.hint(el, '思考中')          // 等待时
light.write(answer)               // 文字从光里出现
light.reveal(cards)               // 任意 HTML 也可以
```

系统设为减少动态效果时，改为普通淡入。详见 [packages/light](packages/light/README.md)。

## 运行模型写的代码是否安全

代码接触不到所在页面。代码运行在编译成 WebAssembly 的 JavaScript 引擎里，外面是 Worker，再外面是沙箱框架：没有网络，没有存储，不能访问页面（开启照片或地图后，只有照片和地点的名称会发出），只能描述要画什么，描述还要对照清单检查。打开链接、复制和发送都需要真人点击。[详细说明](packages/ui/README.md#is-it-safe-to-run-what-a-model-writes)

## 大小和浏览器

| 文件 | 大小 | 压缩后 |
|---|---|---|
| `@tideglow/light` | 64 KB | 25 KB |
| `@tideglow/ui` | 520 KB | 138 KB |
| 照片查找，使用时才需要 | 7 KB | 3 KB |
| `@tideglow/map`，使用时才需要 | 167 KB | 59 KB |
| `@tideglow/math`，使用时才需要 | 77 KB | 30 KB |
| KaTeX 和基本字体，出现第一个公式时加载 | 363 KB | 144 KB |
| 引擎，出现第一个界面时加载 | 1.2 MB | 404 KB |

已在 Chrome 和 Edge 中检查，并用 Chrome 的手机模拟检查了窄屏和触摸。Firefox、Safari 和真实手机尚未检查。

## 构建

```sh
npm ci
npm run build
```

## 许可

[MIT](LICENSE)。引擎以 [OpenBlocks UI](https://github.com/XiaoDuoYa/openblocks-ui) 的一个 MIT 提交为起点，此后已有改动。图标来自 [Lucide](https://lucide.dev)。详见 [NOTICE](packages/ui/NOTICE)。
