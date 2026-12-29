// What the light does once it leaves the composer. Drawn by flow.ts; the clock is the stage's.
//
// The hint: while people wait, light stands low over the composer and sways (low tide). The words are plain text and not touched by it.
// The answer takes over this very light: it goes on rising from where it stands, and the words dissolve when it passes them.
//
// An entrance: most of the composer's light flows to the place, without a shape, and plays there. Then
//   "blocks"  it gathers into one block, splits along the layout, and each part gives way to its content; the light that leaves drifts home.
//             What has not been written yet stays part of the one block: new parts split off it, none lights up out of nowhere.
//   "whole"   it plays until everything is drawn, rises like a tide, and falls; content appears where it has fallen.
//   "none"    no light; content comes out one piece after another. Also used when there is no WebGL or the light is off.
//
// Plain text (writer.ts): light floods the place from the composer and falls line by line as the words come out. The higher it stands, the
// less is left in the composer. It draws back while somebody types or looks elsewhere in the chat.
//
// Light sets the pace: content that is ready early still waits for these steps, content that is late is waited for.
import { type Blob4, Flow, FN, type Lamp, type SimFrame } from './flow';
import { Motion } from './motion';
import type { Pen } from './writer';

export type Way = 'blocks' | 'whole' | 'none';

export type { Blob4 };
/** While the hint is up. tide: light stands low over the composer and sways. still: it stays in the composer */
export type Waiting = 'tide' | 'still';

/** What a host talks to */
export interface Lights {
  /** State, for tests */
  readonly debug: { at: string | null; gl: boolean; lend: number; rects: number[][] };
  /** The line that says it is working is there, or gone */
  line(up: boolean): void;
  /** Something is about to appear in this place. null: nothing will lead it in, just show it */
  open(p: Place): Show | null;
}

/** The other half of an entrance: something that can hold its content back and let it out piece by piece.
 *  html.ts does this for ordinary markup */
export interface Place {
  /** Where the place is on the screen; null: not on the page any more */
  rect(): DOMRect | null;
  /** Height of all that has been drawn, hidden parts included */
  tall(): number;
  /** Nothing more will come; nothing more will come and all of it is drawn */
  told(): boolean;
  whole(): boolean;
  /** Take up this much height */
  size(h: number): void;
  /** What is still held back, in order, as at most this many stops. told: nothing more will come */
  stops(most: number, told: boolean): readonly Stop[];
  /** Take the first stop: light takes its shape first, the content waits for give() */
  split(): Piece | null;
  /** Let the first stop out at once. tick() runs every frame and says whether something is still on its way */
  give(): void;
  tick(): boolean;
  /** Columns side by side and the right one still missing: the empty area */
  free(): Blob4 | null;
  /** Show everything above y. -1: no mask, held content still waits; null: show everything */
  upTo(y: number | null): void;
  /** The entrance is over: leave nothing behind */
  done(): void;
}
/** One stop: where it is, when its first and last part arrived (performance.now()) */
export interface Stop extends Blob4 {
  at: number;
  last: number;
  /** A late addition to something that is out already: gets no light of its own */
  late: boolean;
}
/** One shape of light, from the top left of the place. bar: a line of text. a: how bright */
export interface Shape extends Blob4 {
  rad: number;
  bar: boolean;
  a: number;
  /** After the content came out, wait this long before leaving this one */
  wait?: number;
  /** For pictures: has it loaded? Light stays until it has */
  off?: () => boolean;
}
/** A stop that light has taken the shape of */
export interface Piece {
  shapes(): readonly Shape[];
  give(): void;
}

/** One entrance */
export interface Show {
  /** What follows may go on now */
  readonly tail: boolean;
  /** Light goes home, everything is shown */
  cancel(): void;
}

export interface DirectorHost {
  /** The area both canvases cover, in window coordinates */
  page(): Pick<DOMRect, 'left' | 'top' | 'right' | 'bottom' | 'width' | 'height'>;
  canvas: HTMLCanvasElement;
  /** Upper edge of the chat, in window coordinates */
  top(): number;
  wake(): void;
  /** The composer, relative to the page */
  box(): { l: number; t: number; w: number; h: number } | null;
  /** The light is on; motion is possible at all */
  on(): boolean;
  alive(): boolean;
  typing(): boolean;
  /** The composer is full of light, some can be spared */
  steady(): boolean;
  look(): { k: number; dark: boolean; cA: number[]; cB: number[]; cC: number[] } | null;
  /** Light has come home to the composer */
  back(): void;
  way(): Way;
  waiting(): Waiting;
}

/**
 * lend how much the composer has lent out; vy the stream upwards (negative: back down); cu swirl; di how fast light fades
 * eb how much comes out of the composer
 * wl how well light stays at the place; wo how fast it fades elsewhere; rg the stream's goal, from just above the composer to the place
 * am light on shapes wanted; so how full they are; fm how sharp; rh how fast they follow; rl how much turns back into stream; gb how they cling
 * ri the tide moves from where it was to where it should be; lv, lw how far it is in, and its density; sh height of the place
 */
const INIT = { lend: 0, vy: 0, cu: 0, eb: 0, di: 0.5, wl: 0, wo: 0, rg: 0, am: 0, so: 0, fm: 0, rh: 0, rl: 0, gb: 1, ri: 1, lv: 0, lw: 0, sh: 0 };
type Q = keyof typeof INIT;
/** The tide needs this long to come in */
const FLOOD_MS = 860;
/** Low tide: how long it takes to come up, how high it stands; how long it waits for the answer once the hint is gone */
const SWELL_MS = 1500;
const SWELL = 46;
const LINGER_MS = 260;
const FLAT = [0, 0, 0, 0, 0, 0, 0, 0];

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const mid = (r: Blob4) => [(r.l + r.r) / 2, (r.t + r.b) / 2, Math.max((r.r - r.l) / 2, 1), Math.max((r.b - r.t) / 2, 1)];

/** Light that was left behind has faded after this */
const FADE_MS = 2300;
/** Height taken at the start; height kept free below for light while more is written; how long to wait for content that does not get drawn */
const ROOM0 = 184;
const ROOM = 104;
const WAIT_MS = 4000;
/** Light plays alone this long: before it gathers into one block; before the tide rises */
const LEAD_MS = 1000;
const LEAD_WHOLE_MS = 1700;
/** Gathering into one block; how long a split shape is held before its content comes; pause between two splits */
const FORM_MS = 520;
const HOLD_MS = 410;
const PART_MS = 240;
/** Between two stops; a stop that has been written for this long is let out unfinished; all that is left at the end shares this much time */
const BEAT_MS = 420;
const OPEN_MS = 2400;
const REST_MS = 1900;
/** How long light takes to leave: a block, a line of text */
const YIELD_MS = 620;
const YIELD_BAR_MS = 380;
/** The spring of a split: speed and damping */
const PART_W = 12;
const PART_Z = 0.86;
const SWIRL = 7600;
const KEYS = ['l', 't', 'r', 'b'] as const;
/** One shape on its way: s where it is, v how fast each edge moves, and in Shape where it should be */
interface Bit extends Shape {
  yield: number;
  s: Blob4;
  v: Blob4;
  at: number;
}
interface Cut {
  p: Piece;
  top: number;
  at: number;
  /** When the content came out; 0: not yet */
  gave: number;
  bits: Bit[];
  /** The rest of the block, if the last stop has only lines of text */
  last: Bit | null;
}

/** go: light is on its way. swim: it plays there and waits. form: it gathers into a block. flow: it splits and gives way to content.
 *  wave, ebb: the tide rises, falls. home: light is on its way back. plain: no light */
interface Act extends Show {
  tail: boolean;
  p: Place;
  at: 'go' | 'swim' | 'form' | 'flow' | 'wave' | 'ebb' | 'home' | 'plain';
  t0: number;
  /** What is left of the block */
  rest: Bit | null;
  cuts: Cut[];
  /** Last split, last stop let out; how far down it has got; the height wanted; the margin at both sides */
  cutAt: number;
  last: number;
  low: number;
  want: number;
  pad: number;
}
const bit = (r: Blob4, at: number): Bit => ({ l: r.l, t: r.t, r: r.r, b: r.b, rad: 14, bar: false, a: 1, yield: 0, s: { l: r.l, t: r.t, r: r.r, b: r.b }, v: { l: 0, t: 0, r: 0, b: 0 }, at });
const ease = (x: number) => {
  const t = clamp(x);
  return t * t * (3 - 2 * t);
};

export class Director implements Lights {
  private readonly m: Motion<Q>;
  private gl: Flow | null = null;
  /** The hint is up */
  private hint = false;
  private act: Act | null = null;
  /** Light is outside until then */
  private until = 0;
  private seed = 0;
  private pen: Pen | null = null;
  /** The surface where text comes out; how much of a tide the light is; 0: drawn back, 1: at the text */
  private sea: number[] | null = null;
  /** The surface as drawn last, and where it set out from: pixels below the upper edge of the composer */
  private surf: number[] | null = null;
  /** How fast it rises, 0..1: a quick surface needs its light at once, or it stays pale */
  private haste = 0;
  private from: number[] | null = null;
  private wet = 0;
  private near = 0;
  private simS = 0;
  private T = 0;
  private lastTop: number | null = null;
  private out = false;
  /** Where light was last: still drawn while it fades */
  private spill: Blob4 | null = null;
  /** The highest it was in the last moments: what is left up there still has to fade, also when something lower takes over */
  private crest: { t: number; until: number } | null = null;

  constructor(private readonly h: DirectorHost) {
    this.m = new Motion<Q>({ ...INIT }, () => h.wake(), { sh: 0.4, vy: 1 });
  }

  dispose(): void {
    this.rest();
    this.gl?.dispose();
    this.gl = null;
  }

  /** How much of the composer's light is away */
  get lend(): number {
    return clamp(this.m.get('lend'));
  }
  /** Something is coming out right now */
  get entering(): boolean {
    return !!this.act;
  }
  /** Needs every frame */
  moving(): boolean {
    return !!this.act || (!!this.pen && this.pen !== this.swell) || this.m.moving() || this.m.now < this.until;
  }
  /** Only the slow sway of the low tide */
  flowing(): boolean {
    return this.pen === this.swell;
  }
  get lined(): boolean {
    return this.hint;
  }
  get debug() {
    const a = this.act;
    return { rects: this.lamps(a, { l: 0, t: 0, r: 0, b: 0 }).filter((x) => !x.bar).map((x) => [x.l, x.t, x.r, x.b, x.a * 100].map(Math.round)), at: a?.at ?? null, lend: +this.lend.toFixed(2), gl: !!this.gl?.ready(), frames: this.gl?.frames ?? 0, out: this.out };
  }

  /** Start compiling */
  warm(): void {
    if (this.gl) return;
    this.gl = new Flow(this.h.canvas, () => {
      this.rest();
      this.h.wake();
    });
  }
  private able(): boolean {
    return this.h.on() && !!this.gl?.ready();
  }
  // —— the hint ——

  line(up: boolean): void {
    const { m } = this;
    if (up === this.hint) return;
    this.hint = up;
    m.drop('line');
    if (up) m.later(60, this.lightUp, 'line');
    // An answer that starts now takes the tide over as it is
    else if (this.pen === this.swell) m.later(LINGER_MS, () => this.lift(), 'line');
  }

  private keep(ms: number): void {
    this.until = Math.max(this.until, this.m.now + ms);
    this.h.wake();
  }

  /** Low tide */
  private readonly swell: Pen = {
    area: () => {
      const b = this.h.box()!;
      return { l: b.l, t: b.t - SWELL * 2, r: b.l + b.w, b: b.t };
    },
    sea: () => {
      const b = this.h.box();
      const { T } = this;
      return b && FLAT.map((_, k) => b.t - SWELL - 9 * Math.sin(T * 0.62) - 13 * Math.sin(T * 0.85 + k * 0.62) - 8 * Math.sin(T * 0.47 - k * 0.95 + 2));
    },
    wet() {},
  };
  /** Does light stand over this point of the page? */
  reaches(x: number, y: number): boolean {
    const b = this.h.box();
    if (!b || !this.surf) return false;
    return b.t + this.surf[Math.round(clamp((x - b.l) / b.w) * 7)]! < y;
  }
  /** The tide belongs to this one now, and goes on from where it stands */
  private rise(p: Pen, ms: number): void {
    const { m } = this;
    const box = this.h.box();
    this.from = this.surf ?? FLAT.map(() => (box?.h ?? 0) * 0.6);
    this.pen = p;
    this.near = 1;
    m.put({ eb: 0, rg: 0, am: 0, wl: 0, wo: 0, so: 0, fm: 0, rh: 0, rl: 0, gb: 1, vy: 0, lv: 1, ri: 0 });
    m.glide('cu', 0.8, 300);
    m.glide('di', 0.5, 300);
    m.glide('ri', 1, ms);
    m.glide('lw', 1, 200);
  }

  // —— plain text ——

  /** Text is being written: light covers the place, and falls as the words come out */
  write(p: Pen): void {
    const { m } = this;
    // Light on its way home from something before turns round
    m.drop('ui');
    if (this.act) this.end(this.act);
    m.drop('line');
    m.drop('pen');
    if (this.pen && this.pen !== p) this.pen.wet(false);
    this.rise(p, FLOOD_MS);
    m.glide('lend', 0.85, 500);
  }
  /** The words are out, or light has to go: it falls back into the composer */
  lift(home = true): void {
    const { m, pen } = this;
    if (!pen) return;
    this.pen = null;
    this.spill = pen.area();
    m.glide('lv', 0, 1150);
    m.later(560, () => m.glide('lend', 0, 700), 'pen');
    m.later(840, () => m.glide('lw', 0, 420), 'pen');
    if (home) m.later(800, () => this.h.back(), 'pen');
    this.keep(2300);
  }
  /** The surface now, below the upper edge of the composer; null: there is no tide */
  private tide(uTop: number, s: number): number[] | null {
    const { m, pen } = this;
    const box = this.h.box()!;
    const V = (n: Q) => m.get(n);
    const sea = pen?.sea() ?? null;
    if (sea) {
      this.sea = sea;
      this.spill = pen!.area();
      const mid = (sea[3]! + sea[4]!) / 2;
      const there = !this.h.typing() && mid > uTop - 12 && mid < box.t + 40;
      this.near += (+there - this.near) * (1 - Math.exp(-s * 5));
      // The composer has less light the more of it is out there
      const out = clamp((box.t - Math.min(...sea)) / 260);
      if (V('ri') > 0.995 && V('lv') > 0.995) m.put({ lend: mix(V('lend'), this.near * mix(0.3, 0.85, out), 1 - Math.exp(-s * 4)) });
    } else if (this.act || V('lw') < 0.004) this.sea = this.surf = null;
    this.wet += (+!!this.sea - this.wet) * (1 - Math.exp(-s * 8));
    const low = box.h * 0.6;
    // It swells: the middle comes first, the sides follow
    const f = (n: Q, k: number) => clamp((V(n) - Math.abs(k - 2.6) * 0.055) / 0.757);
    const was = this.surf;
    if (this.sea) this.surf = this.sea.map((y, k) => mix(low, mix(this.from?.[k] ?? low, Math.max(y, uTop - 40) - box.t, f('ri', k)), f('lv', k) * this.near));
    if (s > 0) {
      const up = was && this.surf ? was.reduce((n, y, k) => n + y - this.surf![k]!, 0) / 8 / s : 0;
      this.haste += (clamp((up - 120) / 700) - this.haste) * (1 - Math.exp(-s * 14));
    }
    return this.sea && this.surf;
  }

  /** The low tide comes up, once the composer can spare the light */
  private readonly lightUp = (): void => {
    const { m } = this;
    if (!this.hint || !this.able() || this.h.waiting() === 'still' || this.pen === this.swell) return;
    const again = (ms: number) => m.later(ms, this.lightUp, 'line');
    if (this.pen || this.act || this.h.typing()) return again(300);
    if (!this.h.steady()) return again(60);
    m.drop('pen');
    m.glide('lend', 0.3, SWELL_MS);
    this.rise(this.swell, SWELL_MS);
  };

  /** The light was switched while a hint is up */
  flip(on: boolean): void {
    const { m } = this;
    if (!on) {
      this.act?.cancel();
      this.pen?.wet(false);
      this.lift(false);
    }
    m.drop('line');
    if (on && this.hint) m.later(420, this.lightUp, 'line');
  }

  /** Somebody types: an entrance stops here */
  typed(): void {
    this.act?.cancel();
  }

  // —— an entrance ——

  open(p: Place): Show | null {
    const plain = this.h.way() === 'none' || !this.able();
    if (!this.h.alive() || this.h.typing()) return null;
    const box = this.h.box();
    if (!box || !this.inView(p.rect())) return null;
    if (this.act) this.end(this.act);
    this.pen?.wet(false);
    this.pen = null;
    const { m } = this;
    m.drop('pen');
    const W = p.rect()!.width;
    const a: Act = { p, at: 'go', tail: false, t0: m.now, rest: bit({ l: 0, t: 0, r: W, b: ROOM0 }, m.now), cuts: [], cutAt: 0, last: 0, low: 0, want: ROOM0, pad: 1e3, cancel: () => this.act === a && this.home() };
    this.act = a;
    m.drop('ui');
    if (plain) {
      a.at = 'plain';
      a.want = 0;
      m.put({ sh: 0 });
      p.size(0);
      p.upTo(-1);
      return a;
    }
    const S = (ms: number, f: () => void) => m.later(ms, f, 'ui');
    m.put({ rg: 0, wl: 0, wo: 0, am: 0, so: 0, fm: 0, rh: 0, rl: 0, gb: 1, lv: 0, lw: 0, sh: 0, di: 0.25 });
    p.size(0);
    m.spring('sh', ROOM0, 13, 1);
    m.glide('rg', 1, 240);
    m.glide('lend', 0.92, 420);
    const P = this.h.page();
    m.glide('vy', 980 + Math.max(box.t - (p.rect()!.bottom - P.top), 0) * 2.6, 120);
    m.glide('cu', 1.7, 140);
    m.glide('eb', 15, 90);
    S(160, () => m.glide('wl', 1, 560));
    S(360, () => m.glide('eb', 0, 380));
    S(620, () => {
      m.glide('vy', 0, 620);
      m.glide('cu', 1.7, 700);
      m.glide('di', 0, 500);
    });
    S(900, () => {
      a.at = 'swim';
      m.glide('wo', 1.3, 700);
      this.swim();
    });
    return a;
  }

  private inView(r: DOMRect | null): boolean {
    const box = this.h.box();
    if (!r || !box) return false;
    const P = this.h.page();
    return r.top - P.top < box.t + 30 && r.bottom > P.top + 40;
  }

  /** Light plays at the place until something can come out */
  private swim(): void {
    const { m, act: a } = this;
    if (!a || a.at !== 'swim') return;
    const age = m.now - a.t0;
    if (this.h.way() !== 'whole') {
      if (age >= LEAD_MS && (a.p.stops(4, a.p.told()).length || (a.p.told() && age > WAIT_MS))) return this.form();
    } else if (a.p.whole()) {
      if (age >= LEAD_WHOLE_MS) return this.wave();
    } else if (a.p.told()) {
      a.last ||= m.now;
      if (m.now - a.last > WAIT_MS) return this.form();
    }
    m.later(40, () => this.swim(), 'ui');
  }

  /** "whole": the tide rises over everything and falls again */
  private wave(): void {
    const { m, act: a } = this;
    if (!a) return;
    const S = (ms: number, f: () => void) => m.later(ms, f, 'ui');
    a.at = 'wave';
    m.spring('sh', a.p.tall(), 11, 1);
    m.put({ lv: 0.3 });
    for (const [n, v] of [['wl', 0], ['wo', 0], ['cu', 0.6], ['di', 0.3], ['lw', 1], ['lend', 0.92]] as const) m.glide(n, v, 320);
    m.glide('lv', 1, 960);
    S(1180, () => {
      a.at = 'ebb';
      m.glide('lv', 0, 1700);
    });
    S(2200, () => m.glide('lend', 0, 800));
    S(2660, () => void (a.tail = true));
    S(2920, () => {
      m.glide('lw', 0, 320);
      this.end(a);
    });
  }

  /** "blocks": the playing light gathers into one block */
  private form(): void {
    const { m, act: a } = this;
    if (!a) return;
    a.at = 'form';
    a.last = 0;
    a.p.upTo(-1);
    m.put({ am: 1, so: 0, fm: 0, rh: 15, rl: 0 });
    m.glide('so', 1, FORM_MS * 0.86);
    m.later(FORM_MS * 0.2, () => m.glide('fm', 1, FORM_MS * 0.8), 'ui');
    m.glide('vy', 0, 300);
    m.glide('wl', 0, FORM_MS);
    m.glide('wo', 2.6, FORM_MS);
    m.glide('di', 2.4, FORM_MS);
    m.glide('cu', 0.9, FORM_MS);
    m.later(FORM_MS, () => {
      a.at = 'flow';
      m.glide('rh', 24, 200);
      m.glide('wo', 0, 300);
    }, 'ui');
  }

  /** No light: one after another */
  private plain(a: Act): void {
    const { m } = this;
    const told = a.p.told();
    const left = a.p.stops(99, told).length;
    const busy = a.p.tick();
    if (left && !busy) a.p.give();
    const want = a.p.tall();
    if (Math.abs(want - a.want) > 1) {
      a.want = want;
      m.spring('sh', want, 15, 1);
    }
    if (!told || left || busy || !(a.p.whole() || m.now - a.t0 > 3 * WAIT_MS)) return;
    a.tail = true;
    // Not before the height has arrived, or what is below would jump
    if (m.still('sh')) this.end(a);
  }

  /** Split, and give way to content */
  private flow(a: Act, W: number): void {
    const { m } = this;
    const { p } = a;
    const now = performance.now();
    const told = p.told();
    const whole = told && p.whole();
    const tall = p.tall();
    const most = told ? 6 : 4;
    let list = p.stops(most, told);
    // Late additions, and what turns up after the block is used up
    while (list[0] && (list[0].late || !a.rest)) {
      p.give();
      list = p.stops(most, told);
    }
    const wait = a.cuts.filter((c) => !c.gave);
    // A stop counts as finished once something newer has been written after it
    let n = whole ? list.length : 0;
    while (!whole && n < list.length - 1 && list.slice(n + 1).some((s) => s.last >= list[n]!.last)) n++;
    const cur = list[0];
    if (!n && cur && !wait.length && now - cur.at > OPEN_MS && m.now - Math.max(a.last, a.cutAt, a.t0 + 800) > OPEN_MS) n = 1;
    if (n && cur && m.now - a.cutAt >= PART_MS && (whole || now - cur.at > 140)) {
      // Never split more than fits on the screen, or the top scrolls away before it is out
      const from = wait[0]?.top ?? cur.t;
      const floor = from + this.view();
      let k = wait.length ? 0 : 1;
      while (k < n && list[k]!.b <= floor) k++;
      if (k) this.part(a, k, whole && k === list.length);
      list = p.stops(most, told);
    }
    // First split, first out
    const next = a.cuts.find((c) => !c.gave);
    if (next && m.now - next.at >= HOLD_MS) {
      const left = wait.length + (told ? list.length : 0);
      if (m.now - a.last >= (told ? clamp(REST_MS / left, 210, 440) : left > 2 ? 260 : BEAT_MS)) {
        a.last = next.gave = m.now;
        next.p.give();
        // The light that leaves drifts down, back into the composer
        m.put({ di: 0.7, rl: 0.5 });
        m.drop('rl');
        m.later(YIELD_MS + 120, () => m.put({ rl: 0 }), 'rl');
        m.glide('vy', -300, 200);
        m.glide('lend', told ? (0.92 * (left - 1)) / Math.max(left, a.cuts.length) : 0.8, 700);
      }
    }
    // The rest of the block covers what is being written, and missing columns to the right; otherwise it stays at the bottom
    if (a.rest && a.cuts.length && !(whole && !list.length)) {
      const s = list[0];
      const f = told ? null : p.free();
      const side = f && f.t < a.low - 20 ? f : null;
      if (s) a.pad = Math.min(a.pad, Math.max(s.l, 0));
      const pad = a.pad < 60 ? a.pad : 0;
      const to = s
        ? { l: s.l < pad + 24 ? pad : s.l, t: side && side.l > s.l ? Math.min(s.t, side.t) : s.t, r: W - pad, b: Math.max(s.b, s.t + ROOM, side && side.l > s.l ? side.b : 0) }
        : (side ?? { l: pad, t: Math.max(a.low, tall) + 14, r: W - pad, b: Math.max(a.low, tall) + 14 + ROOM });
      Object.assign(a.rest, to);
    }
    const want = told && (!a.rest || (whole && !list.length)) ? tall : Math.max(a.cuts.length ? 0 : ROOM0, a.low, a.rest?.b ?? 0);
    if (Math.abs(want - a.want) > 1) {
      a.want = want;
      m.spring('sh', want, 10, 1);
    }
    // All out, or finished long ago and never drawn
    const out = whole && !list.length && !a.cuts.some((c) => !c.gave);
    if (out && m.now - a.last > 220) a.tail = true;
    if (!list.length && !a.cuts.some((c) => !c.gave || c.bits.some((o) => !o.yield || m.now < o.yield)) && ((whole && m.now - a.last > 220) || (told && m.now - Math.max(a.last, a.t0) > WAIT_MS))) this.home(true);
  }

  /** Visible height above the composer */
  private view(): number {
    const box = this.h.box();
    const tx = this.h.top();
    return Math.max((box?.t ?? 600) - (tx - this.h.page().top) - 90, 200);
  }

  /** Split the first n stops off the block. all: nothing follows, the block is used up */
  private part(a: Act, n: number, all: boolean): void {
    const { m } = this;
    a.cutAt = m.now;
    const told = a.p.told();
    m.drop('rl');
    m.put({ rl: 0 });
    let k = 0;
    for (let i = 0; i < n; i++) {
      const top = a.p.stops(told ? 6 : 4, told)[0]?.t ?? 0;
      const p = a.p.split();
      if (!p) break;
      const c: Cut = { p, top, at: m.now + i * 36, gave: 0, bits: [], last: null };
      a.cuts.push(c);
      this.follow(a, c);
      k += c.bits.filter((x) => !x.bar).length;
    }
    const c = a.cuts.at(-1);
    if (all && c && a.rest) {
      if (!c.bits.some((x) => !x.bar) && c.bits.length) {
        const to = { l: Math.min(...c.bits.map((x) => x.l)) - 10, t: Math.min(...c.bits.map((x) => x.t)) - 8, r: Math.max(...c.bits.map((x) => x.r)) + 10, b: Math.max(...c.bits.map((x) => x.b)) + 8 };
        c.last = Object.assign(a.rest, to, { rad: 10 });
      }
      if (k || c.last) a.rest = null;
    }
    // Fresh shapes cling to each other; the more there are, the less, or the edges bulge
    m.spring('gb', k > 6 ? 13 : k > 3 ? 20 : 30, 17, 1);
    m.later(230, () => m.glide('gb', 1, 420), 'ui');
  }

  /** Shapes as the stop looks now. A new one starts where the block is */
  private follow(a: Act, c: Cut): void {
    if (c.gave) return;
    const list = c.p.shapes();
    c.bits.length = Math.min(c.bits.length, list.length);
    list.forEach((q, i) => {
      const o = c.bits[i];
      if (o && o.bar === q.bar) Object.assign(o, q);
      else {
        const b = bit(q, this.m.now);
        if (!q.bar && a.rest) Object.assign(b, { s: { ...a.rest.s }, v: { ...a.rest.v } });
        c.bits[i] = Object.assign(b, q);
      }
      a.low = Math.max(a.low, q.b + (q.bar ? 8 : 0));
      a.pad = Math.min(a.pad, Math.max(q.l, 0));
    });
  }

  /** Move every shape towards its place */
  private bits(a: Act, s: number): void {
    const now = this.m.now;
    for (const c of a.cuts) this.follow(a, c);
    for (const c of a.cuts) if (c.gave) for (const o of c.bits) if (!o.yield && (!o.off || o.off())) o.yield = Math.max(now, c.gave + (o.bar ? 0 : 90) + (o.wait ?? 0));
    a.cuts = a.cuts.filter((c) => !c.gave || now - c.gave < YIELD_MS + 260 || c.bits.some((o) => !o.yield || now - o.yield < YIELD_MS));
    const n = Math.max(1, Math.ceil(s / 0.008));
    const go = (o: Bit, w: number, z: number) => {
      for (let i = 0; i < n; i++)
        for (const k of KEYS) {
          o.v[k] += ((o[k] - o.s[k]) * w * w - 2 * z * w * o.v[k]) * (s / n);
          o.s[k] += o.v[k] * (s / n);
        }
    };
    if (a.rest) go(a.rest, a.cuts.length ? 10.5 : 13, 1);
    for (const c of a.cuts) {
      if (now < c.at) continue;
      if (c.last) go(c.last, PART_W, 1);
      for (const o of c.bits) if (!o.bar) go(o, PART_W, PART_Z);
    }
  }

  /** All shapes that are lit now. S: the place on the canvas */
  private lamps(a: Act | null, S: Blob4 | null): Lamp[] {
    if (!a || !S || this.m.get('am') < 0.002) return [];
    const now = this.m.now;
    const out: Lamp[] = [];
    const add = (r: Blob4, rad: number, bar: boolean, k: number) => void (k > 0.004 && out.push({ l: S.l + r.l, t: S.t + r.t, r: S.l + r.r, b: S.t + r.b, rad, bar, a: k }));
    if (a.rest) add(a.rest.s, 14, false, 1);
    for (const c of a.cuts) {
      if (c.last) add(c.last.s, 10, false, 1 - (c.gave ? ease((now - c.gave - 90) / YIELD_MS) : 0));
      for (const o of c.bits) if (!o.bar) add(o.s, mix(14, o.rad, ease((now - c.at) / 400)), false, 1 - (o.yield ? ease((now - o.yield) / YIELD_MS) : 0));
    }
    for (const c of a.cuts) {
      const gone = c.gave ? ease((now - c.gave) / YIELD_BAR_MS) : 0;
      c.bits.forEach((o, i) => {
        if (!o.bar) return;
        const q = ease((now - Math.max(c.at, o.at) - 110 - i * 24) / 400);
        add({ l: o.l, t: o.t, r: o.l + Math.max((o.r - o.l) * clamp(q * 1.5), 1), b: o.b }, o.rad, true, q * (1 - gone) * o.a * this.m.get('am'));
      });
    }
    return out.slice(0, FN);
  }

  /** All light goes back to the composer. done: every stop had its turn */
  private home(done = false): void {
    const { m, act: a } = this;
    if (!a || a.at === 'home') return;
    if (a.at === 'plain') return this.end(a);
    m.drop('ui');
    a.at = 'home';
    a.tail = true;
    if (!done) a.p.upTo(null);
    const S = (ms: number, f: () => void) => m.later(ms, f, 'ui');
    m.glide('eb', 0, 120);
    m.glide('lv', 0, 700);
    S(500, () => m.glide('lw', 0, 400));
    m.drop('rl');
    m.put({ di: 0.7, rl: 0.5 });
    m.glide('am', 0, 420);
    m.glide('vy', -430, 320);
    m.glide('cu', 1.1, 200);
    for (const k of ['wl', 'wo'] as const) m.glide(k, 0, 260);
    m.spring('sh', a.p.tall(), 13, 1);
    S(420, () => m.glide('lend', 0, 900));
    S(760, () => this.h.back());
    S(1000, () => this.end(a));
    this.keep(2600);
  }

  /** Over. If the hint is still there, the low tide comes back */
  private end(a: Act): void {
    if (this.act !== a) return;
    const { m } = this;
    this.act = null;
    a.tail = true;
    a.p.upTo(null);
    a.p.done();
    this.keep(900);
    for (const k of ['wl', 'wo'] as const) m.glide(k, 0, 200);
    m.glide('di', 4, 700);
    if (this.hint) m.later(900, this.lightUp, 'line');
  }

  /** Every frame: content follows light */
  private direct(s: number): void {
    const { m, act: a } = this;
    if (!a) return;
    const r = a.p.rect();
    if (!r) {
      this.home();
      return this.end(a);
    }
    if (a.at !== 'home' && (!this.h.alive() || !this.inView(r))) this.home();
    a.p.size(m.get('sh'));
    if (a.at === 'plain') return this.plain(a);
    a.p.tick();
    if (a.at === 'swim' || a.at === 'go' || a.at === 'form') {
      const want = this.h.way() === 'whole' ? Math.max(ROOM0, a.p.tall()) : a.p.whole() ? Math.min(ROOM0, a.p.tall()) : ROOM0;
      if (a.at === 'swim' && Math.abs(want - a.want) > 1) {
        a.want = want;
        m.spring('sh', want, 7, 1);
      }
      if (a.rest) Object.assign(a.rest, { r: r.width, b: Math.max(m.get('sh'), 40) });
    } else if (a.at === 'flow') this.flow(a, r.width);
    this.bits(a, s);
  }

  // —— clock ——

  step(ms: number, flow: number): void {
    this.T = flow;
    this.m.step(ms);
    this.simS += ms / 1000;
    this.direct(ms / 1000);
  }

  /** The tab is visible again */
  resume(): void {
    if (this.hint && this.able()) this.m.later(420, this.lightUp, 'line');
  }

  /** Stop at once: no light outside, all content shown */
  rest(): void {
    const { m, act: a } = this;
    m.cut();
    this.act = null;
    this.pen?.wet(false);
    this.pen = this.sea = this.surf = null;
    this.wet = 0;
    if (a) {
      a.tail = true;
      a.p.upTo(null);
      a.p.done();
    }
    m.put({ ...INIT });
    this.until = 0;
    this.dark();
    this.resume();
  }
  private dark(): void {
    this.lastTop = null;
    this.spill = this.crest = null;
    this.simS = 0;
    if (!this.out) return;
    this.out = false;
    this.gl?.wipe();
    this.gl?.clear();
    this.h.canvas.style.display = 'none';
    this.h.canvas.width = this.h.canvas.height = 1;
  }

  // —— drawing ——

  /** Measure, simulate, draw. only: simulate, do not draw */
  draw(only = false): void {
    const { m, h, gl } = this;
    const a = this.act?.at === 'plain' ? null : this.act;
    const V = (n: Q) => m.get(n);
    const airy = !!a || !!this.pen || m.now < this.until;
    const box = h.box();
    if (!gl?.ready() || !box || !airy) return this.dark();
    const look = h.look();
    if (!look) return this.dark();
    const P = h.page();
    const rel = (r: Blob4 | DOMRect): Blob4 => ('l' in r ? { l: r.l - P.left, t: r.t - P.top, r: r.r - P.left, b: r.b - P.top } : { l: r.left - P.left, t: r.top - P.top, r: r.right - P.left, b: r.bottom - P.top });
    const d = Math.min(devicePixelRatio || 1, 2);
    const w = Math.round(P.width * d);
    const hh = Math.round(P.height * d);
    if (!this.out) {
      this.out = true;
      h.canvas.style.display = '';
    }
    if (h.canvas.width !== w || h.canvas.height !== hh) {
      h.canvas.width = w;
      h.canvas.height = hh;
    }
    gl.size(P.width, P.height);
    const near = { l: box.l - 26, r: box.l + 140, t: box.t - 90, b: box.t - 64 };
    const at = a?.p.rect();
    const S = at ? rel(at) : null;
    const top = this.h.top();
    const uTop = top - P.top;
    // The surface of the tide: from below the composer to above the place, or to the upper edge of the chat
    const lv = S ? mix(box.t + box.h + 16, Math.max(S.t, uTop) - 40, V('lv')) : 1e4;
    const sea = this.tide(uTop, this.simS);
    if (a && S && (a.at === 'wave' || a.at === 'ebb')) a.p.upTo(a.at === 'wave' ? -1e4 : lv - S.t);
    const rg = clamp(V('rg'));
    // Where light should be: only the visible part
    let RG = near;
    if (a && S) {
      const e = a.rest?.s ?? { l: 0, t: 0, r: S.r - S.l, b: S.b - S.t };
      const t = Math.max(S.t + e.t, uTop - 24);
      const q = { l: S.l + e.l, t, r: S.l + e.r, b: Math.max(Math.min(S.t + e.b, box.t - 6), t + 50) };
      RG = { l: mix(near.l, q.l, rg), t: mix(near.t, q.t, rg), r: mix(near.r, q.r, rg), b: mix(near.b, q.b, rg) };
    }
    const st = S ? S.t : null;
    const dT = st !== null && this.lastTop !== null ? st - this.lastTop : 0;
    this.lastTop = st;
    gl.lamps(this.lamps(a, S));
    const both = { uGoo: Math.max(V('gb'), 1), uFm: clamp(V('fm')), uBox: [box.l + box.w / 2, box.t + box.h / 2, box.w / 2, box.h / 2] };
    if (this.simS > 0) {
      const dt = Math.min(this.simS, 0.05);
      // It rises more than ten pixels a frame: several small steps, or it leaves streaks
      const n = V('vy') > 260 ? Math.ceil(dt / 0.005) : 1;
      const u: SimFrame = {
        ...both,
        uT: this.T + this.seed,
        uDt: dt / n,
        uShift: Math.abs(dT) < 80 ? dT : 0,
        uLv: sea ? box.t : lv,
        uSf: sea ?? FLAT,
        uDp: sea ? 1 : 0,
        uSd: sea ? 64 : 0,
        uRg: mid(RG),
        uSo: clamp(V('so')),
        uAmt: S ? clamp(V('am')) : 0,
        uV: [V('vy'), Math.max(V('cu'), 0), SWIRL],
        uE: [Math.max(V('eb'), 0), Math.max(V('di'), 0), Math.max(V('rh'), 0)],
        uW: [sea ? 1 : clamp(V('lv')), clamp(V('lw')), clamp(V('rl')), sea ? this.haste : 0],
        uWl: [3.4 * clamp(V('wl')), clamp(V('wl')), Math.max(V('wo'), 0), 0],
      };
      for (let k = 0; k < n; k++) gl.sim(k ? { ...u, uShift: 0 } : u);
    }
    this.simS = 0;
    if (only) return;
    if (S) this.spill = S;
    const sp = this.spill ?? near;
    if (!this.crest || sp.t <= this.crest.t || m.now > this.crest.until) this.crest = { t: sp.t, until: m.now + FADE_MS };
    const wide = [Math.min(sp.l, box.l) - 70, Math.min(this.crest.t, box.t - 60) - 80, Math.max(sp.r, box.l + box.w) + 70, box.t + box.h + 10] as const;
    gl.draw(
      { ...both, uT: this.T, uDpr: d, uDark: +look.dark, uTop, uDp: this.wet, uK: look.k * (look.dark ? 0.86 : 1.12), cA: look.cA, cB: look.cB, cC: look.cC },
      wide,
    );
  }
}
