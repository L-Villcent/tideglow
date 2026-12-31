# @tideglow/math

Formulas in the answers of a language model: derivations that play step by step, formulas to calculate and solve with, formulas joined to their graph, and LaTeX in ordinary text.
An addition to [@tideglow/ui](https://github.com/L-Villcent/tideglow/tree/main/packages/ui). [中文](https://github.com/L-Villcent/tideglow/blob/main/packages/math/README.zh.md)

| | |
|---|---|
| `Derive` | a derivation, one step per line, equals signs aligned. Press a step or the play button, and the letters move to their new places |
| `Formula` | a formula with its quantities. Move one, and the result follows; or ask for any of the others, and it is solved backwards |
| `FormulaChart` | a formula and its graph. Point at a letter, and the graph shows what it does |
| Text | `$…$`, `$$…$$`, `\(…\)` and `\[…\]` in ordinary paragraphs, lists and tables |

```sh
npm install @tideglow/math @tideglow/ui
```

## Two places

```ts
import { createUI } from '@tideglow/ui'
import { createMath } from '@tideglow/math'
import { getPrompt } from '@tideglow/ui/prompt'

createUI({ math: createMath(), /* … */ })      // in the page
getPrompt({ locale: 'en', math: true })        // tell the model
```

No server, no key, no request to anyone. Typesetting is done by [KaTeX](https://katex.org), which comes with this package, fonts included. It is loaded with the first formula; an answer without one loads nothing.

## What the model writes

```jsx
<Formula title="What a loan costs per month" tex="M=P\cdot\frac{r(1+r)^n}{(1+r)^n-1}"
  lets={{ i: 'r/1200', q: '(1+i)^(n*12)' }} calc="P*i*q/(q-1)"
  vars={[
    { id: 'P', name: 'Loan', unit: '€', value: 300000, min: 50000, max: 900000, step: 5000 },
    { id: 'r', name: 'Interest per year', unit: '%', value: 3.5, min: 1, max: 8, step: 0.05 },
    { id: 'n', name: 'Years', unit: 'years', value: 30, min: 5, max: 40, step: 1 },
  ]}
  out={{ id: 'M', name: 'Per month', unit: '€', min: 200, max: 9000, step: 10 }}
  detail="Interest in total: {M*n*12-P:0} €" />
```

`calc` is not run as code. It is read as arithmetic: numbers, the quantities, `+ - * / ^`, brackets and the usual functions such as `sqrt`, `exp`, `ln`, `sin`. Anything else, and the formula is shown without sliders.

## Formulas in text

They work with your own Markdown renderer. `createMath()` takes the formulas out before it sees the text and puts them in afterwards, so `_` and `*` in a formula do not turn into italics.

- While an answer is being written, a formula appears when it is complete. With [light](https://github.com/L-Villcent/tideglow/tree/main/packages/light), it comes out of it in one piece.
- `$5 to $10`, `$HOME` and everything in code stay as they are.
- Too wide for its place, a formula is broken at `=`, `+` and `−`, then made a little smaller. What still does not fit can be scrolled.
- A formula that cannot be read is shown as it was written.

If your renderer does formulas already: `createMath({ text: false })`.

Text that does not go through `createUI` can have them, too:

```ts
const math = createMath()
const put = math.wrap((el, markdown) => { el.innerHTML = render(markdown) })

put(el, textSoFar, true)      // while more is coming
put(el, text)                 // once it is complete

math.formula('e^{i\\pi}+1=0', { block: true })    // or a single one, as an element
```

## Copying

Right-click a formula, or a step of a derivation, for **Copy LaTeX** and **Copy as Word formula** (MathML, which Word turns into a formula when it is pasted as text). When a selection with formulas is copied, they are in it as `$…$`.

## Options

`createMath(options)`, all of them optional.

| | |
|---|---|
| `text` | `false`: leave ordinary text alone |
| `locale` | language of the buttons, `en` and `zh` are built in. Default: that of `createUI` |
| `words` | your own words for them |
| `onError(why)` | KaTeX could not be loaded. The source of the formulas is shown then |

`math.warm()` loads KaTeX ahead of the first formula. Colours and fonts are those of [`createUI({ vars })`](https://github.com/L-Villcent/tideglow/tree/main/packages/ui#colours-and-fonts).

## Good to know

- Works under a strict Content Security Policy. The fonts are part of the script files, so `font-src` needs nothing. As with KaTeX everywhere, `style-src` needs `'unsafe-inline'`.
- KaTeX runs with trust off: no links, pictures or HTML from a formula. Its length, its depth and the number of macros are limited.
- Positions of sliders are kept while the page is open. The `store` of `createUI` does not have them yet.
- Size: 77 KB (30 KB gzipped). With the first formula, KaTeX and its six basic fonts: 363 KB (144 KB gzipped). Other fonts come when a formula uses them.

## Licence

[MIT](LICENSE). KaTeX is MIT, too; its licence is in `dist/THIRD_PARTY_NOTICES.txt`.
