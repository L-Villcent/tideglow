# @tideglow/light

Flowing light for chat composers. It fills the composer, stands low over it like a tide while people wait, and rises when the answer comes: the words come out of it.
No dependencies, no framework, about 64 KB (25 KB gzipped). [See it move](https://github.com/L-Villcent/tideglow#light-on-its-own).

```sh
npm install @tideglow/light
```

```ts
import { createLight } from '@tideglow/light'

const light = createLight({
  page,      // holds the chat and the composer, does not scroll itself. Leave out if the window scrolls
  composer,
  chat,      // the part that scrolls
})

light.on(button)                    // light spreads from the button
light.hint(el, 'Thinking')          // el is an empty element for these words. Light rises a little out of the composer and sways
light.hint(el, 'Reading files')     // the words change letter by letter
light.hint(null)                    // the line is gone. write() does this by itself

const text = light.write(answer)      // the same light rises to the answer, and falls line by line as the words come out
answer.innerHTML = render(markdown) // add to it or rewrite it, as often as you like
text.done(true)                     // complete; true: something else follows, light stays around
await text.finished                 // all words are out

const show = light.reveal(cards)    // whatever is in here, or gets added, comes out of the light
cards.append(card)
show.done()                         // nothing more will be added
await show.finished                 // text below may go on, with write() again

light.off(button)
```

`write` is for running text: paragraphs, headings, lists, code, tables. It ends the hint, evens out text that arrives in lumps, and keeps
the element only as high as what can be read, so a chat that sticks to its end follows the words. The text itself is not touched: selecting,
copying and rewriting work at any time. Words come about half a second after they arrive,
up to a second and a half when an answer comes in fast. With the light off, they appear as they arrive.

`reveal` is for components. It works with ordinary markup: headings, paragraphs, lists, cards, pictures, grids. Wrappers that show nothing themselves are looked into; pass
`parts: (el) => elements` to choose the parts yourself. Markup that is rewritten on every token is fine as well. Nothing is left behind on the elements afterwards.

## Settings

Pass them to `createLight`, or change them later with `light.set({ … })`.

| | |
|---|---|
| `look` | `inner` (default) inside the box, `glow` behind it, `edge` along it |
| `strength` | `soft` (default), `medium`, `strong`, or 0–1 |
| `waiting` | `tide` (default) light stands low over the composer while the hint is up, `still` it stays inside |
| `entrance` | `blocks` (default) part by part, `whole` all at once under a tide, `none` without light |
| `reach` | `near` (default), or `far` for a composer in the middle of an empty page |
| `colors` | three CSS colours, or `{ light, dark }` |
| `dark` | worked out from the composer's background; set it if that goes wrong |
| `zIndex` | for the canvases, if they end up under the chat |

## Good to know

- One `write` or `reveal` has the light at a time. Starting a `reveal` lets text that is not complete go on without light; starting a second one of the same kind finishes the first.
- `reveal` stops for people: typing, scrolling the place away, `light.off()` or `show.cancel()` show everything at once. `write` goes on, but its light draws back while somebody types, scrolls up or has switched it off.
- `write` needs the CSS Custom Highlight API. In browsers without it, text appears as it arrives.
- `write` treats a formula of KaTeX and any element with `data-tideglow-whole` as one letter: it comes out of the light in one piece.
- Without WebGL 2 or while shaders compile, content appears part by part without light. With reduced motion it simply appears, and the light stands still.
- When the hint goes, a copy of its words stays where they were until light has reached it. The line itself can be removed at once.
- The composer and the page become `position: relative` if they were static. `dispose()` undoes everything.
- Components that hold back their own content can implement `Place` and go through `light.lights.open(place)`.
