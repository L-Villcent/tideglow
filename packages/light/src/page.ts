// What has to be read from the host's page: colours, and whether motion is welcome.

const still = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
export const motionOn = (): boolean => !still?.matches;
/** Tells when the setting changes; returns how to stop listening */
export function onMotionChange(f: () => void): () => void {
  still?.addEventListener('change', f);
  return () => still?.removeEventListener('change', f);
}

export type Rgb = readonly [number, number, number];

let probe: CanvasRenderingContext2D | null = null;
/** Any CSS colour over what is already there → three numbers, 0..1 */
function paint(colors: readonly string[]): Rgb {
  probe ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  if (!probe) return [1, 1, 1];
  probe.fillStyle = '#fff';
  probe.fillRect(0, 0, 1, 1);
  for (const c of colors) {
    probe.fillStyle = '#0000'; // stays if c is not a colour
    probe.fillStyle = c;
    probe.fillRect(0, 0, 1, 1);
  }
  const [r, g, b] = probe.getImageData(0, 0, 1, 1).data;
  return [r! / 255, g! / 255, b! / 255];
}
export const rgb = (color: string): Rgb => paint([color]);

/** The colour an element shows as its background: its own, over those of its parents as far as they show through */
export function surface(el: Element): Rgb {
  const layers: string[] = [];
  for (let e: Element | null = el; e; e = e.parentElement) {
    const c = getComputedStyle(e).backgroundColor;
    if (/^rgba\(0, 0, 0, 0\)$|^transparent$/.test(c)) continue;
    layers.unshift(c);
    if (/^rgb\(/.test(c)) break;
  }
  return paint(layers);
}
export const isDark = ([r, g, b]: Rgb): boolean => 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.45;
