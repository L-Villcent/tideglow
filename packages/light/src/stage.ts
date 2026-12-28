// The light on one page: two canvases over the page, a small one inside the composer, and one clock.
// It reads where the composer is on every frame, so the host may move and resize it as it likes.
import { ComposerLight, type ComposerFrame } from './composer';
import { Director, type Lights, type Waiting, type Way } from './director';
import { Motion } from './motion';
import { isDark, motionOn, onMotionChange, rgb, surface } from './page';
import { Farewell, HintWord } from './word';
import { canWrite, Writer } from './writer';

/** Along the edge, behind the composer, or inside it */
export type Look = 'edge' | 'glow' | 'inner';
export type Strength = 'soft' | 'medium' | 'strong';
/** Three colours, any CSS notation */
export type Colors = readonly [string, string, string];

export interface LightSettings {
  /** Default: inner */
  look?: Look;
  /** soft (default), medium, strong, or a number from 0 to 1 */
  strength?: Strength | number;
  /** How content comes out of the light: part by part (blocks, default), all at once under a tide (whole), or without light (none) */
  entrance?: Way;
  /** While the hint is up. tide (default): light stands low over the composer, and rises further when the answer comes. still: it stays in the composer */
  waiting?: Waiting;
  /** How far the light reaches out behind the composer. near (default) stays clear of a chat above; far suits a composer in the middle of an empty page */
  reach?: 'near' | 'far';
  colors?: Colors | { light: Colors; dark: Colors };
  /** Default: worked out from the background of the composer */
  dark?: boolean;
}
export interface StageOptions extends LightSettings {
  composer: HTMLElement;
  /** The area light may use: holds the chat and the composer, and does not scroll itself. Default: the window */
  page?: HTMLElement;
  /** The scrolling chat: nothing is drawn above its upper edge */
  chat?: HTMLElement;
  /** Stacking of the canvases, if they end up under the chat or over the composer */
  zIndex?: number;
}

/**
 * R how far the light has come from its source; fl the bright front; wE, wH, wI how much of each look; gr reach of the glow;
 * po how much of the inner light lies on the floor; k strength; sx, sy sloshing; fv speed of the stream; ru, rs, rd reach above, at the sides, below
 */
const INIT = { R: 0, fl: 0, wE: 0, wH: 0, wI: 0, gr: 1, po: 1, k: 0.4, sx: 0, sy: 0, fv: 1, ru: 17, rs: 22, rd: 14 };
type Q = keyof typeof INIT;
const WEIGHT = { edge: 'wE', glow: 'wH', inner: 'wI' } as const;
const STRENGTH = { soft: 0.4, medium: 0.68, strong: 1 } as const;
const REACH = { near: { ru: 17, rs: 22, rd: 14 }, far: { ru: 40, rs: 46, rd: 46 } } as const;
const COLORS: Colors = ['#6fb7e8', '#5b7fe0', '#a58be6'];
/** Light is everywhere */
const FULL = 4000;
/** The stream rests this long after the last key */
const TYPING_MS = 1200;
/** When only the slow stream is left: about 30 frames a second are enough */
const IDLE_GAP_MS = 24;
/** Colours of the page are read again after this long */
const COLORS_MS = 500;

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));

interface Paint {
  at: number;
  dark: boolean;
  cA: number[];
  cB: number[];
  cC: number[];
  cP: number[];
  rad: number;
  sq: number;
}

export class Stage {
  private readonly m = new Motion<Q>({ ...INIT }, () => this.wake(), { sx: 0.4, sy: 0.4, R: 1 });
  private readonly outer: HTMLCanvasElement;
  private readonly sky: HTMLCanvasElement;
  private readonly pad: HTMLElement;
  private readonly light: ComposerLight;
  private readonly inner: ComposerLight;
  private readonly director: Director;
  private readonly ro: ResizeObserver;
  private readonly undo: (() => void)[] = [];
  private set_: Required<Pick<LightSettings, 'look' | 'entrance' | 'reach' | 'waiting'>> & LightSettings;
  private box = { l: 0, t: 0, w: 1, h: 1 };
  /** Where light comes from and goes back to, relative to the composer's bottom left */
  private src: readonly [number, number] = [0, 0];
  private isOn = false;
  private typing = false;
  private typed: ReturnType<typeof setTimeout> | undefined;
  private flow = 0;
  private raf = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private last = 0;
  private held = false;
  private dead = false;
  private paint_: Paint | null = null;
  private word: HintWord | null = null;
  private bye: Farewell | null = null;
  private busy = false;
  private behind = false;

  constructor(private readonly o: StageOptions) {
    const { composer, page, look = 'inner', entrance = 'blocks', reach = 'near', waiting = 'tide' } = o;
    this.set_ = { ...o, look, entrance, reach, waiting };
    const area = page ?? document.body;
    // Both canvases go right before the branch with the composer: over the chat, under the composer
    let branch: Element = composer;
    while (branch.parentElement && branch.parentElement !== area) branch = branch.parentElement;
    if (branch.parentElement !== area) throw new Error('tideglow: the composer has to be inside the page');
    if (page) this.anchor(page);
    this.anchor(composer);
    const canvas = () => {
      const c = document.createElement('canvas');
      c.width = c.height = 1;
      c.ariaHidden = 'true';
      c.style.cssText = `position:${page ? 'absolute' : 'fixed'};inset:0;width:100%;height:100%;margin:0;pointer-events:none;display:none;z-index:${o.zIndex ?? 'auto'}`;
      area.insertBefore(c, branch);
      return c;
    };
    this.outer = canvas();
    this.sky = canvas();
    this.pad = document.createElement('div');
    this.pad.ariaHidden = 'true';
    this.pad.style.cssText = 'position:absolute;inset:0;z-index:1;margin:0;overflow:hidden;border-radius:inherit;pointer-events:none;display:none';
    const c = document.createElement('canvas');
    c.style.cssText = 'display:block;width:100%;height:100%';
    this.pad.append(c);
    composer.append(this.pad);
    const back = () => this.wake();
    this.light = new ComposerLight(this.outer, back);
    this.inner = new ComposerLight(c, back);
    this.m.put({ k: this.strength, [WEIGHT[look]]: 1, ...REACH[reach] });
    this.director = new Director({
      page: () => this.area(),
      canvas: this.sky,
      top: () => (o.chat ?? page)?.getBoundingClientRect().top ?? 0,
      wake: () => this.wake(),
      box: () => (this.box.w > 1 ? this.box : null),
      on: () => this.isOn && this.alive(),
      alive: () => this.alive(),
      typing: () => this.typing,
      steady: () => this.m.get('R') >= Math.min(this.far() * 0.55, 400),
      look: () => {
        const { dark, cA, cB, cC } = this.paint();
        return { k: this.m.get('k'), dark, cA, cB, cC };
      },
      back: () => void (this.isOn && this.m.spring('sy', 0, 9.5, 0.17, -90)),
      way: () => this.set_.entrance,
      waiting: () => this.set_.waiting,
    });
    this.director.warm();
    this.flowTo();
    this.ro = new ResizeObserver(() => this.wake());
    this.ro.observe(area);
    this.ro.observe(composer);
    const on = (t: EventTarget, e: string, f: () => void) => {
      t.addEventListener(e, f, { passive: true });
      this.undo.push(() => t.removeEventListener(e, f));
    };
    on(document, 'visibilitychange', this.seen);
    on(composer, 'input', this.onInput);
    on(window, 'resize', () => this.wake());
    this.undo.push(onMotionChange(() => this.still()));
  }

  /** What takes part in the light: hints, and content that comes out of it */
  get lights(): Lights {
    return this.director;
  }
  get on(): boolean {
    return this.isOn;
  }
  /** Shaders are compiled. Before that, and without WebGL 2, everything works without light */
  get ready(): boolean {
    return this.lit() && this.director.debug.gl;
  }
  get debug() {
    const { m } = this;
    return { on: this.isOn, R: Math.round(m.get('R')), k: m.get('k'), fv: m.get('fv'), wE: m.get('wE'), wH: m.get('wH'), wI: m.get('wI'), looping: !!this.raf || this.timer !== undefined, moving: m.moving(), ...this.director.debug };
  }

  // —— what the host asks for ——

  /** Light spreads from this point, or draws back into it */
  toggle(on: boolean, from?: Element | null): void {
    if (on === this.isOn || this.dead) return;
    this.isOn = on;
    const { m } = this;
    this.measure();
    const back = on && m.get('R') > 60;
    if (from) {
      const r = from.getBoundingClientRect();
      const c = this.o.composer.getBoundingClientRect();
      if (!back) this.src = [r.left + r.width / 2 - c.left, r.top + r.height / 2 - c.bottom];
    } else if (!back && on) this.src = [Math.min(60, this.box.w / 2), -20];
    m.drop('sw');
    if (!this.alive()) {
      m.put({ R: on ? FULL : 0, fl: 0 });
      this.director.rest();
      return this.wake();
    }
    this.lit(true);
    const S = (ms: number, f: () => void) => m.later(ms, f, 'sw');
    if (on && back) {
      // It was still drawing back: spread again from where it is
      m.spring('R', this.far(), 4.6, 1);
      m.glide('fl', 0.8, 160);
      S(420, () => m.glide('fl', 0, 800));
      S(900, () => m.put({ R: FULL }));
    } else if (on) {
      this.wear();
      m.put({ R: 0, fl: 1 });
      m.spring('R', this.far(), 4.3, 1);
      S(230, () => m.glide('fl', 0, 1050));
      S(520, () => {
        m.spring('sx', 0, 6.2, 0.16, 95);
        m.spring('gr', 1, 5.2, 0.3, 1);
      });
      S(1160, () => m.put({ R: FULL }));
    } else {
      this.wear();
      const far = this.far();
      if (m.get('R') > far) m.put({ R: far });
      const T = 780 * clamp(m.get('R') / far, 0.45, 1);
      m.cap('R', -far * 0.9);
      m.glide('R', 0, T);
      m.glide('fl', 0.75, 240);
      S(T * 0.72, () => m.glide('fl', 0, T * 0.4));
      S(T * 0.5 + 1150, () => m.put({ R: 0 }));
    }
    this.director.flip(on);
    if (on) this.flood();
  }

  /** The line that says it is working. el holds only these words and is left to us; null: the line is gone */
  hint(el: HTMLElement | null, text = ''): void {
    if (!el) {
      if (this.word && this.alive()) this.leave(this.word.el);
      this.word?.cut();
      this.word = null;
      this.director.line(false);
    } else {
      if (this.word?.el !== el) {
        this.word = new HintWord(el, getComputedStyle(this.o.composer).color);
      }
      this.word.turn(text);
      this.director.line(true);
    }
    this.flowTo();
  }

  /** The words are done, and the line may be gone in a moment */
  private leave(el: HTMLElement): void {
    this.bye?.cut();
    this.bye = null;
    const r = el.getBoundingClientRect();
    const c = (this.o.chat ?? this.o.page)?.getBoundingClientRect();
    if (r.width && r.bottom > (c?.top ?? 0) && r.top < (c?.bottom ?? window.innerHeight)) this.bye = new Farewell(el);
    el.replaceChildren();
    this.wake();
  }

  /** Text that is out, but whose place still settles, is here as well */
  private readonly texts = new Map<Writer, () => void>();
  private text: Writer | null = null;
  /** The text of el comes out of the light while it is written. null: nothing to do, just show it */
  write(el: HTMLElement): { done(home: boolean): void; stop(): void; finished: Promise<void> } | null {
    if (this.text) this.drop(this.text);
    this.hint(null);
    if (!this.isOn || !this.alive() || !canWrite()) return null;
    const w = new Writer(el, () => this.area(), false);
    let end!: () => void;
    let home = true;
    const finished = new Promise<void>((r) => (end = r));
    this.text = w;
    this.texts.set(w, () => {
      if (!el.isConnected) w.stop();
      if (w.out && this.text === w) {
        this.text = null;
        this.director.lift(home);
      }
      if (w.out) end();
      if (w.done) this.texts.delete(w);
    });
    this.flood();
    this.flowTo();
    this.wake();
    return {
      finished,
      done: (h) => {
        home = h;
        w.finish();
        this.wake();
      },
      stop: () => this.drop(w),
    };
  }
  private drop(w: Writer): void {
    w.stop();
    this.texts.get(w)?.();
    this.flowTo();
  }
  /** Light comes to the text, if there is any */
  private flood(): void {
    const w = this.text;
    if (!w || w.out || !this.isOn || !this.ready || this.set_.entrance === 'none') return;
    w.wet(true);
    this.director.write(w);
  }

  /** Change settings; what can move there moves there */
  update(s: LightSettings): void {
    const was = this.set_;
    const now = (this.set_ = { ...was, ...Object.fromEntries(Object.entries(s).filter(([, v]) => v !== undefined)) } as typeof was);
    this.paint_ = null;
    const { m } = this;
    const k = this.strength;
    const go = (n: Q, to: number, ms: number) => (this.alive() ? m.glide(n, to, ms) : m.put({ [n]: to }));
    if (k !== m.get('k')) go('k', k, 420);
    if (now.reach !== was.reach) for (const [n, v] of Object.entries(REACH[now.reach])) go(n as Q, v, 420);
    if (now.look !== was.look) {
      if (this.isOn && this.alive() && m.get('R') > 1000) this.morph(now.look);
      else this.wear();
    }
    this.wake();
  }

  dispose(): void {
    if (this.dead) return;
    this.hint(null);
    for (const w of this.texts.keys()) this.drop(w);
    this.director.dispose();
    this.dead = true;
    this.bye?.cut();
    cancelAnimationFrame(this.raf);
    clearTimeout(this.timer);
    clearTimeout(this.typed);
    this.m.cut();
    this.ro.disconnect();
    for (const f of this.undo.splice(0)) f();
    this.light.dispose();
    this.inner.dispose();
    for (const e of [this.outer, this.sky, this.pad]) e.remove();
  }

  // —— looks ——

  private get strength(): number {
    const { strength = 'soft' } = this.set_;
    return typeof strength === 'number' ? clamp(strength) : STRENGTH[strength];
  }
  private wear(): void {
    const { look } = this.set_;
    this.m.drop('morph');
    this.m.put({ wE: +(look === 'edge'), wH: +(look === 'glow'), wI: +(look === 'inner'), gr: 1, po: 1 });
  }
  /** From one look to another: the old one draws in to the edge, light passes along it, the new one grows from there */
  private morph(l: Look): void {
    const { m } = this;
    const V = (n: Q) => m.get(n);
    m.drop('morph');
    const L = (ms: number, f: () => void) => m.later(ms, f, 'morph');
    const was: Look = V('wH') > 0.02 ? 'glow' : V('wI') > 0.02 ? 'inner' : 'edge';
    L(0, () => {
      if (l !== 'glow' && V('wH') > 0) m.glide('gr', 0.06, 420);
      if (l !== 'inner' && V('wI') > 0) m.glide('po', 0, 360);
      if (l !== 'edge' && was !== 'edge') m.glide('wE', 0.55, 330);
    });
    L(260, () => {
      if (l !== 'glow') m.glide('wH', 0, 300);
      if (l !== 'inner') m.glide('wI', 0, 420);
    });
    L(300, () => {
      if (l === 'glow') {
        if (V('wH') < 0.05) m.put({ gr: 0.06 });
        m.glide('wH', 1, 260);
        m.spring('gr', 1, 6.5, 0.72);
      }
      if (l === 'inner') {
        if (V('wI') < 0.05) m.put({ po: 0 });
        m.glide('wI', 1, 340);
      }
      if (l === 'edge') m.glide('wE', 1, 380);
    });
    L(470, () => {
      if (l === 'inner') {
        m.glide('po', 1, 820);
        m.spring('sy', 0, 9, 0.2, 90);
      }
      if (l !== 'edge') m.glide('wE', 0, 520);
    });
  }
  private paint(): Paint {
    const now = performance.now();
    if (this.paint_ && now - this.paint_.at < COLORS_MS) return this.paint_;
    const s = getComputedStyle(this.o.composer);
    const cP = surface(this.o.composer);
    const dark = this.set_.dark ?? isDark(cP);
    const c = this.set_.colors ?? COLORS;
    const [cA, cB, cC] = ('light' in c ? c[dark ? 'dark' : 'light'] : c).map((x) => [...rgb(x)]) as [number[], number[], number[]];
    this.pad.style.mixBlendMode = dark ? 'screen' : 'multiply';
    const corner = s.getPropertyValue('corner-top-left-shape');
    return (this.paint_ = { at: now, dark, cA, cB, cC, cP: [...cP], rad: Number.parseFloat(s.borderTopLeftRadius) || 0, sq: +/squircle|superellipse\(2\)/.test(corner) });
  }

  // —— state of the page ——

  private anchor(el: HTMLElement): void {
    if (getComputedStyle(el).position !== 'static') return;
    const was = el.style.position;
    el.style.position = 'relative';
    this.undo.push(() => void (el.style.position = was));
  }
  private area(): DOMRect {
    return this.o.page?.getBoundingClientRect() ?? new DOMRect(0, 0, document.documentElement.clientWidth, window.innerHeight);
  }
  private lit(wait = false): boolean {
    const a = this.light.ready(wait);
    return this.inner.ready(wait) && a;
  }
  /** Motion is possible: allowed, and somebody can see it */
  private alive(): boolean {
    return !this.dead && motionOn() && document.visibilityState !== 'hidden' && this.area().width > 0;
  }
  private readonly seen = (): void => {
    if (document.visibilityState === 'hidden') {
      this.text?.skip();
      return this.director.rest();
    }
    this.director.resume();
    this.flood();
    this.wake();
  };
  /** Reduced motion was switched on or off: light stays, but it stands still */
  private still(): void {
    const { m } = this;
    m.cut();
    this.wear();
    m.put({ R: this.isOn ? FULL : 0, fl: 0, sx: 0, sy: 0, k: this.strength, fv: +motionOn() });
    this.director.rest();
    this.flowTo();
    this.wake();
  }
  private readonly onInput = (): void => {
    if (!this.isOn) return;
    if (!this.typing) {
      this.typing = true;
      this.flowTo();
      this.director.typed();
    }
    clearTimeout(this.typed);
    this.typed = setTimeout(() => {
      this.typing = false;
      this.flowTo();
    }, TYPING_MS);
  };
  /** The stream: faster while there is work, still while somebody types */
  private flowTo(): void {
    const { m } = this;
    this.busy = this.working;
    if (!motionOn()) return m.put({ fv: 0 });
    m.glide('fv', this.typing ? 0 : this.busy ? 1.9 : 1, this.typing ? 380 : 900);
  }
  private get working(): boolean {
    return !!this.word || !!this.text || this.director.entering;
  }
  /** Far enough to reach every corner */
  private far(): number {
    const w = Math.max(this.src[0], this.box.w - this.src[0]);
    return Math.hypot(w + 60, Math.max(this.box.h + this.src[1], 1) * 1.2 + 150) + 465;
  }
  private measure(): void {
    const C = this.o.composer.getBoundingClientRect();
    const P = this.area();
    this.box = { l: C.left - P.left, t: C.top - P.top, w: C.width, h: C.height };
  }

  // —— clock ——

  readonly wake = (): void => {
    if (this.dead || this.raf || this.held) return;
    clearTimeout(this.timer);
    if (this.timer === undefined) this.last = 0;
    this.timer = undefined;
    this.raf = requestAnimationFrame(this.loop);
  };
  private readonly loop = (ts: number): void => {
    this.raf = 0;
    if (this.dead) return;
    const ms = this.last ? Math.min(50, ts - this.last) : 16.7;
    this.last = ts;
    this.step(ms);
    this.draw();
    if (this.raf || document.visibilityState === 'hidden') return;
    if (this.m.moving() || this.bye || this.texts.size || this.director.moving()) this.raf = requestAnimationFrame(this.loop);
    else if ((this.isOn || this.director.flowing()) && this.m.get('fv') > 0.001 && this.lit())
      this.timer = setTimeout(() => {
        this.timer = undefined;
        if (!this.raf) this.raf = requestAnimationFrame(this.loop);
      }, IDLE_GAP_MS);
    // Shaders still compiling
    else if (this.isOn && this.light.pending) this.timer = setTimeout(() => ((this.timer = undefined), this.wake()), 60);
    else this.last = 0;
  };
  private step(ms: number): void {
    for (const [w, then] of this.texts) w.step(ms), then();
    if (this.busy !== this.working) this.flowTo();
    this.m.step(ms);
    this.flow += (ms / 1000) * this.m.get('fv');
    this.director.step(ms, this.flow);
    const { bye } = this;
    if (bye) {
      const P = this.area();
      const lit = this.isOn && this.ready && this.set_.entrance !== 'none';
      if (bye.step(this.director.reaches(bye.x - P.left, bye.y - P.top + 60), lit ? 700 : 0)) this.bye = null;
    }
  }

  /** For tests: stop the clock, and move it only in run(), to look at exact moments */
  hold(on: boolean): void {
    this.held = on;
    cancelAnimationFrame(this.raf);
    clearTimeout(this.timer);
    this.raf = 0;
    this.timer = undefined;
    if (!on) this.wake();
  }
  run(ms: number): void {
    for (let t = 0; t < ms; t += 8) {
      this.step(8);
      if (t % 16) this.director.draw(true);
    }
    this.draw();
  }

  // —— drawing ——

  private draw(): void {
    this.measure();
    this.drawBox();
    this.director.draw();
  }
  private drawBox(): void {
    const V = (n: Q) => this.m.get(n);
    const { box: b, light, inner, outer, pad } = this;
    const go = V('R') > 0.5 && b.w > 2 && this.lit();
    // Light that is only inside needs no large canvas: even an empty one costs time to put on the screen
    const inside = go && (V('wI') > 0.003 || V('wE') > 0.003 || V('fl') > 0.003 || V('R') < this.far());
    const behind = go && (V('wH') > 0.003 || V('wE') > 0.003 || V('fl') > 0.003);
    pad.style.display = inside ? '' : 'none';
    outer.style.display = behind ? '' : 'none';
    if (this.behind && !behind) outer.width = outer.height = 1;
    this.behind = behind;
    if (!go) return;
    const d = Math.min(devicePixelRatio || 1, 2);
    const c = this.paint();
    const fit = (cv: HTMLCanvasElement, w: number, h: number) => {
      if (cv.width !== w) cv.width = w;
      if (cv.height !== h) cv.height = h;
    };
    const y = b.t + b.h;
    const f: ComposerFrame = {
      uDpr: d,
      uRad: c.rad,
      uSq: c.sq,
      uT: this.flow,
      uDark: +c.dark,
      uR: V('R'),
      uK: V('k') * (1 - this.director.lend),
      uPool: V('po'),
      uGrow: Math.max(V('gr'), 0.02),
      uSrc: [b.l + this.src[0], y + this.src[1]],
      uSl: [V('sx'), V('sy')],
      uBox: [b.l + b.w / 2, b.t + b.h / 2, b.w / 2, b.h / 2],
      uW: [clamp(V('wE')), clamp(V('wH')), clamp(V('wI')), clamp(V('fl'))],
      uReach: [V('ru'), V('rs'), V('rd')],
      cA: c.cA,
      cB: c.cB,
      cC: c.cC,
      cP: c.cP,
    };
    if (behind) {
      const P = this.area();
      fit(outer, Math.round(P.width * d), Math.round(P.height * d));
      const out = Math.max(V('ru'), V('rs'), V('rd')) * 3.4 + 20;
      light.draw(f, [b.l - out, b.t - out, b.l + b.w + out, y + out]);
    }
    if (inside) {
      fit(inner.cv, Math.round(b.w * d), Math.round(b.h * d));
      inner.draw(f, [0, 0, b.w, b.h], [b.l, b.t]);
    }
  }
}
