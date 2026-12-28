// One clock for everything that moves. A change of mind halfway, a tab that was hidden: it all goes on from where it was.
// glide() reaches a new value in a given time and keeps the present speed (a quintic curve); spring() is a spring;
// later() queues work on the same clock, in named groups that can be dropped.

type Move = { t: number; T: number; to: number; c: readonly [number, number, number, number, number, number] } | { to: number; w: number; z: number };

interface Val {
  x: number;
  v: number;
  a: number;
  m: Move | null;
}

export class Motion<K extends string> {
  now = 0;
  private readonly p = {} as Record<K, Val>;
  private readonly names: K[];
  private q: { t: number; fn: () => void; g: string }[] = [];

  constructor(
    init: Record<K, number>,
    private readonly wake: () => void = () => {},
    // how close counts as arrived; the default is a thousandth
    private readonly eps: Partial<Record<K, number>> = {},
  ) {
    this.names = Object.keys(init) as K[];
    for (const n of this.names) this.p[n] = { x: init[n], v: 0, a: 0, m: null };
  }

  get(n: K): number {
    return this.p[n].x;
  }
  /** Speed, per second */
  vel(n: K): number {
    return this.p[n].v;
  }
  still(n: K): boolean {
    return this.p[n].m === null;
  }

  put(o: Partial<Record<K, number>>): void {
    for (const n of Object.keys(o) as K[]) Object.assign(this.p[n], { x: o[n]!, v: 0, a: 0, m: null });
    this.wake();
  }

  glide(n: K, to: number, ms: number): void {
    const p = this.p[n];
    const T = Math.max(ms, 1) / 1000;
    const h = to - p.x;
    const { v, a } = p;
    p.m = {
      t: 0,
      T,
      to,
      c: [p.x, v, a / 2, (20 * h - 12 * v * T - 3 * a * T * T) / (2 * T ** 3), (-30 * h + 16 * v * T + 3 * a * T * T) / (2 * T ** 4), (12 * h - 6 * v * T - a * T * T) / (2 * T ** 5)],
    };
    this.wake();
  }

  /** w: how fast (rad/s). z: damping, 1 does not overshoot. kick: extra push */
  spring(n: K, to: number, w = 12, z = 1, kick = 0): void {
    const p = this.p[n];
    p.v += kick;
    p.m = { to, w, z };
    this.wake();
  }

  /** At most this speed (negative: at least this fast downwards) */
  cap(n: K, v: number): void {
    this.p[n].v = Math.min(this.p[n].v, v);
  }

  later(ms: number, fn: () => void, g = ''): void {
    this.q.push({ t: this.now + ms, fn, g });
    this.wake();
  }
  drop(g: string): void {
    this.q = this.q.filter((x) => x.g !== g);
  }
  waiting(g: string): boolean {
    return this.q.some((x) => x.g === g);
  }

  /** Forget what is queued; values stay where they are */
  cut(): void {
    this.q = [];
  }

  moving(): boolean {
    return this.q.length > 0 || this.names.some((n) => this.p[n].m !== null);
  }

  step(ms: number): void {
    this.now += ms;
    const s = ms / 1000;
    for (const n of this.names) {
      const p = this.p[n];
      if (p.m) advance(p, p.m, s, this.eps[n]);
    }
    for (;;) {
      let k = -1;
      for (let i = 0; i < this.q.length; i++) if (this.q[i]!.t <= this.now && (k < 0 || this.q[i]!.t < this.q[k]!.t)) k = i;
      if (k < 0) break;
      this.q.splice(k, 1)[0]!.fn();
    }
  }
}

function settle(p: Val, to: number): void {
  p.x = to;
  p.v = p.a = 0;
  p.m = null;
}

function advance(p: Val, m: Move, s: number, eps?: number): void {
  if ('c' in m) {
    m.t += s;
    if (m.t >= m.T) return settle(p, m.to);
    const { t, c } = m;
    p.x = c[0] + t * (c[1] + t * (c[2] + t * (c[3] + t * (c[4] + t * c[5]))));
    p.v = c[1] + t * (2 * c[2] + t * (3 * c[3] + t * (4 * c[4] + t * 5 * c[5])));
    p.a = 2 * c[2] + t * (6 * c[3] + t * (12 * c[4] + t * 20 * c[5]));
    return;
  }
  const k = Math.max(1, Math.ceil(s * 480));
  const h = s / k;
  for (let i = 0; i < k; i++) {
    p.a = m.w * m.w * (m.to - p.x) - 2 * m.z * m.w * p.v;
    p.v += p.a * h;
    p.x += p.v * h;
  }
  const e = eps ?? Math.max(1e-3, Math.abs(m.to) * 1e-4);
  if (Math.abs(p.x - m.to) < e && Math.abs(p.v) < e * 20) settle(p, m.to);
}
