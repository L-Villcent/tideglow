// What the model has to know. No DOM in here: it can run on a server.
import ruleEn from '../prompt/rule.en.md'
import ruleZh from '../prompt/rule.zh.md'
import guideEn from '../prompt/guide.en.md'
import guideZh from '../prompt/guide.zh.md'

export interface PromptOptions {
  /** Chinese for zh…, otherwise English. The model answers in the language it is asked in either way */
  locale?: string
  /** Can the host find pictures (`findPicture`)? Default: no */
  pictures?: boolean
  /** Are there maps (`maps`, from @tideglow/map)? 'amap': public transport in mainland China, too. Default: no */
  maps?: boolean | 'amap'
  /** Can formulas be typeset (`math`, from @tideglow/math), in the text as well? Default: no */
  math?: boolean
  /** Can answers send something (`onAsk`)? Default: yes */
  ask?: boolean
}
/** Parts for what this host can do: <!-- if pictures --> … <!-- end -->, within a line ‹pictures:…› */
const only = (text: string, on: Record<string, boolean>): string =>
  text.replace(/^<!-- if (\w+) -->\n([\s\S]*?)^<!-- end -->\n/gm, (_, k: string, inner: string) => (on[k] ? inner : '')).replace(/‹(\w+):([^›]*)›/g, (_, k: string, inner: string) => (on[k] ? inner : ''))

/** When to draw, short: for the system prompt */
export function getRule({ locale = 'en', ask = true, pictures = false, maps = false, math = false }: PromptOptions = {}): string {
  return only(/^zh/i.test(locale) ? ruleZh : ruleEn, { ask, pictures, maps: !!maps, math }).trim()
}
/** How to draw: all components and examples */
export function getGuide({ locale = 'en', ask = true, pictures = false, maps = false, math = false }: PromptOptions = {}): string {
  return only(/^zh/i.test(locale) ? guideZh : guideEn, { ask, pictures, maps: !!maps, amap: maps === 'amap', math }).trim()
}
/** Both. Put it into the system prompt */
export const getPrompt = (options: PromptOptions = {}): string => `${getRule(options)}\n\n${getGuide(options)}`
