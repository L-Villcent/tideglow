// Any element can come out of the light. This finds the parts of ordinary markup, holds them back, and lets them out one by one.
// Nothing is written into the parts themselves: a paused animation keeps them out of sight, so a framework may go on rendering them.
import type { Blob4, Piece, Place, Shape, Stop } from './director';

/** Parts next to each other up to this height go together; higher if there are too many stops */
const STOP = [130, 240, 430] as const;
/** Parts of one stop come this far apart, but all within SPREAD_MS */
const APART_MS = 75;
const SPREAD_MS = 520;
/** Finished, once nothing has changed for this long */
const QUIET_MS = 140;
/** Light waits this long for a picture */
const PICTURE_MS = 1700;
const PICTURE = 'img, picture, video, canvas, svg, iframe';
/** Most shapes of light in one stop; measured again after this long */
const SHAPES = 16;
const LOOK_MS = 90;
/** The tide is a little lower on the right, by this much per pixel; soft edge of the mask */
const SLANT = 0.18;
const EDGE = 60;
/** Held parts wait this much lower than where they belong */
const DROP = 8;
const HIDDEN: Keyframe[] = [{ opacity: 0, translate: `0 ${DROP}px`, offset: 0 }];

interface Part {
  el: HTMLElement;
  /** First and last change */
  at: number;
  last: number;
  /** Paused at its first frame while the part is held; null: it is out */
  a: Animation | null;
}
interface Group extends Stop {
  parts: Part[];
}

export class HtmlPlace implements Place {
  private parts: Part[] = [];
  private groups: Group[] | null = null;
  private groupsFor = '';
  private groupsAt = 0;
  /** Light has their shape, content has not come yet */
  private readonly cut = new Set<Part>();
  private queue: { p: Part; at: number }[] = [];
  private newest = performance.now();
  private over = false;
  private open = false;
  private readonly mo: MutationObserver;
  private readonly was: string;
  private readonly margin: number;

  constructor(
    private readonly el: HTMLElement,
    private readonly find: ((el: HTMLElement) => Iterable<HTMLElement>) | undefined,
    private readonly ended: () => void,
  ) {
    this.was = el.style.cssText;
    this.margin = Number.parseFloat(getComputedStyle(el).marginBottom) || 0;
    this.look();
    // Before the next frame is painted, so nothing new is ever seen before its turn
    this.mo = new MutationObserver((l) => this.look(l));
    this.mo.observe(el, { childList: true, subtree: true, characterData: true });
  }

  /** Nothing more will be added */
  finish(): void {
    this.look(this.mo.takeRecords());
    this.over = true;
    this.groups = null;
  }

  private look(changes: readonly MutationRecord[] = []): void {
    if (this.open) return;
    const now = performance.now();
    const old = this.parts;
    const known = new Map(old.map((p) => [p.el, p]));
    const found = this.find ? [...this.find(this.el)] : partsOf(this.el);
    this.parts = found.map((el, i) => {
      const p = known.get(el);
      if (p) return p;
      this.newest = now;
      // Markup that is written anew on every change: the part that was here before lives on in this one
      const o = old[i];
      if (o && !o.el.isConnected) {
        const held = !!o.a;
        o.a?.cancel();
        return Object.assign(o, { el, a: held ? hold(el) : null });
      }
      return { el, at: now, last: now, a: hold(el) };
    });
    for (const p of old) if (!this.parts.includes(p)) p.a?.cancel(), this.cut.delete(p);
    for (const c of changes) {
      const p = this.parts.find((x) => x.el.contains(c.target));
      if (p) p.last = this.newest = now;
    }
    this.groups = null;
  }

  rect(): DOMRect | null {
    return this.el.isConnected ? this.el.getBoundingClientRect() : null;
  }
  tall(): number {
    const { el } = this;
    const s = getComputedStyle(el);
    const px = (v: string) => Number.parseFloat(v) || 0;
    const top = el.getBoundingClientRect().top;
    const end = px(s.paddingBottom) + px(s.borderBottomWidth);
    // The last margin sticks out of a plain block, as it does without us
    const inside = end > 0 || !/^(block|list-item)$/.test(s.display);
    let h = 0;
    let out = 0;
    if (words(el)) {
      const r = document.createRange();
      r.selectNodeContents(el);
      h = r.getBoundingClientRect().bottom - top;
    }
    for (const e of el.children) {
      const c = getComputedStyle(e);
      if (c.display === 'none' || /absolute|fixed/.test(c.position)) continue;
      const m = px(c.marginBottom);
      const b = e.getBoundingClientRect().bottom - top - this.low(e);
      h = Math.max(h, b + (inside ? m : 0));
      out = inside ? 0 : m;
    }
    if (out > this.margin) el.style.marginBottom = `${out}px`;
    return h + end;
  }
  told(): boolean {
    return this.over;
  }
  whole(): boolean {
    return this.over && performance.now() - this.newest > QUIET_MS;
  }
  size(h: number): void {
    const { style } = this.el;
    style.boxSizing = 'border-box';
    style.overflow = 'visible clip';
    style.flexShrink = '0';
    style.height = `${Math.max(0, Math.round(h * 4) / 4)}px`;
  }

  stops(most: number, told: boolean): readonly Stop[] {
    const now = performance.now();
    const key = `${most}${told}`;
    if (!this.groups || this.groupsFor !== key || now - this.groupsAt > LOOK_MS) {
      this.groups = this.plan(most);
      this.groupsFor = key;
      this.groupsAt = now;
    }
    return this.groups;
  }
  private plan(most: number): Group[] {
    const waiting = new Set(this.queue.map((q) => q.p));
    const list = this.parts.filter((p) => p.a && !waiting.has(p) && !this.cut.has(p) && p.el.isConnected);
    let out: Group[] = [];
    for (const high of STOP) {
      out = [];
      for (const p of list) {
        const q = this.where(p.el);
        const g = out.at(-1);
        // Nothing to see yet, or a rule between two things: goes with what is before it
        if (g && (q.b - q.t < 3 || Math.max(g.b, q.b) - Math.min(g.t, q.t) <= high)) {
          Object.assign(g, { l: Math.min(g.l, q.l), t: Math.min(g.t, q.t), r: Math.max(g.r, q.r), b: Math.max(g.b, q.b), at: Math.min(g.at, p.at), last: Math.max(g.last, p.last) });
          g.parts.push(p);
        } else if (q.b - q.t >= 3) out.push({ ...q, at: p.at, last: p.last, late: false, parts: [p] });
      }
      if (out.length <= most) break;
    }
    return out;
  }

  split(): Piece | null {
    const g = this.groups?.shift();
    if (!g) return null;
    for (const p of g.parts) this.cut.add(p);
    let was: Shape[] = [];
    let at = -1e9;
    let gave = 0;
    return {
      shapes: () => {
        const now = performance.now();
        // Once content is on its way the light stays where it was
        if (!gave && now - at > LOOK_MS) {
          at = now;
          was = this.shapes(g, () => gave);
        }
        return was;
      },
      give: () => {
        gave = performance.now();
        this.release(g);
      },
    };
  }
  give(): void {
    const g = this.groups?.shift();
    if (g) this.release(g);
  }
  private release(g: Group): void {
    const now = performance.now();
    const gap = pace(g);
    g.parts.forEach((p, i) => {
      this.cut.delete(p);
      this.queue.push({ p, at: now + i * gap });
    });
    this.tick();
  }
  tick(): boolean {
    const now = performance.now();
    this.queue = this.queue.filter((q) => {
      if (q.at > now) return true;
      show(q.p);
      return false;
    });
    return this.queue.length > 0;
  }
  free(): null {
    return null;
  }

  upTo(y: number | null): void {
    const { style } = this.el;
    if (y === null) {
      this.open = true;
      this.queue = [];
      for (const p of this.parts) show(p);
    }
    if (y === null || y === -1) return void (style.maskImage = '');
    style.maskImage = `linear-gradient(#000 ${(y - EDGE).toFixed(1)}px,#0000 ${(y + EDGE).toFixed(1)}px)`;
    if (y < -EDGE) return;
    for (const p of this.parts) {
      if (!p.a) continue;
      const q = this.where(p.el);
      if (q.t + q.l * SLANT <= y) show(p);
    }
  }
  done(): void {
    this.mo.disconnect();
    this.el.style.cssText = this.was;
    this.ended();
  }

  // —— shapes of light ——

  private low(e: Element): number {
    return this.parts.some((p) => p.el === e && p.a?.playState === 'paused') ? DROP : 0;
  }
  /** Where something is once it is out, from the top left of the place */
  private where(e: Element, r: Omit<Blob4, 'l' | 't' | 'r' | 'b'> & { left: number; top: number; right: number; bottom: number } = e.getBoundingClientRect()): Blob4 {
    const o = this.el.getBoundingClientRect();
    let y = o.top;
    for (let x: Element | null = e; x && x !== this.el; x = x.parentElement) y += this.low(x);
    return { l: r.left - o.left, t: r.top - y, r: r.right - o.left, b: r.bottom - y };
  }
  /** Cards and pictures are one shape each, and so is every paragraph */
  private shapes(g: Group, gave: () => number): Shape[] {
    const out: Shape[] = [];
    const gap = pace(g);
    g.parts.forEach((p, i) => {
      const wait = i * gap;
      const visit = (e: Element): void => {
        const r = e.getBoundingClientRect();
        if (r.width < 8 || r.height < 6) return;
        const picture = e.matches(PICTURE);
        if (picture ? r.height >= 24 : painted(e)) {
          const rad = Number.parseFloat(getComputedStyle(e).borderTopLeftRadius) || 8;
          const img = e.localName === 'img' ? (e as HTMLImageElement) : null;
          out.push({ ...this.where(e), rad, bar: false, a: 1, wait, ...(img ? { off: () => img.complete || (gave() > 0 && performance.now() - gave() > PICTURE_MS) } : {}) });
        } else if (words(e) || picture || !e.children.length) {
          for (const q of paragraphs(e)) out.push({ ...this.where(e, { left: q.l, top: q.t, right: q.r, bottom: q.b }), rad: 8, bar: false, a: q.size <= 12.5 ? 0.75 : 1, wait });
        } else for (const c of e.children) visit(c);
      };
      visit(p.el);
    });
    return out.slice(0, SHAPES);
  }
}

const pace = (g: Group): number => Math.min(SPREAD_MS / g.parts.length, APART_MS);

function hold(el: HTMLElement): Animation {
  const a = el.animate(HIDDEN, { duration: 460, easing: 'cubic-bezier(.3,.7,.2,1)' });
  a.pause();
  return a;
}
function show(p: Part): void {
  p.a?.play();
  p.a = null;
}

/** The parts of ordinary markup: wrappers that show nothing themselves are opened, everything else is one part */
function partsOf(root: HTMLElement): HTMLElement[] {
  if (words(root)) return [root];
  const out: HTMLElement[] = [];
  const walk = (p: Element): void => {
    for (const e of p.children) {
      if (!(e instanceof HTMLElement) || /^(style|script|template)$/.test(e.localName)) continue;
      const wrapper = /^(div|section|article|main|ul|ol|dl|form)$/.test(e.localName) && !words(e) && e.children.length > 0 && !painted(e) && /^(block|flow-root|contents|grid|flex)$/.test(getComputedStyle(e).display);
      if (wrapper) walk(e);
      else out.push(e);
    }
  };
  walk(root);
  return out;
}

/** Has text of its own, not only in its children */
function words(el: Element): boolean {
  for (const n of el.childNodes) if (n.nodeType === 3 && n.nodeValue!.trim()) return true;
  return false;
}
/** Looks like a card: background, shadow or border */
function painted(el: Element): boolean {
  const s = getComputedStyle(el);
  return !/^(transparent|rgba\(0, 0, 0, 0\))$/.test(s.backgroundColor) || s.backgroundImage !== 'none' || s.boxShadow !== 'none' || Number.parseFloat(s.borderTopWidth) > 0;
}

interface Row extends Blob4 {
  size: number;
}
const join = (a: Row, b: Row): Row => Object.assign(a, { l: Math.min(a.l, b.l), t: Math.min(a.t, b.t), r: Math.max(a.r, b.r), b: Math.max(a.b, b.b), size: Math.max(a.size, b.size) });
/** Where text is: rows first, then rows close to each other as one paragraph */
function paragraphs(root: Element): Row[] {
  const rows: Row[] = [];
  const walk = document.createTreeWalker(root, 4);
  const range = document.createRange();
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    if (!n.nodeValue!.trim()) continue;
    range.selectNodeContents(n);
    const size = Number.parseFloat(getComputedStyle(n.parentElement!).fontSize);
    for (const r of range.getClientRects()) {
      if (r.width < 3 || r.height < 5) continue;
      const mid = (r.top + r.bottom) / 2;
      const q: Row = { l: r.left, t: r.top, r: r.right, b: r.bottom, size };
      const o = rows.find((x) => Math.abs((x.t + x.b) / 2 - mid) < 7 && r.left < x.r + 60 && r.right > x.l - 60);
      if (o) join(o, q);
      else rows.push(q);
    }
  }
  const out: Row[] = [];
  for (const q of rows) {
    const o = out.find((x) => q.t - x.b < Math.max(q.size, x.size) * 0.5 && x.t - q.b < 0 && q.l < x.r && q.r > x.l);
    if (o) join(o, q);
    else out.push({ ...q });
  }
  return out;
}
