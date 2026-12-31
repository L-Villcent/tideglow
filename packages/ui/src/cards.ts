// Cards that are drawn over their place in the frame, because a frame runs no scripts of its own and a map or a formula needs them.
// The frame keeps an empty place of the right height; the card lies on top of it, in the same element, so both scroll together.
// `createMaps()` of @tideglow/map and `createMath()` of @tideglow/math each make one kind. Nothing in here knows about maps or formulas.
import type { Picture, PictureAsk } from './pictures'
import type { Side, Vars } from './theme'

/** Where light may go, from the top left of the place */
export interface CardShape {
  l: number
  t: number
  r: number
  b: number
  rad: number
  /** A picture or a map: light waits until it is there */
  full?: boolean
}
/** What the light asks: in the frame there are only shadows of the parts, marked [data-tg-part] */
export interface Outside {
  play(shadow: Element): void
  lit(shadow: Element): CardShape[] | null
  hide(on: boolean): void
}
export interface CardsPort {
  /** Holds the frame and the cards. Positioned, inside a shadow root */
  readonly part: HTMLElement
  readonly frame: HTMLIFrameElement
  readonly doc: Document
  readonly locale: string
  readonly motion: boolean
  /** Written since the page was opened, not brought back from somewhere */
  readonly fresh: boolean
  /** As long as the page is open: which day was chosen, and the like. Every kind of cards has its own */
  readonly kept: Record<string, unknown>
  look(): { side: Side; vars: Vars }
  picture(ask: PictureAsk): Promise<{ src: string; credit?: Picture['credit'] } | null>
  open(url: string): void
}
export interface CardLayer extends Outside {
  /** The frame was drawn again (before the paint) */
  sync(): void
  /** The frame has loaded again, somewhere else in the page */
  move(port: CardsPort): void
  look(): void
  /** Everything is out of the light */
  free(): void
  dispose(): void
}
export interface Cards {
  /** Finds the places in a frame */
  readonly places: string
  /** held: comes out of the light, show nothing yet */
  open(port: CardsPort, held: boolean): CardLayer | Promise<CardLayer>
  /** Puts right what models often write wrongly for these cards, before the code is read. While it is being written, what was given
   *  back before must not change any more, only go on */
  fix?(code: string): string
  /** Goes around what puts Markdown on the page, for things in the text that belong to these cards: formulas */
  text?(put: PutText): PutText
}
/** Puts Markdown on the page. writing: more of it will come. Returns 'held' if something at its end is not shown yet for that reason; then it is
 *  called once more when the text is complete */
export type PutText = (el: HTMLElement, markdown: string, writing: boolean) => unknown
