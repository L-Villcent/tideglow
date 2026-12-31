import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { apply, guide, parse, reduce } from '../bundle/index.js'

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
  let section, value = start.value
  await apply({
    sessionProjections: { register: async () => ({ stateOf: () => ({ value }) }) },
    commands: { register() {} }, systemPrompt: { section: (s) => (section = s) },
  })
  const text = (origin) => section.text({ session: { header: { origin } } })
  assert.equal(text('user'), guide(false))
  assert.ok(text('user').length > 10000 && text('user').includes('```tideglow'))
  assert.equal(text('subagent'), ''); assert.equal(text('side'), '')
  value = { mode: 'off', pictures: false }
  assert.ok(text('user').length < 100)
})
test('everything the package lists is there', async () => {
  const p = JSON.parse(await readFile(new URL('../bundle/package.json', import.meta.url)))
  for (const f of p.files.filter((f) => !f.includes('*') && f !== 'licenses')) await readFile(new URL('../bundle/' + f, import.meta.url))
  for (const l of ['zh', 'en']) assert.ok(JSON.parse(await readFile(new URL(`../bundle/locale/${l}.json`, import.meta.url))).meta.title)
})
