// What the model has to know, and the switch for it. The whole guide goes into the system prompt, as Tideglow means it:
// a model that first has to load a skill rarely draws, and draws worse. It never changes, so providers cache it.
import { getPrompt } from '@tideglow/ui/prompt'
import { array, boolean, enum as choices, nullable, object, string } from 'zod/mini'

export const inject = ['systemPrompt', 'sessionProjections', 'commands']

const NAME = 'tideglow-mode'
// `enhanced` is from version 2 and lives on in the logs of older sessions; it means the same as `auto` now
const mode = choices(['auto', 'off', 'enhanced'])
const view = object({ mode, pictures: boolean() })
const state = object({ value: view, pending: array(object({ id: string(), mode, pictures: nullable(boolean()) })) })

export function parse(raw) {
  const m = typeof raw === 'string' && /^(auto|enhanced|off)(?:\s+(pictures|no-pictures))?$/.exec(raw.trim())
  return m ? { mode: m[1], pictures: m[2] ? m[2] === 'pictures' : null } : null
}
/** Only what a person switched counts, and only once the command is through. As a projection it survives reloads and forks */
export function reduce(was, { type, data }) {
  if (type === 'command/run' && data.name === NAME && data.source?.kind === 'user') {
    const ask = parse(data.args)
    return ask ? { ...was, pending: [...was.pending.slice(-15), { id: data.commandId, ...ask }] } : was
  }
  if (type !== 'command/done') return was
  const ask = was.pending.find((p) => p.id === data.commandId)
  if (!ask) return was
  return { value: data.kind === 'success' ? { mode: ask.mode, pictures: ask.pictures ?? was.value.pictures } : was.value, pending: was.pending.filter((p) => p !== ask) }
}

const HERE = `# 在 DSH 里

上面说的「界面」由这个聊天窗口直接显示，把 \`\`\`tideglow 围栏写在回复正文里就行，不要写进文件，也不要用工具去生成。你同时还能用工具做事：改代码、跑命令、处理文件时照常干活，汇报用文字；用户要的是文件、网页或代码时，就交文件、网页或代码。

所有组件都要写在 \`\`\`tideglow 围栏里，最后的 \`Ask\` 也一样；写在围栏外面，对方看到的就是一行代码。前面那段界面已经结束、中间又隔了正文时，给它单独开一个围栏：

\`\`\`tideglow
<Ask options={['把第二天改轻松些', '下雨天换成哪里']} />
\`\`\``
const guides = new Map()
export function guide(pictures) {
  if (!guides.has(pictures)) guides.set(pictures, `${getPrompt({ locale: 'zh', ask: true, pictures })}\n\n${HERE}`)
  return guides.get(pictures)
}

export async function apply(ctx) {
  const projection = await ctx.sessionProjections.register({
    key: 'tideglowMode', stateVersion: 1, stateSchema: state,
    init: () => ({ value: { mode: 'auto', pictures: false }, pending: [] }),
    apply: reduce,
    wire: { viewSchema: view, summary: false, view: (s) => s.value },
  })
  ctx.commands.register({
    name: NAME, definitionId: 'dsh-tideglow/mode',
    description: 'Tideglow：这个会话的回答里要不要画界面、用不用真实照片（照片的名字会发给维基百科）',
    input: { hint: 'auto | off  [pictures | no-pictures]' },
    handler: ({ rawInput }) => {
      const ask = parse(rawInput)
      if (!ask) return { kind: 'error', text: '用法：/tideglow-mode auto|off [pictures|no-pictures]' }
      const photos = ask.pictures === null ? '' : ask.pictures ? '，用真实照片' : '，不用照片'
      return { kind: 'success', text: ask.mode === 'off' ? 'Tideglow：不画界面' : `Tideglow：在回答里画界面${photos}` }
    },
  })
  ctx.systemPrompt.section({
    name: 'tideglow', order: 9500, interpolate: false,
    replacement: '回答里画界面的说明有变化，以下面为准。',
    retirement: 'Tideglow 已停用，不要再写 tideglow 围栏。',
    text: ({ session }) => {
      if (!session || ['subagent', 'side'].includes(session.header?.origin)) return ''
      const { mode, pictures } = projection.stateOf(session).value
      return mode === 'off' ? '用户关掉了 Tideglow：只用文字和普通 Markdown 回答，不要写 tideglow 围栏。' : guide(pictures)
    },
  })
}
