// While a block is being written, new parts push others aside (two columns become three); sorting and ticking move things as well. Whatever moves
// glides from its old place.
// This happens before the paint: compare with the places of last time and lay an animation over the difference. Several of them add up, so moving
// again on the way is fine.
const PIECES = '.tg-day, .tg-op, .tg-stat, .tg-a, .tg-sw-c, .tg-card, .tg-list > li, .tg-bars li, .tg-tb tbody tr, .tg-qz, .tg-plan-r';
/** The grey strip of a switch: with one more option it grows to the right */
export const STRIP = '.tg-tabs-b';
/** Too many to glide: they just move */
const MANY = 160;
const EASE = 'cubic-bezier(.22,.9,.26,1)';
const MS = 420;

type At = { x: number; y: number };

/** Place in the layout, without running transforms */
function at(e: HTMLElement): At {
  let x = 0;
  let y = 0;
  for (let p: Element | null = e; p && 'offsetLeft' in p; p = (p as HTMLElement).offsetParent) {
    x += (p as HTMLElement).offsetLeft;
    y += (p as HTMLElement).offsetTop;
  }
  return { x, y };
}

export class Flow {
  private was = new Map<HTMLElement, At>();
  private strips = new Map<HTMLElement, number>();

  /** The picture has changed. move: false only takes note of the places */
  step(root: HTMLElement, move: boolean): void {
    const now = new Map<HTMLElement, At>();
    const all = root.querySelectorAll<HTMLElement>(PIECES);
    if (all.length <= MANY) for (const e of all) now.set(e, at(e));
    if (move)
      for (const [e, b] of now) {
        const a = this.was.get(e);
        if (!a || (Math.abs(a.x - b.x) < 1 && Math.abs(a.y - b.y) < 1)) continue;
        e.animate([{ transform: `translate(${a.x - b.x}px, ${a.y - b.y}px)` }, { transform: 'translate(0, 0)' }], { duration: MS, easing: EASE, composite: 'add' });
      }
    this.was = now;
    const strips = new Map<HTMLElement, number>();
    for (const e of root.querySelectorAll<HTMLElement>(STRIP)) {
      const w = e.offsetWidth;
      const more = w - (this.strips.get(e) ?? w);
      strips.set(e, w);
      if (move && more > 1) e.animate([{ clipPath: `inset(0 ${more}px 0 0 round 10px)` }, { clipPath: 'inset(0 round 10px)' }], { duration: MS, easing: EASE });
    }
    this.strips = strips;
  }

  clear(): void {
    this.was.clear();
    this.strips.clear();
  }
}
