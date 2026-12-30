# Examples

The same small chat twice. Both run without a key: three recorded answers show what it looks like.

```sh
# once, in the folder of the repository
npm ci
npm run build

npm run web      # plain JavaScript, no bundler  → http://localhost:3000
npm run react    # React and Vite                → http://localhost:5173
```

Node 20.12 or later.

## What to look at

| | |
|---|---|
| [`web/main.js`](web/main.js) | a whole chat in one file: light, answers, history, questions people press |
| [`react/src/tideglow.tsx`](react/src/tideglow.tsx) | everything between React and Tideglow: `useGlow`, `<Answer>`, `<Hint>`. Copy it into your app |
| [`shared/chat.mjs`](shared/chat.mjs) | the server: adds the guide to the system prompt and passes the answer on |

The trip shows two [photos](../packages/ui/README.md#photos). The page asks Wikimedia for them; take `findPicture` out if it should not.

## With a model

Copy `.env.example` to `.env` and fill it in. Any server with an OpenAI-compatible `/chat/completions` will do, on the internet or on your computer.

```sh
BASE_URL=http://localhost:11434/v1
MODEL=your-model
```

The guide is roughly 7,000 tokens long. Models on your own computer often start with a smaller context than that, so give them at least 16,000.

These servers are for trying things out. They listen on your computer only, and have no accounts and no limits.
