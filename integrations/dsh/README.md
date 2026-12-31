<h1 align="center">Tideglow for DeepSeek Harness</h1>

<h3 align="center">In DSH, answers arrive as light, and turn into interfaces you can use.</h3>

<p align="center"><a href="README.zh.md">中文</a> · English</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://github.com/L-Villcent/tideglow/raw/media/dsh-dark.gif">
    <img src="https://github.com/L-Villcent/tideglow/raw/media/dsh-light.gif" width="860" alt="A question in DSH: light sways over the message box while waiting, words and a chart come out of it, then a slider is moved and the numbers follow.">
  </picture>
</p>

<p align="center"><sub>Recorded in DSH 0.4.0-rc.2 with a prepared answer.</sub></p>

[Tideglow](https://github.com/L-Villcent/tideglow) as a plugin for DSH. Charts, itineraries, calculators and forms appear in the conversation; everything else is still shown by DSH itself. No extra API key, no server.

## Install

You need DSH 0.4 (0.4.0-rc.2 or later).

1. Open **Plugins** in the sidebar of DSH, choose to add a plugin, paste this address, and enable it once it is installed:

   ```
   https://github.com/L-Villcent/tideglow/releases/download/dsh-v3.3.1/dsh-tideglow.tgz
   ```

2. Quit DSH completely and open it again.

If DSH cannot reach GitHub, download `dsh-tideglow.tgz` from [Releases](https://github.com/L-Villcent/tideglow/releases/tag/dsh-v3.3.1) in your browser and enter the full path of the file instead. Keep the file where it is afterwards.

**To update**, uninstall it on the plugin page and install it again from the address above, which always names the current version.

## Use

Just ask. The model draws where it helps.

- **Sliders, checklists and forms** work right in the answer, without asking the model again. What you changed is kept on this device.
- **Question buttons** in an answer send the next message. They never send while there is a draft or an attachment in the message box.
- **The wave button** next to the message box switches Tideglow for this conversation. When it is off, the light goes out and answers are plain text from the next message on. New conversations always start with it on.

**Ctrl+U** (⌘U on macOS) does the same as the button. In a browser it is Ctrl+Alt+U (⌥⌘U). You can change it in the shortcut settings of DSH.

Everything else is in **Settings → Tideglow** in DSH:

| | |
|---|---|
| Light on the new conversation page | off, inside, glow or edge, on this device only |
| Light on the conversation page | the same four, chosen separately. When off, answers do not come out of light either |
| Real photos | off by default. When on, names of photos are sent to Wikipedia |

## Good to know

- The guide for the model is about 9,000 tokens and goes with every conversation. It never changes, so it can be cached. Switch Tideglow off before the first message and the conversation goes without it; switched off later, the guide stays in the conversation and the model just stops drawing. The guide is in Chinese; answers follow the language of your question.
- Code written by the model runs in a sandbox, without network and without access to the page. [Details](https://github.com/L-Villcent/tideglow/blob/main/packages/ui/README.md#is-it-safe-to-run-what-a-model-writes)
- The plugin takes the place of the part of DSH that shows answers. If it crashes, DSH goes back to its own. DSH is still a preview: if answers look wrong after an update, disable the plugin and [tell us](https://github.com/L-Villcent/tideglow/issues).
- Checked with DSH 0.4.0-rc.2 on Windows. macOS and Linux have not been checked yet.

## Build

```sh
cd integrations/dsh
npm ci
npm run build    # writes bundle/client.js and bundle/index.js
npm test
```

Then add the full path of the `bundle` folder as a plugin in DSH.

## Licence

[MIT](../../LICENSE). An independent community project, not affiliated with DeepSeek. Licences of what is built in are in the `licenses` folder of the package.
