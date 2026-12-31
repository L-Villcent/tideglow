<h1 align="center">Tideglow for DeepSeek Harness</h1>

<h3 align="center">在 DSH 里，回答从光里浮现，化为可以操作的界面。</h3>

<p align="center">中文 · <a href="README.md">English</a></p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://github.com/L-Villcent/tideglow/raw/media/dsh-dark.gif">
    <img src="https://github.com/L-Villcent/tideglow/raw/media/dsh-light.gif" width="860" alt="DSH 里的一次提问：等待时光在输入框上方起伏，文字和图表从光里出现，最后拖动滑块，数字跟着变。">
  </picture>
</p>

<p align="center"><sub>录自 DSH 0.4.0-rc.2，回答是预设的。</sub></p>

[Tideglow](https://github.com/L-Villcent/tideglow) 的 DSH 适配版，是一个 DSH 插件。图表、行程、计算器、表单直接出现在对话里，其余内容仍由 DSH 自己显示。不需要另外的 API Key 或服务器。

## 安装

需要 DSH 0.4（0.4.0-rc.2 或更新）。

1. 打开 DSH 侧栏的**插件**，点**添加插件**，粘贴下面的地址，安装后选择启用：

   ```
   https://github.com/L-Villcent/tideglow/releases/download/dsh-v3.1.0/dsh-tideglow.tgz
   ```

2. 完全退出 DSH，再重新打开。

连不上 GitHub 时，用浏览器在 [Releases](https://github.com/L-Villcent/tideglow/releases/tag/dsh-v3.1.0) 下载 `dsh-tideglow.tgz`，然后在**添加插件**里填这个文件在本机的完整路径。安装后不要移动或删除它。

**更新**：在插件页卸载，再用上面的地址重新安装。这里的地址始终是当前版本。

## 使用

照常提问就行，该画图的地方模型会自己画。试试「帮我算算房贷提前还款划不划算」。

- **滑块、勾选、表单**可以直接操作，不再请求模型。改动存在本机，重新打开对话还在。
- **回答里的问题按钮**会直接发出下一条消息。输入框里有草稿或附件时不会发，会提示先处理草稿。
- **输入框右侧的波浪按钮**是设置：

| | |
|---|---|
| 在回答里画界面 | 只管当前会话，下一条消息起生效 |
| 真实照片 | 默认关闭。打开后，照片的名称会发给维基百科 |
| 流光 | 这台设备上的所有会话。样子有框内、外发光、描边三种 |

也可以输入命令 `/tideglow-mode auto|off [pictures|no-pictures]`。

## 需要知道的

- 给模型的说明约 9,000 token，每次对话都会带上。内容固定，可以缓存；关掉「在回答里画界面」后不再带。
- 模型写的代码在沙箱里运行，没有网络，也碰不到 DSH 的页面。[详细说明](https://github.com/L-Villcent/tideglow/blob/main/README.zh.md#运行模型写的代码是否安全)
- 插件替换了 DSH 显示回答的那一部分。它出错时，DSH 会自动换回自己的显示方式。DSH 仍是预览版，升级后如果显示不对，先停用本插件，再[告诉我们](https://github.com/L-Villcent/tideglow/issues)。
- 已在 Windows 上的 DSH 0.4.0-rc.2 中检查，macOS 和 Linux 尚未检查。

## 开发

```sh
cd integrations/dsh
npm ci
npm run build    # 生成 bundle/client.js 和 bundle/index.js
npm test
```

然后在 DSH 的**添加插件**里填 `bundle` 文件夹的完整路径。

| | |
|---|---|
| `src/answer.jsx` | 显示回答 |
| `src/glow.js` | 接上 Tideglow 和光 |
| `src/mend.js` | 模型漏写代码围栏时补上 |
| `src/composer.jsx` | 输入框旁的按钮和设置 |
| `src/host.js` | 给模型的说明、命令、每个会话的开关 |

## 许可

[MIT](../../LICENSE)。这是独立的社区项目，与 DeepSeek 无关。打包进来的组件的许可在安装包的 `licenses` 文件夹里。
