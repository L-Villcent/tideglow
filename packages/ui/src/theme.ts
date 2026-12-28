// Colours and fonts. The table is the whole list a host can set; everything else is mixed from it.
export const LIGHT = {
  /** Text, second text, hints */
  ink: '#1c1f26',
  muted: '#626977',
  faint: '#8b919e',
  /** The page behind the interface (taken from the page if not set), raised sheets, quiet fills */
  paper: '#ffffff',
  sheet: '#ffffff',
  tile: '#f1f3f7',
  /** What matters most: the main button, sliders, the first series */
  accent: '#3a70d4',
  'on-accent': '#ffffff',
  good: '#1d7a50',
  warn: '#96590a',
  bad: '#c0372d',
  /** Charts: c1 is the accent if not set */
  c1: '',
  c2: '#e07352',
  c3: '#d79f36',
  c4: '#8a5fbd',
  c5: '#2f9886',
  c6: '#929aa9',
  /** Fonts. number is for large figures */
  font: "system-ui, -apple-system, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei UI', sans-serif",
  heading: '',
  number: '',
  'number-weight': '500',
  mono: "ui-monospace, 'Cascadia Mono', Menlo, Consolas, monospace",
}
export type Vars = Record<keyof typeof LIGHT, string>
export const DARK: Vars = {
  ...LIGHT,
  ink: '#eceef2',
  muted: '#a3a9b6',
  faint: '#7b8190',
  paper: '#15171c',
  sheet: '#1f2229',
  tile: '#2a2e37',
  accent: '#6f9ef0',
  'on-accent': '#0f1626',
  good: '#5cc592',
  warn: '#e5b05c',
  bad: '#f0857b',
  c2: '#ec8b6d',
  c3: '#e0b45a',
  c4: '#b08be0',
  c5: '#55b8a5',
  c6: '#8b93a3',
}
/** One set for both, or one for each */
export type OwnVars = Partial<Vars> | { light?: Partial<Vars>; dark?: Partial<Vars> }

const mix = (a: string, pct: number, b = 'transparent') => `color-mix(in oklab,var(--${a}) ${pct}%,${b})`
/** Mixed from the table. These follow a dark or light ground inside the interface as well */
const MIXED = Object.entries({
  bg: 'var(--sheet)',
  panel: 'var(--sheet)',
  ink2: mix('ink', 72, 'var(--muted)'),
  line: mix('ink', 16),
  hair: mix('ink', 9),
  pill: mix('ink', 7),
  press: mix('ink', 12),
  rail: mix('ink', 11),
  thumb: mix('ink', 24),
  focus: mix('accent', 48),
  brand: 'var(--ink)',
  'on-brand': 'var(--sheet)',
  soft: mix('accent', 26, 'var(--sheet)'),
  dim: mix('accent', 26, 'var(--tile)'),
  mark: 'var(--c5)',
  'accent-shade': `0 1px 2px ${mix('accent', 34)}`,
  e: 'cubic-bezier(0.3,0.7,0.2,1)',
}).map(([k, v]) => `--${k}:${v}`).join(';')
const ONLY = {
  light: 'color-scheme:light;--knob:var(--sheet);--seg:var(--sheet);--seg-sh:0 0 0 1px var(--hair),0 1px 2px #00000014;--sheet-sh:0 0 0 1px var(--hair),0 1px 2px #0000000a,0 4px 16px -6px #00000012;--card:0 0 0 1px var(--hair),0 1px 2px #0000000a,0 6px 18px -10px #00000024;--lift:0 0 0 1px var(--thumb),0 6px 18px -10px #00000033',
  dark: `color-scheme:dark;--knob:var(--ink);--seg:${mix('ink', 14)};--seg-sh:none;--sheet-sh:0 0 0 1px var(--hair);--card:0 0 0 1px var(--line);--lift:0 0 0 1px var(--thumb)`,
}

const safe = (v: string) => v.replace(/[;{}<]/g, '')
const lines = (v: Vars): string =>
  Object.entries({ ...v, c1: v.c1 || 'var(--accent)', heading: v.heading || 'var(--font)', number: v.number || 'var(--heading)' }).map(([k, x]) => `--${k}:${safe(x)}`).join(';')

export type Side = 'light' | 'dark'
/** Whatever the host set, over the defaults */
export function varsFor(side: Side, own: OwnVars | undefined): Vars {
  const o = own as { light?: Partial<Vars>; dark?: Partial<Vars> } & Partial<Vars> | undefined
  const mine = o?.light || o?.dark ? o[side] : o
  return { ...(side === 'dark' ? DARK : LIGHT), ...Object.fromEntries(Object.entries(mine ?? {}).filter(([k, v]) => k in LIGHT && v)) }
}
/** The style sheet for a frame. The side not in use is there for grounds of the other kind */
export function themeCss(side: Side, light: Vars, dark: Vars, says: { sent: string; copied: string }): string {
  const text = (s: string) => `"${s.replace(/["\\\n]/g, '')}"`
  const both = { light, dark }
  const set = (s: Side) => `${ONLY[s]};${lines(both[s])};${MIXED}`
  return `:root{--sent:${text(says.sent)};--copied:${text(says.copied)};${set(side)}}[data-ground=light]{${set('light')}}[data-ground=dark]{${set('dark')}}`
}
