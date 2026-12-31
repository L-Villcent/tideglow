// While a block comes out of the light, what is drawn is held back; light makes room, and there things rise by themselves.
// Everything has an entrance of its own already (tg-in and others in kit/parts.css, more of them while data-grow is set). Nothing new is added here:
// new animations are stopped at their first frame, where nothing can be seen yet, and go on when it is their turn. Things without one (a heading,
// a sentence) get one, held the same way.
import type { Piece, Shape, Stop } from '../../light/src/director';
import type { Blob4 } from '../../light/src/director';
import type { Outside } from './cards';
import { STRIP } from './flow';

/** What comes out together */
const PIECE = '.tg-day, .tg-op, .tg-stat, .tg-card, .tg-cmp-x, .tg-q, .tg-qz, .tg-plan-r, .tg-ch, .tg-sw, .tg-steps li, .tg-tl > li, .tg-list > li, [data-tg-slot], [data-tg-part]';
/** What may stand side by side */
const COLUMN = '.tg-day, .tg-op, .tg-stat, .tg-card, .tg-sw-c, .tg-cmp-x, .tg-as[data-kind="pic"] > *, .tg-grid > *, .tg-pc > *';
/** Not looked into any further */
const WHOLE = new Set(['svg', 'canvas', 'img', 'button', 'input', 'textarea', 'select', 'video']);
/** How high a part may be. Columns come one by one and may be higher; something as wide as the page comes line by line instead. Neighbours up to STOP
 * together make one stop; with too many stops the limit goes up */
const TALL = 300;
const TALL_COLUMN = 680;
const STOP = [130, 240, 430] as const;
/** The things of one stop are out within this time, with at most this much between two */
const SPREAD_MS = 520;
const APART_MS = 75;
/** Pictures and drawings get a light of their own */
const SLOT = '[data-tg-slot]';
/** Words that stand in for a card which is there, and the shadows of its parts */
const SPARE = '.tg-map[data-on] > .tg-map-t, .tg-sum[data-on] > .tg-sum-t, [data-tg-part]';
const CLEAR = { backgroundColor: 'transparent', color: 'transparent' };
/** Light waits this long for a picture that has not loaded */
const PIC_MS = 1700;
const PIC = '[data-tg-slot], .tg-art, .tg-ch-p, .tg-sw-c, svg, canvas, img';
const PIC_H = 44;
/** Small and scattered text: its light is thin bars */
const CHART = '.tg-ch, .tg-plan-x';
/** Lines lower than this get light only as wide as their words */
const ROW_H = 46;
/** Frames lower than this are one band */
const BAND_H = 60;
/** Rows without a ground of their own: leave a gap, so they read as separate */
const INSET = 4;
/** At most this many shapes per stop, and how often they are measured again */
const SHAPES = 16;
const LOOK_MS = 90;
/** The tide falls at a slant: right a little later than left (one pixel to the right counts as this much further down) */
const SLANT = 0.18;
/** Soft edge of the mask */
const EDGE = 60;

interface Item {
  a: Animation;
  el: Element;
  /** How much lower than its place it is held */
  dy: number;
  /** When it was stopped */
  at: number;
  /** Distance from the top of the place, once measured */
  y: number;
}
interface Group extends Stop {
  items: Item[];
  /** The parts these belong to (or the thing itself) */
  homes: Set<Element>;
}

export class Reveal {
  private items: Item[] = [];
  /** Things without an animation of their own that got one here */
  private veils = new Map<Element, Item>();
  /** Frames with a ground whose content is animated while they are not (the strip of a switch, a card around a chart): they come with the first thing inside */
  private readonly frames = new Map<Element, Animation>();
  private readonly met = new WeakSet<Animation>();
  /** Has an animation of its own */
  private readonly own = new Set<Element>();
  /** Has come out */
  private readonly out = new WeakSet<Element>();
  /** When the latest one was stopped */
  private newest = 0;
  private queue: { x: Item; at: number }[] = [];
  private groups: Group[] | null = null;
  private groupsAt = 0;
  /** Light has their shape already, the content is not out yet */
  private readonly cuts = new Set<Group>();
  /** Places of pictures: when light left them, and which are hiding their ground */
  private readonly gave = new WeakMap<Element, number>();
  private readonly tiles = new Map<Element, Animation>();
  private groupsFor = '';
  private frame: HTMLIFrameElement | null = null;
  private doc: Document | null = null;
  private open = false;
  private hid = true;
  private tall = 0;
  private room: Blob4 | null = null;
  private roomAt = 0;
  /** Cards drawn over the frame, if there are any */
  outside: Outside | null = null;

  constructor(private readonly box: HTMLElement) {}

  /** Nothing is shown yet */
  get dark(): boolean {
    return this.hid;
  }

  /** The frame exists: do not show it yet */
  hook(f: HTMLIFrameElement): void {
    this.frame = f;
    if (this.hid) f.style.opacity = '0';
  }

  /** The picture has changed (before the paint): hold what is new */
  hold(doc: Document): void {
    this.doc = doc;
    if (this.open) return;
    const now = performance.now();
    for (const a of doc.getAnimations()) {
      if (this.met.has(a) || !('animationName' in a) || !String(a.animationName).startsWith('tg-')) continue;
      this.met.add(a);
      const el = (a.effect as KeyframeEffect | null)?.target;
      // Something that is out moved again (a number changed): its own business
      if (!el || this.out.has(el)) continue;
      // A switch that is out got one more option: goes along with it, or the strip would stand empty
      const strip = el.closest(STRIP);
      if (strip && this.out.has(strip)) {
        this.out.add(el);
        continue;
      }
      a.pause();
      a.currentTime = 0;
      this.own.add(el);
      this.newest = now;
      this.items.push({ a, el, dy: drop(a), at: now, y: NaN });
    }
    this.veil(doc, now);
    this.groups = null;
    this.roomAt = 0;
  }

  /** Hold what has no animation, from the outside in; something without any animation inside counts as one thing */
  private veil(doc: Document, now: number): void {
    const root = doc.getElementById('ob-root');
    if (!root) return;
    const held = new Set<Element>();
    const over = new Set<Element>();
    for (const x of this.items) if (!this.veils.has(x.el)) held.add(x.el);
    for (const el of this.own) {
      if (!el.isConnected) this.own.delete(el);
      else for (let e = el.parentElement; e && e !== root && !over.has(e); e = e.parentElement) over.add(e);
    }
    const kept = new Map<Element, Item>();
    const framed = new Set<Element>();
    const walk = (p: Element): void => {
      for (const el of p.children) {
        if (held.has(el) || el.matches(SPARE)) continue;
        const leaf = WHOLE.has(el.localName);
        // Out already: only what was added later is held. Bold words and code in a sentence go with the sentence
        if (this.out.has(el) || (over.has(el) && !leaf)) {
          if (!this.out.has(el) && (this.frames.has(el) || inked(el))) {
            framed.add(el);
            if (!this.frames.has(el)) this.frames.set(el, still(el, [{ opacity: 0 }, { opacity: 1 }]));
          }
          if (!leaf && !words(el)) walk(el);
          continue;
        }
        // Empty ones (a line, a patch of colour) only if they can be seen
        if (over.has(el) || (!el.childNodes.length && !leaf && !inked(el))) continue;
        let x = this.veils.get(el);
        if (!x) {
          x = { a: still(el, [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }]), el, dy: 8, at: now, y: NaN };
          this.items.push(x);
          this.newest = now;
        }
        kept.set(el, x);
      }
    };
    walk(root);
    for (const [el, x] of this.veils) if (!kept.has(el)) x.a.cancel();
    for (const [el, a] of this.frames) if (!framed.has(el)) a.cancel(), this.frames.delete(el);
    this.items = this.items.filter((x) => x.el.isConnected && (!this.veils.has(x.el) || kept.has(x.el) || held.has(x.el)));
    this.veils = kept;
  }

  private play(x: Item): void {
    for (const [el, a] of this.frames) {
      if (!el.contains(x.el)) continue;
      a.play();
      this.frames.delete(el);
      this.out.add(el);
    }
    x.a.play();
    if (x.el.matches('[data-tg-part]')) this.outside?.play(x.el);
    this.veils.delete(x.el);
    this.mark(x.el);
  }
  private mark(el: Element): void {
    this.out.add(el);
    const held = new Set(this.items.map((x) => x.el));
    for (const e of el.querySelectorAll('*')) if (!held.has(e)) this.out.add(e);
  }

  // —— stop by stop ——

  /** What is still held, as stops in order. most: more than this and neighbours are joined; told: all has been written */
  stops(most: number, told: boolean): readonly Stop[] {
    const now = performance.now();
    const k = `${most}${told}`;
    if (!this.groups || this.groupsFor !== k || now - this.groupsAt > 90) {
      this.groups = this.plan(most);
      // A footer that was there from the start: what comes before it is still being written
      if (!told) while (this.groups.length && this.groups.at(-1)!.last < this.newest) this.groups.pop();
      this.groupsFor = k;
      this.groupsAt = now;
    }
    return this.groups;
  }

  private plan(most: number): Group[] {
    const f = this.frame;
    const root = this.doc?.getElementById('ob-root');
    if (!f?.isConnected || !root) return [];
    const wait = new Set(this.queue.map((q) => q.x));
    for (const g of this.cuts) for (const x of g.items) wait.add(x);
    const items = this.items.filter((x) => x.el.isConnected && !wait.has(x));
    items.sort((a, b) => (a.el === b.el ? 0 : a.el.compareDocumentPosition(b.el) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
    const rects = new Map<Element, DOMRect>();
    const rect = (e: Element) => rects.get(e) ?? (rects.set(e, e.getBoundingClientRect()), rects.get(e)!);
    const wide = root.clientWidth * 0.62;
    const fits = (r: DOMRect) => r.height <= (r.width < wide ? TALL_COLUMN : TALL);
    /** Which part it belongs to: the outermost one that is not too high and not out yet */
    const home = (el: Element): [Element, boolean] => {
      let r = el;
      let late = false;
      for (let e: Element | null = el; e && e !== root; e = e.parentElement) {
        if (!e.matches(PIECE) || !fits(rect(e))) continue;
        if (this.out.has(e)) late = true;
        else r = e;
      }
      return [r, late];
    };
    // Light has the shape of that part and a few more words arrived: they go with it
    for (let i = items.length - 1; i >= 0 && this.cuts.size; i--) {
      const [e] = home(items[i]!.el);
      const g = [...this.cuts].find((c) => c.homes.has(e));
      if (g) g.items.push(...items.splice(i, 1));
    }
    const dx = f.offsetLeft;
    const dy = f.offsetTop;
    const lift = this.lifts();
    let out: Group[] = [];
    for (const high of STOP) {
      out = [];
      let early: Item[] = [];
      for (const x of items) {
        const [of, late] = home(x.el);
        const r = rect(of);
        // Very high, or without a size yet: goes with the first thing inside
        if (!fits(r) || r.width < 3 || r.height < 3) {
          const last = out.at(-1);
          if (fits(r) && last) last.items.push(x), last.homes.add(of);
          else early.push(x);
          continue;
        }
        const y = dy - lift(of);
        const q = { l: r.left + dx, t: r.top + y, r: r.right + dx, b: r.bottom + y };
        const g = out.at(-1);
        const u = g && { l: Math.min(g.l, q.l), t: Math.min(g.t, q.t), r: Math.max(g.r, q.r), b: Math.max(g.b, q.b) };
        const inside = g && q.l >= g.l - 3 && q.r <= g.r + 3 && q.t >= g.t - 3 && q.b <= g.b + 3;
        if (g && u && !early.length && late === g.late && (inside || u.b - u.t <= high)) {
          Object.assign(g, u);
          g.items.push(x);
          g.homes.add(of);
          g.at = Math.min(g.at, x.at);
          g.last = Math.max(g.last, x.at);
        } else out.push({ ...q, at: x.at, last: x.at, late, homes: new Set([...early.map((e) => e.el), of]), items: [...early.splice(0), x] });
      }
      const last = out.at(-1);
      if (last) for (const x of early) last.items.push(x), last.homes.add(x.el);
      else if (early.length) {
        const r = rect(early[0]!.el);
        out.push({ l: r.left + dx, t: r.top + dy, r: r.right + dx, b: r.bottom + dy, at: early[0]!.at, last: early.at(-1)!.at, late: false, homes: new Set(early.map((x) => x.el)), items: early });
      }
      if (out.length <= most) break;
    }
    return out;
  }

  /** The first stop: light takes its shape, the content waits for give() */
  split(): Piece | null {
    const g = this.groups?.shift();
    if (!g) return null;
    this.cuts.add(g);
    for (const el of g.homes) for (const e of slots(el)) this.tile(e, false);
    let was: Shape[] = [];
    let at = -1e9;
    return {
      shapes: () => {
        const now = performance.now();
        // Settled once it is given: things inside are moving, do not measure them
        if (this.cuts.has(g) && now - at > LOOK_MS) {
          at = now;
          was = this.shapes(g);
        }
        return was;
      },
      give: () => void (this.cuts.delete(g) && this.release(g)),
    };
  }

  /** How much lower than its place something is held (an entrance at its first frame) */
  private lifts(): (el: Element | null) => number {
    const low = new Map(this.items.filter((x) => x.dy).map((x) => [x.el, x.dy]));
    const lift = (el: Element | null): number => (el ? (low.get(el) ?? 0) + lift(el.parentElement) : 0);
    return lift;
  }

  /** Places of pictures: no grey ground while light is there. Light leaves when the picture is in, or after a while. Says whether it may */
  private bare(el: Element): boolean {
    const g = this.gave.get(el);
    if (el.querySelector('img') || el.parentElement?.closest('[data-miss]') || (g && performance.now() - g > PIC_MS)) {
      this.tile(el, true);
      return true;
    }
    return false;
  }
  /** Waited long enough */
  private late(el: Element): boolean {
    const g = this.gave.get(el);
    return !!g && performance.now() - g > PIC_MS;
  }
  private tile(el: Element, show: boolean): void {
    const was = this.tiles.get(el);
    if (show === !was) return;
    if (!show) return void this.tiles.set(el, el.animate([CLEAR, CLEAR], { duration: 1, fill: 'forwards' }));
    this.tiles.delete(el);
    // The picture is fading in: give the ground back when it covers it
    if (el.querySelector('img')) return void setTimeout(() => was?.cancel(), 800);
    was?.cancel();
    el.animate([CLEAR, {}], { duration: 360, easing: 'ease-out' });
  }

  /** The shapes of light for this stop, from the top left of the place: one for each picture and drawing, one for a card, one per row without a ground;
   * texts below pictures and loose lines one per paragraph; scales of charts are thin bars */
  private shapes(g: Group): Shape[] {
    const f = this.frame;
    if (!f?.isConnected) return [];
    const dx = f.offsetLeft;
    const lift = this.lifts();
    const out: Shape[] = [];
    const block = (el: Element, r: { left: number; top: number; right: number; bottom: number }, rad: number, by = 0): void => {
      const y = f.offsetTop - lift(el);
      out.push({ l: r.left + dx, t: r.top + y + by, r: r.right + dx, b: r.bottom + y - by, rad, bar: false, a: 1, ...(el.matches(SLOT) ? { off: () => this.bare(el) } : {}) });
    };
    const thin = (q: Row): void => {
      const y = f.offsetTop - lift(q.el) + (q.t + q.b) / 2;
      const h = Math.min(q.b - q.t, q.size >= 17 ? 17 : 10) / 2;
      out.push({ l: q.l + dx, t: y - h, r: q.r + dx, b: y + h, rad: h, bar: true, a: q.size <= 12.5 ? 0.6 : 1 });
    };
    // Light leaves a thing when its turn has come
    const gap = pace(g);
    const turn = (el: Element): number => g.items.reduce((n, x, i) => (x.el.contains(el) ? i : n), 0) * gap;
    const texts = (el: Element): void => {
      // Not counted here: what has a shape of its own (rows of a table), and what belongs to a later stop
      const apart = [...g.homes, ...this.items.filter((x) => !g.items.includes(x)).map((x) => x.el)].filter((e) => e !== el && el.contains(e));
      const rows = lines(el).filter((q) => !apart.some((e) => e.contains(q.el)));
      const fine = (q: Row) => !!q.el.closest(CHART);
      rows.filter(fine).forEach(thin);
      for (const q of paras(rows.filter((x) => !fine(x)))) {
        block(q.el, { left: q.l, top: q.t, right: q.r, bottom: q.b }, 8);
        Object.assign(out.at(-1)!, { a: q.size <= 12.5 ? 0.75 : 1, wait: turn(q.el) });
      }
    };
    // A low frame with all of its content in this stop (a switch): one band, not word by word
    const bands: Element[] = [];
    for (const el of this.frames.keys()) {
      const r = el.getBoundingClientRect();
      if (r.height > BAND_H || r.height < 6 || !filled(el) || !g.items.some((x) => el.contains(x.el)) || !this.items.every((x) => !el.contains(x.el) || g.items.includes(x))) continue;
      bands.push(el);
      block(el, r, Number.parseFloat(getComputedStyle(el).borderTopLeftRadius) || 8);
    }
    for (const el of g.homes) {
      if (!el.isConnected || bands.some((b) => b.contains(el))) continue;
      const far = this.outside?.lit(el);
      if (far) {
        for (const { full, ...q } of far) if (q.r - q.l > 3 && q.b - q.t > 3) out.push({ ...q, bar: false, a: 1, wait: turn(el), ...(full === undefined ? {} : { off: () => this.late(el) || !!this.outside?.lit(el)?.every((x) => x.full !== false) }) });
        continue;
      }
      const r = el.getBoundingClientRect();
      if (r.width < 8 || r.height < 6) continue;
      if (painted(el)) {
        block(el, r, Number.parseFloat(getComputedStyle(el).borderTopLeftRadius) || 8);
        continue;
      }
      const pics = [...(el.matches(PIC) ? [el] : []), ...el.querySelectorAll(PIC)].filter((e, _i, all) => !all.some((o) => o !== e && o.contains(e)) && e.getBoundingClientRect().height >= PIC_H);
      for (const e of pics) block(e, e.getBoundingClientRect(), 10);
      if (el.closest(CHART)) lines(el).forEach(thin);
      else if (pics.length || (!el.matches(PIECE) && r.height > ROW_H)) texts(el);
      else if (r.height > ROW_H) {
        // Columns without ground or gap (numbers side by side): leave a gap left and right as well
        const side = (x: number) => (x > 12 && x < f.clientWidth - 12 ? INSET + 1 : 0);
        block(el, { left: r.left + side(r.left + dx), top: r.top, right: r.right - side(r.right + dx), bottom: r.bottom }, 10, INSET);
      }
      else {
        const q = lines(el);
        if (q.length) block(el, { left: Math.min(...q.map((x) => x.l)), top: r.top, right: Math.max(...q.map((x) => x.r)), bottom: r.bottom }, 8, Math.max(INSET, (r.height - 18) / 2));
      }
    }
    return out.slice(0, SHAPES);
  }

  /** Let the first stop out, one thing after the other */
  give(): void {
    const g = this.groups?.shift();
    if (g) this.release(g);
  }
  private release(g: Group): void {
    const now = performance.now();
    for (const el of g.homes) for (const e of [el, ...slots(el)]) this.gave.set(e, now);
    // One more option appeared while light was on the switch: together
    for (const el of this.frames.keys())
      if (el.matches(STRIP) && g.items.some((x) => el.contains(x.el))) g.items.push(...this.items.filter((x) => el.contains(x.el) && !g.items.includes(x)));
    const gap = pace(g);
    this.queue.push(...g.items.map((x, i) => ({ x, at: now + i * gap })));
    this.tick();
  }
  /** Every frame: let out what is due. Says whether something is left */
  tick(): boolean {
    if (!this.queue.length) return false;
    const now = performance.now();
    const due = this.queue.filter((q) => q.at <= now).map((q) => q.x);
    if (due.length) {
      const set = new Set(due);
      this.queue = this.queue.filter((q) => !set.has(q.x));
      this.items = this.items.filter((x) => !set.has(x));
      due.forEach((x) => this.play(x));
    }
    return this.queue.length > 0;
  }

  /** Show everything above y; -1: no mask, held things still wait for give(); null: all */
  upTo(y: number | null): void {
    const f = this.frame;
    if (y === null) {
      this.open = true;
      this.queue = [];
      this.cuts.clear();
      for (const x of this.items.splice(0)) {
        x.a.play();
        if (x.el.matches('[data-tg-part]')) this.outside?.play(x.el);
      }
      for (const a of this.frames.values()) a.play();
      this.frames.clear();
      this.veils.clear();
    }
    if (!f) return void (this.hid = y !== null && y !== -1 && y < 0);
    if (y === null || y === -1) {
      if (this.hid) f.style.opacity = '';
      this.outside?.hide(false);
      this.hid = false;
      f.style.maskImage = '';
      return;
    }
    const hid = y < -EDGE;
    if (hid !== this.hid) {
      f.style.opacity = hid ? '0' : '';
      this.outside?.hide(hid);
    }
    this.hid = hid;
    if (hid) return;
    const dy = f.offsetTop;
    f.style.maskImage = `linear-gradient(#000 ${(y - dy - EDGE).toFixed(1)}px,#0000 ${(y - dy + EDGE).toFixed(1)}px)`;
    if (this.tall !== f.offsetHeight) {
      this.tall = f.offsetHeight;
      for (const x of this.items) x.y = NaN;
    }
    const due: Item[] = [];
    this.items = this.items.filter((x) => {
      if (Number.isNaN(x.y)) {
        const r = x.el.getBoundingClientRect();
        x.y = r.top + dy + r.left * SLANT;
      }
      if (x.y > y) return true;
      due.push(x);
      return false;
    });
    due.forEach((x) => this.play(x));
  }

  /** Columns side by side and the right one still missing: the empty area, from the top left of the place */
  free(): Blob4 | null {
    const f = this.frame;
    if (!f?.isConnected) return null;
    // Asked every frame: measure again only once in a while
    const now = performance.now();
    if (now - this.roomAt > 90) {
      this.room = this.measure(f.offsetLeft, f.offsetTop);
      this.roomAt = now;
    }
    return this.room;
  }

  private measure(dx: number, dy: number): Blob4 | null {
    const root = this.doc?.getElementById('ob-root');
    const all = root?.querySelectorAll(COLUMN);
    let cell: Element | null = all?.[all.length - 1] ?? null;
    if (!root || !cell) return null;
    // There may be wrappers of the same width: go up to where things really are side by side
    let row = cell.parentElement;
    while (row && row !== root && row.getBoundingClientRect().width - cell.getBoundingClientRect().width < 90) {
      cell = row;
      row = row.parentElement;
    }
    if (!row) return null;
    const r = cell.getBoundingClientRect();
    const p = row.getBoundingClientRect();
    if (r.height < 24 || p.width - r.width < 90) return null;
    const first = row.firstElementChild!.getBoundingClientRect();
    const b = Math.abs(first.top - r.top) < 4 ? Math.max(first.bottom, r.bottom) : r.bottom;
    // Something is below this row already: writing goes on there
    if (lowest(root) > p.bottom + 6) return null;
    return p.right - r.right >= 90 ? { l: r.right + 18 + dx, t: r.top + dy, r: p.right + dx, b: b + dy } : null;
  }

  /** Over: leave nothing behind */
  end(): void {
    this.upTo(null);
    this.own.clear();
    for (const el of [...this.tiles.keys()]) this.tile(el, true);
    this.groups = null;
    this.box.classList.remove('air');
    this.box.style.height = '';
  }
}

/** Time between two things of a stop */
const pace = (g: Group): number => Math.min(SPREAD_MS / g.items.length, APART_MS);

/** Places of pictures, itself included */
const slots = (el: Element): Element[] => [...(el.matches(SLOT) ? [el] : []), ...el.querySelectorAll(SLOT)];

/** An entrance, held at its first frame */
function still(el: Element, k: Keyframe[]): Animation {
  const a = el.animate(k, { duration: 460, easing: 'cubic-bezier(0.3, 0.7, 0.2, 1)' });
  a.pause();
  return a;
}

/** How far down an animation starts */
function drop(a: Animation): number {
  const k = (a.effect as KeyframeEffect | null)?.getKeyframes()[0]?.transform;
  return Number(/translateY\(([\d.]+)px\)/.exec(String(k ?? ''))?.[1] ?? 0);
}

/** Has a ground or a shadow */
function filled(el: Element): boolean {
  const c = getComputedStyle(el);
  return !/^(transparent|rgba\(0, 0, 0, 0\))$/.test(c.backgroundColor) || c.boxShadow !== 'none';
}
/** Ground, border or shadow: looks like a card */
const painted = (el: Element): boolean => filled(el) || Number.parseFloat(getComputedStyle(el).borderTopWidth) > 0;
/** Can be seen without words: ground, shadow, lines above or below */
const inked = (el: Element): boolean => painted(el) || Number.parseFloat(getComputedStyle(el).borderBottomWidth) > 0;

interface Row extends Blob4 {
  el: Element;
  size: number;
}
/** Which lines the words take up; neighbours are joined */
function lines(root: Element): Row[] {
  const out: Row[] = [];
  const doc = root.ownerDocument;
  const walk = doc.createTreeWalker(root, 4);
  const range = doc.createRange();
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const el = n.parentElement;
    if (!el || !n.nodeValue!.trim() || el.closest('svg, [data-tg-slot]')) continue;
    range.selectNodeContents(n);
    let size = 0;
    for (const r of range.getClientRects()) {
      if (r.width < 3 || r.height < 5) continue;
      size ||= Number.parseFloat(getComputedStyle(el).fontSize);
      const mid = (r.top + r.bottom) / 2;
      const q = out.find((o) => Math.abs((o.t + o.b) / 2 - mid) < 7 && r.left < o.r + 60 && r.right > o.l - 60);
      if (q) Object.assign(q, { l: Math.min(q.l, r.left), r: Math.max(q.r, r.right), t: Math.min(q.t, r.top), b: Math.max(q.b, r.bottom), size: Math.max(q.size, size) });
      else out.push({ el, l: r.left, t: r.top, r: r.right, b: r.bottom, size });
    }
  }
  return out;
}

/** Lines right below one another make a paragraph: a time and the sentence under it */
function paras(rows: Row[]): Row[] {
  const out: Row[] = [];
  for (const q of rows) {
    const o = out.find((x) => q.t - x.b < Math.max(q.size, x.size) * 0.5 && x.t - q.b < 0 && q.l < x.r && q.r > x.l);
    if (o) Object.assign(o, { l: Math.min(o.l, q.l), r: Math.max(o.r, q.r), t: Math.min(o.t, q.t), b: Math.max(o.b, q.b), size: Math.max(o.size, q.size) });
    else out.push({ ...q });
  }
  return out;
}

/** Has words itself, not just other things */
function words(el: Element): boolean {
  for (const n of el.childNodes) if (n.nodeType === 3 && n.nodeValue!.trim()) return true;
  return false;
}

/** How far down it is written (words, pictures and charts that can be seen; empty space and things still hidden do not count) */
function lowest(el: Element): number {
  let y = -Infinity;
  for (const e of el.querySelectorAll('*')) if ((!e.childElementCount || e.matches('[data-tg-slot]')) && e.checkVisibility(SEEN)) y = Math.max(y, e.getBoundingClientRect().bottom);
  return y;
}
const SEEN = { opacityProperty: true, visibilityProperty: true };
