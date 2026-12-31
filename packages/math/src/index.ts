// @tideglow/math: formulas for @tideglow/ui. createUI({ math: createMath() })
import type { Cards, PutText } from '@tideglow/ui'
import { dress, formula } from './element'
import { texSafe } from './fix'
import { PLACES, SumLayer } from './layer'
import { loadMath, mathReady } from './tex'
import { type PutMath, withMath } from './text'
import { type Words, wordsFor } from './words'

export type { PutMath } from './text'
export type { Words } from './words'

export interface MathOptions {
  /** Formulas in the text of the answer, too: $…$, $$…$$, \(…\), \[…\]. Default: true. Turn it off if your own renderer does that */
  text?: boolean
  /** Chinese and English are built in. Default: the language of the page */
  locale?: string
  /** Your own words for buttons and the menu */
  words?: Partial<Words>
  /** Something could not be loaded; the reader sees the source of the formulas */
  onError?(why: string): void
}
export interface MathCards extends Cards {
  /** For text that does not go through `createUI`: give it what puts Markdown on the page, and it does the formulas as well.
   *  Call the result with all of the text every time there is more, `writing` as long as more is coming */
  wrap(put: PutText): PutMath
  /** One formula as an element. block: on a line of its own, made to fit the width it is given */
  formula(tex: string, options?: { block?: boolean }): HTMLElement
  /** Loads KaTeX ahead of the first formula */
  warm(): Promise<void>
}

export function createMath(options: MathOptions = {}): MathCards {
  let locale = options.locale
  const say = () => wordsFor(locale ?? (document.documentElement.lang || 'en'), options.words)
  const fail = (why: string): void => options.onError?.(why)
  const wrap = (put: PutText): PutMath => withMath(put, say)
  return {
    places: PLACES,
    open(port, held) {
      if (!options.locale) locale = port.locale
      return new SumLayer(say(), port, held, fail)
    },
    fix(code) {
      // The card will need it in a moment
      if (!mathReady() && /<(?:Derive|Formula)/.test(code)) loadMath().catch(() => {})
      return texSafe(code)
    },
    ...(options.text === false ? {} : { text: wrap }),
    wrap,
    formula(tex, { block = false } = {}) {
      const e = formula(tex, block, say)
      dress(document.body)
      return e
    },
    warm: loadMath,
  }
}
