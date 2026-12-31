import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { apply, Config, guide, parse, reduce } from '../bundle/index.js'

const start = { value: { mode: 'auto', pictures: false }, pending: [] }
const run = (s, id, args, kind = 'user') => reduce(s, { type: 'command/run', data: { name: 'tideglow-mode', source: { kind }, commandId: id, args } })
const done = (s, id, kind = 'success') => reduce(s, { type: 'command/done', data: { commandId: id, kind } })

test('the command reads only what it knows', () => {
  assert.deepEqual(parse('off'), { mode: 'off', pictures: null })
  assert.deepEqual(parse(' auto  pictures '), { mode: 'auto', pictures: true })
  for (const bad of ['', 'on', 'auto photos', undefined]) assert.equal(parse(bad), null)
})
test('a switch counts once the command is through, and only from a person', () => {
  assert.equal(run(start, 'a', 'off').value.mode, 'auto')
  assert.deepEqual(done(run(start, 'a', 'off'), 'a'), { value: { mode: 'off', pictures: false }, pending: [] })
  assert.equal(done(run(start, 'a', 'off'), 'a', 'error').value.mode, 'auto')
  assert.equal(run(start, 'a', 'off', 'agent'), start)
})
test('photos stay as they were when only the mode is switched', () => {
  const on = done(run(start, 'a', 'auto pictures'), 'a')
  assert.deepEqual(done(run(on, 'b', 'off'), 'b').value, { mode: 'off', pictures: true })
})
test('the model gets the whole guide, a note when off, nothing in subagents', async () => {
  let section, context, assemble, value = start.value, photos = false
  await apply({
    inject() {}, on: (_, f) => (assemble = f),
    sessionProjections: { register: async () => ({ stateOf: () => ({ value }) }) },
    commands: { register() {} }, systemPrompt: { section: (s) => (section = s), context: (c) => (context = c) },
  }, { pictures: { get: () => photos } })
  const text = (origin) => section.text({ session: { header: { origin } } })
  assert.equal(text('user'), guide(false))
  assert.ok(text('user').length > 10000 && text('user').includes('```tideglow'))
  assert.equal(text('subagent'), ''); assert.equal(text('side'), '')
  photos = true
  assert.equal(text('user'), guide(true))
  assert.notEqual(guide(true), guide(false))
  // switched on for this session by an older version: the setting decides
  photos = false
  value = { mode: 'auto', pictures: true }
  assert.equal(section.text({ session: {} }), guide(false))
  value = { mode: 'off', pictures: false }
  assert.ok(text('user').length < 100)
  // A persona that is the whole system prompt (chat, minimal): the guide goes beside it, and only then
  value = start.value
  const session = { header: { origin: 'user' } }
  const beside = async (complete) => {
    const a = { sections: [{ name: 'persona', complete }], contexts: [{ name: 'tideglow', text: context.text({ session }) }] }
    await assemble(a, { session }, async () => a)
    assert.equal(a.contexts[0].text, context.text({ session }))
    return a.contexts[0].text
  }
  assert.equal(context.required, true)
  assert.equal(await beside(), '')
  assert.equal(await beside(true), guide(false))
  value = { mode: 'off', pictures: false }
  assert.ok((await beside(true)).length < 100)
  assert.equal(await beside(), '')
})
test('photos are a setting DSH can show and change while it runs, off at first', () => {
  assert.equal(Config.dict.pictures.meta.volatile, true)
  assert.equal(Config.dict.pictures.meta.default, false)
})
test('everything the package lists is there', async () => {
  const p = JSON.parse(await readFile(new URL('../bundle/package.json', import.meta.url)))
  for (const f of p.files.filter((f) => !f.includes('*') && f !== 'licenses')) await readFile(new URL('../bundle/' + f, import.meta.url))
  for (const l of ['zh', 'en']) assert.ok(JSON.parse(await readFile(new URL(`../bundle/locale/${l}.json`, import.meta.url))).meta.title)
})
test('what DSH has to supply is declared, or a plugin installed as a folder does not load', async () => {
  const read = (f) => readFile(new URL(`../bundle/${f}`, import.meta.url), 'utf8')
  const used = [...(await read('index.js')).matchAll(/^import .*?["'](@deepseek-ai\/[^"'/]+)/gm)].map((m) => m[1])
  assert.ok(used.length)
  for (const name of used) assert.ok(JSON.parse(await read('package.json')).peerDependencies[name], name)
})
