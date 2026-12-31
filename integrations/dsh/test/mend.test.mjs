import test from 'node:test'
import assert from 'node:assert/strict'
import { mend } from '../src/mend.js'
const F = '```', M = '``````'
const ASK = "<Ask options={['只有两天，帮我精简成一版', '冬天去，有哪些当季景色', '带爸妈去，少走路怎么安排']} />"

test('a bare Ask at the end gets its fence', () => {
  assert.equal(mend(`先去西湖。\n\n${F}tideglow\n<Stats items={[]} />\n${F}\n\n${ASK}`), `先去西湖。\n\n${F}tideglow\n<Stats items={[]} />\n${F}\n\n${M}tideglow\n${ASK}\n${M}\n`)
})
test('several lines, children, > and quotes inside', () => {
  for (const code of ["<Ask options={[\n  { text: 'a > b', ask: \"it's\" },\n]} />", '<Card title="一">\n<Card>二</Card>\n文字\n</Card>', '<Tabs>\n\n<List items={[{ art: <b>x</b> }]} />\n</Tabs>'])
    assert.equal(mend(`${code}\n\n后面`), `${M}tideglow\n${code}\n${M}\n\n后面`)
})
test('what is right already, code and sentences stay', () => {
  for (const s of [`${F}tideglow\n${ASK}\n${F}`, `${F}jsx\n${ASK}\n${F}`, `~~~\n${ASK}\n~~~`, `    ${ASK}`, `\`${ASK}\` 是按钮`, `${ASK} 是按钮`, '<Foo />', '<table>', 'a < b', '<Ask options={[', '<Askew />'])
    assert.equal(mend(s), s)
})
test('letter by letter: no code is ever shown as words, and nothing is taken back', () => {
  const all = `好。\n\n${ASK}\n\n祝顺利`
  for (let i = 1; i <= all.length; i++) {
    const words = mend(all.slice(0, i), true).replace(new RegExp(`${M}tideglow\\n[^]*?(?:\\n${M}\\n|$)`), '')
    assert.ok(!words.includes('<'), words)
    assert.ok('好。\n\n\n祝顺利'.startsWith(words), JSON.stringify(words))
  }
})
