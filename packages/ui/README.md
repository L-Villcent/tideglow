# @tideglow/ui

Interfaces in the answers of a language model. The model writes a little code between its paragraphs, and it turns into charts, plans,
calculators, recipes, forms and drawings, right there in the chat and while it is still being written. Works with any model and any framework.
[See it move](https://github.com/L-Villcent/tideglow#readme).

```sh
npm install @tideglow/ui @tideglow/light
```

```ts
import { createUI } from '@tideglow/ui'
import { getPrompt } from '@tideglow/ui/prompt'

// 1. Tell the model. This runs on a server, too
const system = yourPrompt + '\n\n' + getPrompt({ locale: 'en' })

// 2. Show its answers
const ui = createUI({
  text: (el, markdown) => { el.innerHTML = yourMarkdown(markdown) },
  onAsk: (text) => send(text),        // somebody pressed a question or sent a form
})
const m = ui.message(el, { id: message.id })
for await (const part of stream) m.update((text += part))   // always all of the text so far
m.update(text, { done: true })

// An answer from the history
ui.message(el, { id }).update(text, { done: true })
```

`el` is an empty element. `id` has to be the same whenever that answer is shown again: what was moved, ticked, typed and sent is kept under it.

Two small chats, one in plain JavaScript and one in React, are in [examples](https://github.com/L-Villcent/tideglow/tree/main/examples).

## With light

```ts
import { createLight } from '@tideglow/light'
const light = createLight({ page, composer, chat })
const ui = createUI({ light, … })
light.on()
```

New answers then come out of the light, text and interfaces one after the other. Without it they fade in.

## Options

All of them are optional.

| | |
|---|---|
| `text(el, markdown, writing)` | puts Markdown on the page. The built-in one only knows the basics. `writing`: more is coming |
| `onAsk(text, info)` | sends `text` as the next message. Return `false` if it was not sent, throw an `Error` to show why. Without it, forms and questions have no buttons; use `getPrompt({ ask: false })` then |
| `findPicture({ query, en, page })` | returns `{ src, credit }` or `null`, see [Photos](#photos) |
| `maps` | maps, from [@tideglow/map](https://github.com/L-Villcent/tideglow/tree/main/packages/map) |
| `math` | formulas, from [@tideglow/math](https://github.com/L-Villcent/tideglow/tree/main/packages/math) |
| `store` | where to keep what people did; `localStore()` is one. Default: until the page is closed |
| `theme` | `auto` (default: from the page behind the answer), `light`, `dark` |
| `vars` | colours and fonts, see below |
| `locale`, `words` | English and Chinese are built in; `words` replaces single words or adds a language |
| `openLink`, `onTimer`, `onState`, `onError` | links, timers that run out, values shared between interfaces, problems |
| `components` | your own: name → body of a function of `props`, in JSX. Tell the model about them |
| `worker`, `frame` | where `worker.js` and `frame.html` of this package are, see below |

`ui.set({ theme, vars, locale, words })` changes them at any time, `ui.warm()` loads the engine ahead of the first answer.
A message has `update`, `cancel()` (show everything at once), `finished`, `errors` and `dispose()`.

## Photos

Places, dishes, animals and things can have a real photo. The model only writes the name, and `findPicture` finds the photo.
One that looks in Wikipedia and Wikimedia Commons is included. It needs no key:

```ts
import { wikimediaPictures } from '@tideglow/ui/pictures'

createUI({ findPicture: wikimediaPictures(), … })
getPrompt({ locale: 'en', pictures: true })   // the model only uses photos if it is told about them
```

- Only photos under a free licence. Author, licence and source are kept with the photo: a press on it shows them. So there are hardly any film posters or book covers.
- The name has to match. Where nothing fits, the place for the photo folds up.
- The browser asks Wikimedia itself. The names in the answer are sent there, and nothing else of the conversation. Without `findPicture`, nothing is sent.

Where browsers cannot reach Wikimedia, let your server fetch the photos:

```ts
// On the server. Say who you are, Wikimedia asks for that
const find = wikimediaPictures({ inline: true, agent: 'MyChat/1.0 (https://my.chat)' })
app.post('/picture', async (req, res) => res.json(await find(req.body).catch(() => null)))

// In the browser
const findPicture = (ask) =>
  fetch('/picture', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(ask) }).then((r) => r.json())
```

For photos from elsewhere, write your own `findPicture`: `src` is a `Blob` or an address that allows CORS, `credit` is `{ name, page, author, license }`.

## Maps

Trips on a map, places nearby and directions are a package of their own, [@tideglow/map](https://github.com/L-Villcent/tideglow/tree/main/packages/map): `createUI({ maps })`
and `getPrompt({ maps: true })`. Without it, the model is not told about them.

## Formulas

Derivations, formulas to calculate with, their graphs and LaTeX in ordinary text are a package of their own, too, [@tideglow/math](https://github.com/L-Villcent/tideglow/tree/main/packages/math): `createUI({ math })`
and `getPrompt({ math: true })`.

## Colours and fonts

```ts
createUI({ vars: { accent: 'var(--brand)', font: 'var(--body-font)', sheet: '#fffdf8' } })
createUI({ vars: { light: { … }, dark: { … } } })
```

`ink` `muted` `faint` text · `paper` the page, `sheet` cards, `tile` quiet areas · `accent` `on-accent` · `good` `warn` `bad` · `c1`–`c6` charts ·
`font` `heading` `number` `number-weight` `mono`. Everything else is mixed from these. Variables of your page work, and so do its `@font-face` fonts.

## Files

The engine is a separate file of about 1.2 MB (400 KB gzipped), loaded with the first interface. It is looked for next to `index.js`, which works
without a bundler and with Vite 8. The development servers of Vite 6 and 7 need its address, and it does no harm elsewhere:

```ts
import worker from '@tideglow/ui/worker.js?url'
createUI({ worker, … })
```

If your bundler does not find it, serve `@tideglow/ui/worker.js` and pass where it is, or a function that returns its text:
`worker: () => fetch('/tideglow/worker.js').then((r) => r.text())`.

With a strict Content-Security-Policy, serve `@tideglow/ui/frame.html` from your own site **without** that policy (it brings a stricter one of
its own) and pass `frame: '/tideglow/frame.html'`. The page itself needs `style-src 'unsafe-inline'`, `img-src data:` and `frame-src 'self'`,
and for photos from Wikimedia `connect-src https://*.wikipedia.org https://*.wikimedia.org`.

## Is it safe to run what a model writes?

The code never touches your page. It runs in a JavaScript engine compiled to WebAssembly, inside a worker, inside a sandboxed frame without
an origin: no network, no storage, no access to the page. Only the names of photos and places leave it, if you turned [photos](#photos) or [maps](#maps) on. It can only describe what to draw. That description is checked against a list of allowed
elements and attributes, and drawn in a frame without scripts. Links, copying and sending need a real press by a person, and forms send
the words that can be seen, not something the code made up. Code that does not finish is stopped, and the other interfaces go on.

## Good to know

- The fence is `tideglow`; `openblocks` works as well.
- When something does not run, what was drawn before stays, with a line below to see the code or ask for a rewrite.
- Only the ten answers seen last keep running. Others keep their height, and come back as they were left.
- Keys, wheel and presses inside an interface reach your page as well, so shortcuts and closing menus work.
- Checked in Chrome and Edge, and at phone size with touch in Chrome's device emulation. Firefox, Safari and real phones are not checked yet.

MIT. See NOTICE for the parts that come from elsewhere.
