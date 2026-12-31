// What the model has to know, and the switch for it. The whole guide goes into the system prompt, as Tideglow means it:
// a model that first has to load a skill rarely draws, and draws worse. It never changes, so providers cache it.
import { getPrompt } from '@tideglow/ui/prompt'
import z from '@deepseek-ai/schemastery'
import { array, boolean, enum as choices, nullable, object, string } from 'zod/mini'

export const inject = ['systemPrompt', 'sessionProjections', 'commands']

/** Shown and changed on the settings page (src/settings.jsx). `volatile`: takes effect without a restart */
export const Config = z.object({ pictures: z.boolean().default(false).volatile() })

const NAME = 'tideglow-mode'
// `enhanced` is from version 2 and `pictures` from before 3.3. Both live on in the logs of older sessions and mean nothing now:
// photos follow the setting alone, so that switching them off there is enough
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

const OFF = '用户关掉了 Tideglow：只用文字和普通 Markdown 回答，不要写 tideglow 围栏。'

export async function apply(ctx, config) {
  // The page in the settings is our own
  ctx.inject(['settings'], (child) => child.effect(() => child.settings.configure({ auto: false }, ctx.fiber)))
  const projection = await ctx.sessionProjections.register({
    key: 'tideglowMode', stateVersion: 1, stateSchema: state,
    init: () => ({ value: { mode: 'auto', pictures: false }, pending: [] }),
    apply: reduce,
    wire: { viewSchema: view, summary: false, view: (s) => s.value },
  })
  ctx.commands.register({
    name: NAME, definitionId: 'dsh-tideglow/mode',
    description: 'Tideglow：打开或关闭这个对话的界面和流光',
    input: { hint: 'auto | off' },
    handler: ({ rawInput }) => {
      const ask = parse(rawInput)
      if (!ask) return { kind: 'error', text: '用法：/tideglow-mode auto|off' }
      return { kind: 'success', text: ask.mode === 'off' ? 'Tideglow：不画界面' : 'Tideglow：在回答里画界面' }
    },
  })
  const words = (session) => {
    if (!session || ['subagent', 'side'].includes(session.header?.origin)) return ''
    return projection.stateOf(session).value.mode === 'off' ? OFF : guide(config?.pictures?.get() === true)
  }
  ctx.systemPrompt.section({
    name: 'tideglow', order: 9500, interpolate: false,
    replacement: '回答里画界面的说明有变化，以下面为准。',
    retirement: 'Tideglow 已停用，不要再写 tideglow 围栏。',
    text: ({ session }) => words(session),
  })
  // In some modes of DSH (chat, minimal) the persona is `complete`: it is the whole system prompt, and every section is left out.
  // There the guide goes along as runtime context, which DSH sends when it changes. `required`, or those modes drop it, too
  const alone = new WeakSet()
  const beside = ({ session }) => (session && alone.has(session) ? words(session) : '')
  ctx.systemPrompt.context({ name: 'tideglow', order: 9500, required: true, interpolate: false, text: beside })
  ctx.on('system-prompt/assemble', async (_, context, next) => {
    const assembly = await next()
    const { session } = context
    if (!session) return assembly
    if (assembly.sections.some((s) => s.complete)) alone.add(session)
    else alone.delete(session)
    const mine = assembly.contexts.find((c) => c.name === 'tideglow')
    if (mine) mine.text = beside(context)
    return assembly
  })
}
