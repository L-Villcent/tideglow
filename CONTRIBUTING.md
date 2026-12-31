# Contributing

Questions, faults and ideas are welcome as [issues](https://github.com/L-Villcent/tideglow/issues), in English or Chinese. 中文也可以。

## Most useful right now

- **Trying it in Firefox, in Safari and on real phones.** None of these has been checked yet. "It works" is worth an issue, too.
- Answers of your model that do not draw well. Paste what it wrote, without anything private.

## Changing something

```sh
npm ci
npm run build
npm test
npm run web      # a small chat with recorded answers → http://localhost:3000
```

| | |
|---|---|
| `packages/light` | the light. No dependencies, knows nothing about models |
| `packages/ui/src` | what runs in the page: messages, frames, forms, photos |
| `packages/ui/engine` | what runs the code of the model, inside the sandbox |
| `packages/ui/kit` | the components |
| `packages/map/src` | maps: what runs in the page |
| `packages/map/server` | maps: what looks things up, on the server |
| `packages/math/src` | formulas. KaTeX is loaded in `tex.ts`, everything else does not depend on it |
| `packages/ui/prompt` | what the model is told, in English and Chinese |
| `integrations/dsh` | the plugin for DeepSeek Harness. Has its own build and tests |

- Open an issue before anything large, so that nobody works for nothing.
- A component needs three things: the component, its line in both guides, and an answer that uses it. The guide goes to the model with every conversation, so every line has to earn its place.
- `npm test` covers the parts that need no browser. For everything else, say in the pull request what you tried, and in which browser.
- What you send in is published under the [MIT licence](LICENSE). Please send only code you may give away under it.

Faults that let model code out of the sandbox: see [SECURITY.md](SECURITY.md).
