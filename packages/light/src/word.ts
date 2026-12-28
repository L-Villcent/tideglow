// The words of the hint ("Thinking"). They change letter by letter, as animations that need no script.
// When the answer comes, a copy of them stays until light has reached it.
import { motionOn } from './page';

/** Per letter going, pause, per letter coming */
const OUT = 42;
const GAP = 50;
const IN = 62;
const EASE = 'cubic-bezier(.45,0,.55,1)';

const letter = (tag: string, css: string, text = ''): HTMLElement => {
  const e = document.createElement(tag);
  e.style.cssText = css;
  e.textContent = text;
  return e;
};
const spell = (t: string): HTMLElement[] => [...t].map((c) => letter('i', 'display:inline-block;font-style:normal;white-space:pre', c));

/** The words stay this long at least when light is there already, or the place is empty before the text comes */
const STAY_MS = 340;

/** The words are done: a copy stays where they were until light reaches it, and dissolves there. The page may use their place at once */
export class Farewell {
  private readonly e = document.createElement('div');
  private readonly t0 = performance.now();
  private going = false;
  readonly x: number;
  readonly y: number;
  constructor(el: HTMLElement) {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    this.x = r.left + r.width / 2;
    this.y = r.bottom;
    this.e.textContent = el.textContent;
    this.e.setAttribute('aria-hidden', 'true');
    this.e.style.cssText = `position:fixed;left:${r.left}px;top:${r.top}px;height:${r.height}px;line-height:${r.height}px;margin:0;white-space:pre;pointer-events:none;color:${s.color};font:${s.font};letter-spacing:${s.letterSpacing}`;
    this.e.style.lineHeight = `${r.height}px`;
    document.body.append(this.e);
  }
  /** true: gone */
  step(reached: boolean, most: number): boolean {
    const t = performance.now() - this.t0;
    if (!this.going && ((reached && t > STAY_MS) || t > most)) {
      this.going = true;
      if (typeof this.e.animate !== 'function') this.cut();
      else this.e.animate([{ opacity: 1, filter: 'blur(0)', transform: 'none' }, { opacity: 0, filter: 'blur(5px)', transform: 'translateY(-4px)' }], { duration: 260, easing: 'ease-in-out', fill: 'forwards' }).onfinish = () => this.cut();
    }
    return !this.e.isConnected;
  }
  cut(): void {
    this.e.remove();
  }
}

export class HintWord {
  private text = '';
  private timers: ReturnType<typeof setTimeout>[] = [];

  constructor(
    readonly el: HTMLElement,
    /** Colour of a letter that has just been written */
    private readonly ink: string,
  ) {}

  turn(text: string): void {
    const { el } = this;
    const old = this.text;
    if (text === old) return;
    this.cut();
    this.text = text;
    if (!motionOn() || typeof el.animate !== 'function') return void (el.textContent = text);
    const quick = (n: number) => Math.min(1, 8 / n);
    if (!old) {
      // All of it at once, softly
      const next = spell(text);
      el.replaceChildren(...next);
      next.forEach((e, i) => e.animate([{ opacity: 0, filter: 'blur(4px)', transform: 'translateY(4px)' }, { opacity: 1, filter: 'blur(0)', transform: 'none' }], { duration: 560, delay: i * Math.min(45, 360 / next.length), fill: 'backwards', easing: 'cubic-bezier(.2,.7,.3,1)' }));
      return this.after(1000, () => (el.textContent = text));
    }
    const come = () => {
      const w0 = old ? el.offsetWidth : 0;
      const next = spell(text);
      el.replaceChildren(...next);
      const step = IN * quick(next.length);
      const ink = `color-mix(in oklab, ${this.ink} 70%, currentColor)`;
      next.forEach((e, i) => {
        e.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 95, delay: i * step, fill: 'backwards' });
        e.animate([{ color: ink }, { color: 'currentColor' }], { duration: 900, delay: i * step + 200, fill: 'backwards', easing: EASE });
      });
      const w1 = el.offsetWidth;
      if (old && w0 !== w1) el.animate([{ width: `${w0}px` }, { width: `${w1}px` }], { duration: Math.max(next.length * step, 160), easing: EASE });
      this.after(next.length * step + 1200, () => (el.textContent = text));
    };
    const had = spell(old);
    el.replaceChildren(...had);
    const out = OUT * quick(had.length);
    had.forEach((e, i) => e.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 60, delay: (had.length - 1 - i) * out, fill: 'forwards' }));
    this.after(had.length * out + GAP, come);
  }

  private after(ms: number, f: () => void): void {
    this.timers.push(setTimeout(f, ms));
  }

  /** Stop changing */
  cut(): void {
    for (const t of this.timers.splice(0)) clearTimeout(t);
    if (this.el.getAnimations?.().length) for (const a of this.el.getAnimations({ subtree: true })) a.cancel();
  }
}
