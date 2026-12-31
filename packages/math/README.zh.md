# @tideglow/math

回答里的公式：逐步播放的推导、可以代入和反求的公式、和图像连在一起的公式，以及正文里的 LaTeX。
配合 [@tideglow/ui](https://github.com/L-Villcent/tideglow/tree/main/packages/ui) 使用。[English](https://github.com/L-Villcent/tideglow/blob/main/packages/math/README.md)

| | |
|---|---|
| `Derive` | 推导，一行一步，等号对齐。点一步或按播放，字母移动到新的位置 |
| `Formula` | 公式和其中的各个量。拖动一个，结果随之变化；也可以改求其他任何一个 |
| `FormulaChart` | 公式和图像。指向一个字母，图上显示这个字母的作用 |
| 正文 | 段落、列表和表格里的 `$…$`、`$$…$$`、`\(…\)`、`\[…\]` |

```sh
npm install @tideglow/math @tideglow/ui
```

## 接入两处

```ts
import { createUI } from '@tideglow/ui'
import { createMath } from '@tideglow/math'
import { getPrompt } from '@tideglow/ui/prompt'

createUI({ math: createMath(), /* … */ })      // 页面
getPrompt({ locale: 'zh', math: true })        // 告知模型
```

不需要服务器和密钥，也不向任何地方发请求。排版由 [KaTeX](https://katex.org) 完成，连同字体一起放在包内，出现第一个公式时才加载。没有公式的回答不会加载。

## 模型写的内容

```jsx
<Formula title="等额本息的月供" tex="M=P\cdot\frac{r(1+r)^n}{(1+r)^n-1}"
  lets={{ i: 'r/1200', q: '(1+i)^(n*12)' }} calc="P*1e4*i*q/(q-1)"
  vars={[
    { id: 'P', name: '贷款总额', unit: '万元', value: 100, min: 20, max: 500, step: 5 },
    { id: 'r', name: '年利率', unit: '%', value: 3.1, min: 2, max: 6, step: 0.05 },
    { id: 'n', name: '年数', unit: '年', value: 30, min: 5, max: 30, step: 1 },
  ]}
  out={{ id: 'M', name: '每月还款', unit: '元', min: 1000, max: 30000, step: 100 }}
  detail="共付利息 {(M*n*12-P*1e4)/1e4:1} 万元" />
```

`calc` 不会当作代码运行，只按算式读取：数字、各个量、`+ - * / ^`、括号，以及 `sqrt`、`exp`、`ln`、`sin` 等常用函数。含有其他内容时，只显示公式，不显示滑块。

## 正文里的公式

可以配合自己的 Markdown 渲染。`createMath()` 先取出公式，再把文字交给渲染，最后放回，公式里的 `_` 和 `*` 不会变成斜体。

- 回答还在写时，公式写完整才显示。使用[光](https://github.com/L-Villcent/tideglow/tree/main/packages/light)时，整个公式一起从光里出现。
- `$5 到 $10`、`$HOME` 和代码里的内容保持原样。
- 公式太宽时，先在 `=`、`+`、`−` 处换行，再略微缩小，仍放不下时可以左右滚动。
- 无法识别的公式显示原文。

已有公式渲染时，使用 `createMath({ text: false })` 关闭。

不经过 `createUI` 的文字也可以使用：

```ts
const math = createMath()
const put = math.wrap((el, markdown) => { el.innerHTML = render(markdown) })

put(el, textSoFar, true)      // 还在写
put(el, text)                 // 已写完

math.formula('e^{i\\pi}+1=0', { block: true })    // 单个公式，返回一个元素
```

## 复制

右键点公式或推导中的一步，可以**复制 LaTeX** 或**复制为 Word 公式**（MathML，在 Word 里以纯文本粘贴即成为公式）。复制选中的文字时，其中的公式写成 `$…$`。

## 选项

`createMath(options)`，均可省略。

| | |
|---|---|
| `text` | 设为 `false` 时不处理正文 |
| `locale` | 按钮的语言，自带 `en` 和 `zh`。默认与 `createUI` 相同 |
| `words` | 自定义按钮文字 |
| `onError(why)` | 无法加载 KaTeX，此时显示公式原文 |

`math.warm()` 提前加载 KaTeX。颜色和字体使用 [`createUI({ vars })`](https://github.com/L-Villcent/tideglow/tree/main/packages/ui#colours-and-fonts) 的设置。

## 说明

- 可以在严格的内容安全策略（CSP）下使用。字体放在脚本文件里，`font-src` 不需要增加。`style-src` 需要 `'unsafe-inline'`，这是 KaTeX 本身的要求。
- KaTeX 以不信任方式运行，公式不能带入链接、图片和 HTML，长度、层数和宏的数量都有上限。
- 滑块的位置保留到页面关闭，暂不写入 `createUI` 的 `store`。
- 大小：77 KB（压缩后 30 KB）。出现第一个公式时加载 KaTeX 和六种基本字体，共 363 KB（压缩后 144 KB）。其他字体用到时加载。

## 许可

[MIT](LICENSE)。KaTeX 同为 MIT，许可全文在 `dist/THIRD_PARTY_NOTICES.txt`。
