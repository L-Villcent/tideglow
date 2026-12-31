// Plain text that comes out of the light while it is being written.
// Light floods the place, then falls line by line, and the words stay where it has fallen.
//
// The text is not touched: letters are hidden and faded in with the CSS Custom Highlight API, so selecting, copying and
// rewriting the markup keep working. Only the height of the element is set meanwhile, so that a chat that sticks to its end
// follows the words on the screen and not the ones that are still hidden.
import type { Blob4 } from './flow';

/** What the light needs to know about the text */
export interface Pen {
  area(): Blob4;
  /** The surface of the tide at eight points from left to right, relative to the page. null: not known yet */
  sea(): number[] | null;
  /** Light cannot be here (any more): go on without it. true: it is back */
  wet(on: boolean): void;
}
interface Line extends Blob4 {
  i0: number;
  i1: number;
  /** Nothing more will be added to it */
  full: boolean;
}
interface Bit {
  /** An element: something that comes out in one piece. It counts as one letter */
  n: Text | Element;
  i: number;
  block: Element;
  ink: Highlight[];
}

const LEVELS = 16;
/** The tide comes in before the first word */
const RISE_MS = 620;
/** Words fade in slowly, over a good part of the line; faster without light */
const FADE_MS = 620;
const PLAIN_FADE_MS = 260;
/** Letters a second. Faster only when a lot is waiting: then all of it is out after about CATCH_UP seconds */
const FAST = 700;
const CATCH_UP = 0.9;
/** Positions are measured only this far ahead */
const AHEAD = 1500;
/** Room for the light under the line that is being written */
const ROOM = 46;
const POINTS = 8;
/** Things that show more than letters: they wait as a whole for their first letter */
const HOLD = 'a, abbr, audio, blockquote, button, canvas, code, details, h1, h2, h3, h4, h5, h6, hr, iframe, img, input, ins, del, s, u, kbd, li, mark, math, picture, pre, progress, select, svg, table, textarea, tr, video, .katex';
/** Formulas: one piece. Their letters are not in the order they are read in, and lines and roots are no letters at all */
const WHOLE = '.katex, [data-tideglow-whole]';
const INKS = 48;

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (x: number) => ((x = clamp(x)), x * x * (3 - 2 * x));

/** One set of highlights for every colour of text: inside a highlight, currentColor is not the colour of the text under it */
const inks = new Map<string, Highlight[]>();
let hidden: Highlight | null = null;
let sheet: HTMLStyleElement | null = null;
let users = 0;
const name = (k: number, i: number) => `tideglow-${k}-${i}`;
function inkOf(color: string): Highlight[] {
  const had = inks.get(color);
  if (had) return had;
  if (inks.size >= INKS) return inks.values().next().value!;
  const ink = [hidden!];
  let css = '';
  for (let i = 1; i <= LEVELS; i++) {
    CSS.highlights.set(name(inks.size, i), (ink[i] = new Highlight()));
    css += `::highlight(${name(inks.size, i)}){color:color-mix(in srgb,${color} ${Math.round(ease(i / LEVELS) * 100)}%,transparent)}`;
  }
  inks.set(color, ink);
  sheet!.append(css);
  return ink;
}
function enter(): void {
  if (users++) return;
  hidden = new Highlight();
  CSS.highlights.set('tideglow-0', hidden);
  sheet = document.createElement('style');
  sheet.textContent = '::highlight(tideglow-0){color:transparent}';
  document.head.append(sheet);
}
function leave(): void {
  if (--users) return;
  CSS.highlights.delete('tideglow-0');
  for (let k = 0; k < inks.size; k++) for (let i = 1; i <= LEVELS; i++) CSS.highlights.delete(name(k, i));
  inks.clear();
  sheet?.remove();
  sheet = hidden = null;
}
/** The next node after everything in this one */
function beyond(walk: TreeWalker, n: Element): Node | null {
  walk.currentNode = n;
  return walk.nextSibling() ?? up(walk);
}
function up(walk: TreeWalker): Node | null {
  while (walk.parentNode()) {
    if (walk.currentNode === walk.root) return null;
    const next = walk.nextSibling();
    if (next) return next;
  }
  return null;
}
export const canWrite = () => typeof Highlight === 'function' && typeof CSS !== 'undefined' && 'highlights' in CSS;

export class Writer implements Pen {
  private bits: Bit[] = [];
  private total = 0;
  private pos = 0;
  private v = 0;
  private t = 0;
  /** When each letter came out; the first one that is still changing */
  private readonly born: number[] = [];
  private tail = 0;
  private lines: Line[] = [];
  /** Letters up to here have been measured */
  private seen = 0;
  private over = false;
  private ended = false;
  private mine: [Highlight, AbstractRange][] = [];
  private holds = new Map<Element, { i: number; a: Animation }>();
  private readonly mo: MutationObserver;
  private readonly ro: ResizeObserver;
  private readonly was: readonly [string, string];
  private width = 0;
  private h = 0;
  private natural = 0;
  private wide = 0;
  /** Letters a second while a lot is waiting */
  private rush = 0;
  /** Top of the page minus top of the element, when lines were measured */
  private base = 0;
  /** The surface, on springs, so it sways like water */
  private readonly sy = new Float64Array(POINTS);
  private readonly sv = new Float64Array(POINTS);
  private afloat = false;

  constructor(
    private readonly el: HTMLElement,
    private readonly page: () => DOMRect,
    private light: boolean,
  ) {
    enter();
    this.was = [el.style.height, el.style.overflow];
    this.width = el.offsetWidth;
    this.mo = new MutationObserver(() => this.read());
    this.mo.observe(el, { childList: true, subtree: true, characterData: true });
    this.ro = new ResizeObserver(() => {
      if (Math.abs(el.offsetWidth - this.width) < 0.5) return;
      this.width = el.offsetWidth;
      this.fresh();
    });
    this.ro.observe(el);
    el.addEventListener('load', this.fresh, true);
    this.read();
  }

  /** Nothing more will be added */
  finish(): void {
    if (this.over || this.ended) return;
    this.over = true;
    this.read();
  }
  /** All letters are out, the last ones may still be fading in */
  get out(): boolean {
    return this.ended || (this.over && this.pos >= this.total);
  }
  get done(): boolean {
    return this.ended;
  }
  wet(on: boolean): void {
    this.light = on;
    this.afloat = false;
  }
  /** Everything there is so far, at once */
  skip(): void {
    this.pos = this.total;
    this.born.length = Math.min(this.born.length, this.total);
    while (this.born.length < this.total) this.born.push(-1e6);
    this.tail = this.total;
    for (const { a } of this.holds.values()) a.finish();
    this.paint();
  }
  /** Everything is shown, nothing is left behind */
  stop(): void {
    if (this.ended) return;
    this.ended = true;
    [this.el.style.height, this.el.style.overflow] = this.was;
    if (!this.el.getAttribute('style')) this.el.removeAttribute('style');
    this.mo.disconnect();
    this.ro.disconnect();
    this.el.removeEventListener('load', this.fresh, true);
    this.wash();
    for (const { a } of this.holds.values()) if (a.playState === 'paused') a.play();
    this.holds.clear();
    leave();
  }

  area(): Blob4 {
    const P = this.page();
    const r = this.el.getBoundingClientRect();
    return { l: r.left - P.left, t: r.top - P.top, r: r.right - P.left, b: r.bottom - P.top };
  }
  sea(): number[] | null {
    if (!this.afloat) return null;
    const { dy } = this;
    return [...this.sy].map((y) => y + dy);
  }

  // —— the text ——

  private readonly fresh = (): void => {
    this.lines = [];
    this.seen = 0;
    this.natural = 0;
    this.read();
  };

  private read(): void {
    if (this.ended) return;
    const { el } = this;
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    const about = new Map<Element, { block: Element; ink: Highlight[] }>();
    const held = new Map<Element, number>();
    this.bits = [];
    let i = 0;
    const of = (p: Element) => {
      let a = about.get(p);
      if (!a) {
        const css = getComputedStyle(p);
        let block: Element = p;
        for (let d = css.display; block !== el && d === 'inline'; d = getComputedStyle(block).display) block = block.parentElement!;
        about.set(p, (a = { block, ink: inkOf(css.color) }));
      }
      return a;
    };
    for (let n = walk.nextNode(); n; ) {
      if (n instanceof Element) {
        if (n.matches(WHOLE)) {
          held.set(n, i);
          this.bits.push({ n, i, ...of(n.parentElement!) });
          i++;
          n = beyond(walk, n);
          continue;
        }
        if (n.matches(HOLD)) held.set(n, i);
      } else if ((n as Text).data.trim()) {
        this.bits.push({ n: n as Text, i, ...of(n.parentElement!) });
        i += (n as Text).data.length;
      }
      n = walk.nextNode();
    }
    this.total = i;
    // Markup that is read anew can get shorter: two asterisks become bold text
    if (this.pos > i) this.pos = i;
    if (this.born.length > i) this.born.length = i;
    if (this.tail > i) this.tail = i;
    if (this.seen > i) this.seen = i;
    for (const e of this.holds.keys()) if (!held.has(e)) this.holds.delete(e);
    for (const [e, at] of held) {
      const h = this.holds.get(e);
      if (h) {
        h.i = at;
        continue;
      }
      const a = e.animate([{ opacity: 0, offset: 0 }], { duration: this.fade, easing: 'ease-in-out' });
      a.pause();
      // Written again: it goes on where it was. play() would start from the beginning if it is at its end already
      const b = this.born[at];
      if (b !== undefined && b <= this.t) {
        if (this.t - b >= this.fade) a.finish();
        else (a.currentTime = this.t - b), a.play();
      }
      this.holds.set(e, { i: at, a });
    }
    if (document.visibilityState === 'hidden') this.skip();
    this.measure();
    this.paint();
    this.grow(0);
  }
  private get fade(): number {
    return this.light ? FADE_MS : PLAIN_FADE_MS;
  }

  /** Letters → lines. Lines that are out already stay as they are */
  private measure(): void {
    const P = this.page();
    const { dy } = this;
    this.base = P.top - this.el.getBoundingClientRect().top;
    this.lines = this.lines.filter((l) => l.i1 <= this.pos - 40).slice(-3);
    if (dy) for (const l of this.lines) (l.t += dy), (l.b += dy);
    const from = this.lines.at(-1)?.i1 ?? Math.max(0, Math.floor(this.pos) - 200);
    const to = this.pos + AHEAD;
    const r = document.createRange();
    let cur: Line | null = null;
    let block: Element | null = null;
    this.seen = this.total;
    for (let k = this.find(from); k < this.bits.length; k++) {
      const x = this.bits[k]!;
      if (x.i > to) {
        this.seen = x.i;
        break;
      }
      const { n } = x;
      const len = n instanceof Element ? 1 : n.data.length;
      for (let o = Math.max(0, from - x.i); o < len; o++) {
        if (!(n instanceof Element)) r.setStart(n, o), r.setEnd(n, o + 1);
        const q = n instanceof Element ? n.getBoundingClientRect() : r.getClientRects()[0];
        if (!q?.width) continue;
        const g = { l: q.left - P.left, t: q.top - P.top, r: q.right - P.left, b: q.bottom - P.top };
        if (cur && block === x.block && Math.abs(g.t + g.b - cur.t - cur.b) < 18) Object.assign(cur, { l: Math.min(cur.l, g.l), r: Math.max(cur.r, g.r), t: Math.min(cur.t, g.t), b: Math.max(cur.b, g.b), i1: x.i + o + 1 });
        else {
          if (cur) cur.full = true;
          cur = { ...g, i0: x.i + o, i1: x.i + o + 1, full: false };
          this.lines.push(cur);
          block = x.block;
        }
      }
    }
    if (cur) cur.full = this.over || this.seen < this.total;
  }
  /** How far the chat has scrolled since lines were measured */
  private get dy(): number {
    return this.base - (this.page().top - this.el.getBoundingClientRect().top);
  }
  /** The piece of text that holds this letter */
  private find(i: number): number {
    let a = 0;
    let b = this.bits.length - 1;
    while (a < b) {
      const m = (a + b + 1) >> 1;
      if (this.bits[m]!.i <= i) a = m;
      else b = m - 1;
    }
    return a;
  }

  /** The element is only as high as what is out */
  private grow(s: number): void {
    const { el } = this;
    const { style } = el;
    if (this.out) {
      if (!this.natural) {
        // Without our height, margins may stick out at the end: what counts is where things below will be.
        // Shorter for a moment, the chat may scroll: put it back
        const after = () => (el.nextElementSibling?.getBoundingClientRect().top ?? el.parentElement?.getBoundingClientRect().bottom ?? 0) - el.getBoundingClientRect().top;
        const chat: [Element, number][] = [];
        for (let e = el.parentElement; e; e = e.parentElement) if (e.scrollTop > 0) chat.push([e, e.scrollTop]);
        const now = after();
        const h = style.height;
        [style.height, style.overflow] = this.was;
        const plain = el.offsetHeight;
        const more = after() - now + (Number.parseFloat(h) || 0) - plain;
        this.natural = plain + (more > 0 && more < 60 ? more : 0);
        style.overflow = 'visible clip';
        style.height = h;
        for (const [e, y] of chat) if (e.scrollTop !== y) e.scrollTop = y;
      }
    }
    const at = this.lines.find((l) => l.i1 > this.pos) ?? this.lines.at(-1);
    let to = this.out ? this.natural : at ? at.b + this.base + 5 + (this.light ? ROOM : 0) : 0;
    // Everything is out, also a picture after the last word
    if (!this.out && this.pos >= this.total && this.t >= RISE_MS) to = Math.max(to, el.scrollHeight);
    if (this.out) this.h += (to - this.h) * (1 - Math.exp(-s * 13));
    else if (to > this.h) this.h = this.h ? this.h + (to - this.h) * (1 - Math.exp(-s * 13)) : Math.min(to, at ? at.b + this.base : 0);
    style.overflow = 'visible clip';
    style.height = `${this.h.toFixed(2)}px`;
  }

  // —— every frame ——

  step(ms: number): void {
    if (this.ended) return;
    this.t += ms;
    const s = ms / 1000;
    const lim = this.light && this.t < RISE_MS ? 0 : this.total;
    if (this.seen < this.total && this.pos > this.seen - AHEAD / 3) this.measure();
    const left = lim - this.pos;
    this.rush = left < 150 ? 0 : Math.max(this.rush, left / CATCH_UP);
    const want = left > 0 ? clamp(left / 0.5, 16, Math.max(FAST, this.rush)) : 0;
    this.v += (want - this.v) * (1 - Math.exp(-s * (want > this.v ? 7 : 12)));
    this.pos = Math.max(this.pos, Math.min(lim, this.pos + this.v * s));
    if (this.over && this.total - this.pos < 0.5 && lim === this.total) this.pos = this.total;
    const cur = this.lines.find((l) => l.i1 > this.pos) ?? this.lines.at(-1) ?? null;
    // Fast: whole lines at once, a little later towards the end
    this.wide += (ease((this.v - 80) / 130) - this.wide) * (1 - Math.exp(-s * 8));
    while (this.born.length < Math.floor(this.pos)) this.born.push(this.t);
    if (this.wide > 0.6 && cur) {
      const e = Math.min(cur.i1, lim);
      for (let i = this.born.length; i < e; i++) this.born.push(this.t + ((i - cur.i0) / Math.max(cur.i1 - cur.i0, 1)) * 150);
    }
    for (const { i, a } of this.holds.values()) if (a.playState === 'paused' && (i < this.born.length || (i >= this.total && this.pos >= this.total && this.t >= RISE_MS))) a.play();
    while (this.tail < this.born.length && this.t - this.born[this.tail]! > this.fade) this.tail++;
    this.grow(s);
    if (cur && this.light) this.float(cur, s);
    this.paint();
    if (this.out && this.tail >= this.total && Math.abs(this.h - this.natural) < 0.3) this.stop();
  }

  /** The surface is under the words that are out and over those that are not */
  private float(cur: Line, s: number): void {
    const w = this.width;
    const l = this.el.getBoundingClientRect().left - this.page().left;
    const frac = clamp((this.pos - cur.i0) / (cur.i1 - cur.i0));
    const at = mix(cur.l, cur.r, frac);
    const end = cur.full && frac >= 1;
    const h = cur.b - cur.t + 7;
    const n = Math.ceil(s / 0.008);
    for (let k = 0; k < POINTS; k++) {
      const x = l + (w * k) / (POINTS - 1);
      // The front is wide: the surface leans over a third of the line
      const slope = end ? 1 : frac > 0 ? ease((at - x) / (w * 0.34) + 0.5) : 0;
      const to = cur.t - 3 + h * mix(slope, frac, this.wide);
      if (!this.afloat) this.sy[k] = to;
      for (let i = 0; i < n; i++) {
        this.sv[k]! += ((to - this.sy[k]!) * 62 - this.sv[k]! * 11.5) * (s / n);
        this.sy[k]! += this.sv[k]! * (s / n);
      }
    }
    this.afloat = true;
  }

  private wash(): void {
    for (const [h, r] of this.mine) h.delete(r);
    this.mine = [];
  }
  private paint(): void {
    this.wash();
    const put = (q: number, a: number, b: number): void => {
      if (b <= a) return;
      for (let k = this.find(a); k < this.bits.length; k++) {
        const x = this.bits[k]!;
        if (x.i >= b) break;
        // Fades by itself, see holds
        if (x.n instanceof Element) continue;
        const end = Math.min(b - x.i, x.n.data.length);
        const start = Math.max(0, a - x.i);
        if (end <= start) continue;
        const r = new StaticRange({ startContainer: x.n, startOffset: start, endContainer: x.n, endOffset: end });
        x.ink[q]!.add(r);
        this.mine.push([x.ink[q]!, r]);
      }
    };
    const n = Math.min(this.born.length, this.total);
    let from = this.tail;
    let was = -1;
    for (let i = this.tail; i < n; i++) {
      const age = this.t - this.born[i]!;
      const q = age <= 0 ? 0 : Math.max(1, Math.ceil(clamp(age / this.fade) * LEVELS));
      if (q === was) continue;
      if (was >= 0) put(was, from, i);
      from = i;
      was = q;
    }
    if (was >= 0) put(was, from, n);
    put(0, n, this.total);
  }
}
