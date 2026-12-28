// All messages share one worker. To the engine each message is a session (a Transport); this queues them and watches over the worker:
// - if it crashes or hangs, it is replaced, and the other messages go on with their code and all that was touched. Nothing of that shows;
// - if a press broke a runtime (an endless loop in a button), that press does not count and things are as they were;
// - a message that scrolled far away is put to sleep and comes back the same way: `boot` has its latest code and the log of what was touched.
// No DOM in here.
import type { Command, Interaction, Reply, Request, RuntimeOptions, Transport, Update } from '../engine/core/types.js';

export interface WorkerLike {
  postMessage(m: unknown): void;
  terminate(): void;
  onmessage: ((e: { data: unknown }) => void) | null;
  onerror: ((e: unknown) => void) | null;
}

/** Longest wait for a sign that the worker can be started here at all; then for the engine to load, which takes a while on a busy or slow computer */
export const HERE_MS = 10_000;
export const BOOT_MS = 30_000;
/** No sign at all this many times in a row: something blocks it, do not try again */
const SILENT = 2;
/** Nothing heard for this long after it said it began: it hangs (runtimes stop after half a second themselves, rescue and replay add two) */
export const HANG_MS = 8000;
/** Keep the worker this long after the last message is gone */
export const IDLE_MS = 30_000;
/** After this many restarts within a minute, give up */
const CRASHES = 4;
/** Longest log of one message; the oldest go first */
export const LOG_MAX = 300;

interface Out {
  /** The frame around the worker is there */
  here?: 1;
  sid: number;
  seq: number;
  began?: true;
  result?: Update;
}
type RenderCommand = Extract<Command, { type: 'render' }>;

interface Session {
  sid: number;
  options: RuntimeOptions;
  render: RenderCommand | null;
  /** What was touched. The same array as in the saved state */
  log: Interaction[];
  on: ((r: Reply) => void) | null;
  fail: (() => void) | null;
  /** The request being waited for */
  now: Request | null;
  /** This worker has its runtime */
  up: boolean;
  /** Undoing the last press */
  again: boolean;
}

const valueOf = (e: Interaction): unknown => (e.payload.target as { value?: unknown } | undefined)?.value;

/** Add to the log. Of a slider being dragged or a word being typed only the latest counts: those say where things are, not how they moved */
export function note(log: Interaction[], e: Interaction): void {
  const last = log[log.length - 1];
  if (last && last.handler === e.handler && (e.continuous || (/:on(?:Change|Input)$/.test(e.handler) && valueOf(last) !== valueOf(e)))) log.pop();
  log.push(e);
  if (log.length > LOG_MAX) log.splice(0, log.length - LOG_MAX);
}

export class Pool {
  private worker: WorkerLike | null = null;
  private readonly list = new Map<number, Session>();
  private next = 1;
  /** Whose turn it is, and since when */
  private busy: { sid: number; at: number } | null = null;
  /** This worker, or the frame around it, has said something. How many before it never did */
  private spoke = false;
  private silent = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private idle: ReturnType<typeof setTimeout> | undefined;
  private crashes: number[] = [];
  /** Why runtimes stopped, the latest few (for tests) */
  readonly fatals: string[] = [];
  /** It does not start (file broken or blocked): do not try again */
  private dead = false;

  constructor(private readonly make: () => WorkerLike) {}

  /** For tests */
  state(): unknown {
    return { fatals: this.fatals, worker: !!this.worker, dead: this.dead, busy: this.busy?.sid ?? null, crashes: this.crashes.length, sessions: [...this.list.values()].map((s) => ({ sid: s.sid, up: s.up, now: s.now ? `${s.now.seq} ${s.now.command.type}` : null, log: s.log.length })) };
  }

  /** It cannot run on this page at all */
  get broken(): boolean {
    return this.dead;
  }

  /** Start now, so that the first message does not have to wait for it */
  warm(): void {
    if (this.worker) return;
    this.start()?.postMessage({ sid: 0, warm: true });
    if (!this.list.size) this.idle = setTimeout(() => this.stop(), IDLE_MS);
  }

  /** Open a session for one message. log is what was touched, and is added to here */
  open(log: Interaction[]): Transport {
    const s: Session = { sid: this.next++, options: {}, render: null, log, on: null, fail: null, now: null, up: false, again: false };
    this.list.set(s.sid, s);
    clearTimeout(this.idle);
    return {
      send: (r) => {
        if (r.options) s.options = r.options;
        if (r.command.type === 'render') s.render = r.command;
        s.now = r;
        s.again = false;
        this.post(s);
      },
      listen: (receive, fail) => {
        s.on = receive;
        s.fail = fail;
      },
      close: () => this.close(s),
    };
  }

  private close(s: Session): void {
    if (!this.list.delete(s.sid)) return;
    this.worker?.postMessage({ sid: s.sid, close: true });
    if (this.busy?.sid === s.sid) this.busy = null;
    this.watch();
    if (this.list.size) return;
    clearTimeout(this.idle);
    this.idle = setTimeout(() => this.stop(), IDLE_MS);
  }

  private stop(): void {
    clearTimeout(this.timer);
    this.worker?.terminate();
    this.worker = null;
    this.busy = null;
  }

  private start(): WorkerLike | null {
    if (this.worker || this.dead) return this.worker;
    try {
      const w = this.make();
      this.worker = w;
      this.spoke = false;
      this.busy = null;
      w.onmessage = (e) => this.worker === w && this.receive(e.data as Out);
      w.onerror = () => this.worker === w && this.restart();
      return w;
    } catch {
      this.dead = true;
      return null;
    }
  }

  private post(s: Session): void {
    const w = this.start();
    const r = s.now!;
    if (!w) {
      s.now = null;
      return s.fail?.();
    }
    if (s.up) w.postMessage({ sid: s.sid, seq: r.seq, command: r.command });
    else {
      s.up = true;
      // Draw the latest code first, replay the log, then this one; if this one is the drawing itself, that is all
      w.postMessage({ sid: s.sid, seq: r.seq, boot: { options: s.options, render: s.render, inputs: s.log.slice() }, command: r.command.type === 'input' ? r.command : undefined });
    }
    this.watch();
  }

  private receive(m: Out): void {
    this.spoke = true;
    this.silent = 0;
    if (m.here) return this.watch();
    if (m.began) {
      this.busy = { sid: m.sid, at: performance.now() };
      return this.watch();
    }
    this.busy = null;
    const s = this.list.get(m.sid);
    if (s?.now && s.now.seq === m.seq && m.result) this.settle(s, s.now, m.result);
    this.watch();
  }

  private settle(s: Session, r: Request, result: Update): void {
    if (result.fatal) {
      this.fatals.push(`${r.command.type}: ${result.fatal}`);
      if (this.fatals.length > 20) this.fatals.shift();
      s.up = false;
      if (r.command.type === 'input' && !s.again) return this.undo(s);
    } else if (r.command.type === 'input') note(s.log, r.command.event);
    s.now = null;
    s.on?.({ seq: r.seq, result });
  }

  /** The last press does not count: start over from before it */
  private undo(s: Session): void {
    s.again = true;
    s.up = false;
    s.now = { seq: s.now!.seq, command: s.render ?? { type: 'render', blocks: [] } };
    this.post(s);
  }

  private watch(): void {
    clearTimeout(this.timer);
    if (![...this.list.values()].some((s) => s.now)) return;
    const wait = this.busy ? HANG_MS - (performance.now() - this.busy.at) : this.spoke ? BOOT_MS : HERE_MS;
    this.timer = setTimeout(() => this.restart(), Math.max(0, wait));
  }

  /** The worker crashed or hangs: replace it. The one it was busy with is to blame, the others go on */
  private restart(): void {
    const culprit = this.busy?.sid;
    const spoke = this.spoke;
    this.stop();
    const now = performance.now();
    this.crashes = [...this.crashes.filter((t) => now - t < 60_000), now];
    if ((!spoke && ++this.silent >= SILENT) || this.crashes.length >= CRASHES) this.dead = true;
    for (const s of [...this.list.values()]) {
      s.up = false;
      if (!s.now) continue;
      if (this.dead || (s.sid === culprit && (s.now.command.type !== 'input' || s.again))) {
        s.now = null;
        s.fail?.();
      } else if (s.sid === culprit) this.undo(s);
      else this.post(s);
    }
  }
}
