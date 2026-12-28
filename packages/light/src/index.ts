import { HtmlPlace } from './html';
import { Stage, type LightSettings, type StageOptions } from './stage';

export type { Blob4, Lights, Piece, Place, Shape, Show, Stop, Waiting, Way as Entrance } from './director';
export type { Colors, LightSettings, Look, StageOptions as LightOptions, Strength } from './stage';

export interface Reveal {
  /** Nothing more will be added. Light waits for this before it goes home */
  done(): void;
  /** Show everything now */
  cancel(): void;
  /** What follows may appear: light has let go of the last part */
  readonly finished: Promise<void>;
}
export interface Writing {
  /** The text is complete. more: something else will come out of the light right after it, so it does not go home */
  done(more?: boolean): void;
  /** Show everything now */
  cancel(): void;
  /** All words are out: what follows may appear */
  readonly finished: Promise<void>;
}
export interface RevealOptions {
  /** The parts to show one after another. Default: found in the markup */
  parts?: (el: HTMLElement) => Iterable<HTMLElement>;
}

export interface Light {
  /** The light is on */
  readonly active: boolean;
  /** Light spreads through the composer. from: the button that was pressed */
  on(from?: Element | null): void;
  /** Light draws back */
  off(to?: Element | null): void;
  /** The line that says work is going on. el holds only these words, and we fill it; call again when they change, null when the line goes */
  hint(el: HTMLElement | null, text?: string): void;
  /** The content of el comes out of the light: what is there now, and what is added until done() */
  reveal(el: HTMLElement, options?: RevealOptions): Reveal;
  /** The text of el comes out of the light while it is being written. Call it when the text starts, el may still be empty.
   *  Ends the hint. For cards, pictures and other components use reveal() */
  write(el: HTMLElement): Writing;
  /** Change settings at any time */
  set(settings: LightSettings): void;
  /** For components that hold their content back themselves (see Place) */
  readonly lights: Stage['lights'];
  dispose(): void;
}

/** One light per composer. Works without WebGL and with reduced motion, too: then content simply appears */
export function createLight(options: StageOptions): Light {
  const stage = new Stage(options);
  return {
    get active() {
      return stage.on;
    },
    on: (from) => stage.toggle(true, from),
    off: (to) => stage.toggle(false, to),
    hint: (el, text) => stage.hint(el, text),
    set: (s) => stage.update(s),
    lights: stage.lights,
    dispose: () => stage.dispose(),
    write(el) {
      const w = stage.write(el);
      let end!: () => void;
      const finished = w?.finished ?? new Promise<void>((r) => (end = r));
      return { finished, done: (more = false) => (w ? w.done(!more) : end()), cancel: () => (w ? w.stop() : end()) };
    },
    reveal(el, { parts } = {}) {
      let end!: () => void;
      const finished = new Promise<void>((r) => (end = r));
      const place = new HtmlPlace(el, parts, end);
      const show = stage.lights.open(place);
      if (!show) {
        place.upTo(null);
        place.done();
        return { done() {}, cancel() {}, finished };
      }
      // Text below may go on a little before light is all the way home
      const watch = () => (show.tail ? end() : requestAnimationFrame(watch));
      return {
        finished,
        cancel: () => show.cancel(),
        done() {
          place.finish();
          watch();
        },
      };
    },
  };
}
