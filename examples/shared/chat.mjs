// POST /api/chat { messages: [{ role, content }] } → the answer as plain text, bit by bit.
// Talks to anything with an OpenAI-compatible /chat/completions. Without MODEL it plays three recorded answers.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { getPrompt } from '@tideglow/ui/prompt'

try { process.loadEnvFile(join(import.meta.dirname, '../.env')) } catch { /* no .env: the environment is enough */ }
const { BASE_URL = 'https://api.openai.com/v1', API_KEY, MODEL } = process.env

// This is all the model has to know. It never changes, so it can be cached
const SYSTEM = 'You are a helpful assistant.\n\n' + getPrompt({ locale: 'en', pictures: true })

export async function chat(req, res) {
  const gone = new AbortController()
  res.on('close', () => gone.abort())
  try {
    let body = ''
    for await (const part of req.setEncoding('utf8')) body += part
    const { messages } = JSON.parse(body)
    for await (const part of MODEL ? ask(messages, gone.signal) : recorded(messages)) {
      if (gone.signal.aborted) return
      if (!res.headersSent) res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' })
      res.write(part)
    }
    res.end()
  } catch (e) {
    if (gone.signal.aborted) return
    console.error(e)
    // Half an answer is out already: break off, so that the page notices
    if (res.headersSent) return res.destroy()
    res.writeHead(502, { 'content-type': 'text/plain; charset=utf-8' }).end(e.message)
  }
}

async function* ask(messages, signal) {
  const res = await fetch(`${BASE_URL}/chat/completions`, {
    method: 'POST',
    signal,
    headers: { 'content-type': 'application/json', ...(API_KEY && { authorization: `Bearer ${API_KEY}` }) },
    body: JSON.stringify({ model: MODEL, stream: true, messages: [{ role: 'system', content: SYSTEM }, ...messages] }),
  })
  if (!res.ok) throw new Error(`The model answered ${res.status}: ${(await res.text()).slice(0, 300)}`)
  let rest = ''
  for await (const part of res.body.pipeThrough(new TextDecoderStream())) {
    const lines = (rest + part).split('\n')
    rest = lines.pop()
    for (const line of lines) {
      const data = /^data:\s*(\{.*)/.exec(line)
      const text = data && JSON.parse(data[1]).choices?.[0]?.delta?.content
      if (text) yield text
    }
  }
}

const RECORDED = { 'Why are there two tides a day?': 'tides', 'How should we spend two days in Lisbon?': 'trip', 'Is a dishwasher worth buying?': 'cost' }
async function* recorded(messages) {
  const file = RECORDED[messages.at(-1).content]
  const text = file
    ? readFileSync(join(import.meta.dirname, `answers/${file}.md`), 'utf8')
    : 'No model is connected, so there are only three recorded answers. Set `MODEL` in `examples/.env` and start again to ask anything.'
  await new Promise((r) => setTimeout(r, 1500))
  for (let i = 0; i < text.length; i += 14) {
    yield text.slice(i, i + 14)
    await new Promise((r) => setTimeout(r, 40))
  }
}
