// The player's sky through a day: from where the sun stands, the colours of the sky, the hills, the
// sun and the words on it. Night, the golden hours and the day (the theme's own colours) blend by
// the sun's height. Pure: no DOM.

import { smooth } from '../engine/math.ts';

export type RGB = readonly [number, number, number];
export function rgb(hex: string): RGB {
  const h = hex.trim().replace('#', '');
  const f = h.length === 3 ? h.replace(/./g, (c) => c + c) : h.slice(0, 6);
  const n = Number.parseInt(f, 16);
  return Number.isFinite(n) ? [(n >> 16) & 255, (n >> 8) & 255, n & 255] : [0, 0, 0];
}
export const mix = (a: RGB, b: RGB, k: number): RGB => [
  a[0] + (b[0] - a[0]) * k,
  a[1] + (b[1] - a[1]) * k,
  a[2] + (b[2] - a[2]) * k,
];
export const css = (c: RGB, alpha = 1): string =>
  `rgba(${Math.round(c[0])}, ${Math.round(c[1])}, ${Math.round(c[2])}, ${alpha})`;
/** Relative luminance, 0 to 1. */
export function luminance(c: RGB): number {
  const lin = (v: number): number => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
}
/** The contrast ratio of two colours, 1 to 21. */
export function contrast(a: RGB, b: RGB): number {
  const x = luminance(a);
  const y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** A sky's palette: what the sky is at midday. */
export interface Palette {
  sky1: RGB;
  sky2: RGB;
  hills: readonly [RGB, RGB, RGB];
  sun: RGB;
}
export interface Sky {
  /** a colour between the two, where they would mix to grey */
  mid?: RGB;
  /** the top of the sky and the horizon */
  top: RGB;
  horizon: RGB;
  hills: readonly [RGB, RGB, RGB];
  sun: RGB;
  /** the warm light around a low sun, 0 to 1 */
  glow: number;
  /** how far the stars are out, 0 to 1 */
  stars: number;
  /** words on the sky, and quieter ones */
  ink: RGB;
  muted: RGB;
}

const NIGHT_TOP = rgb('#070a16');
const NIGHT_HORIZON = rgb('#18203a');
const NIGHT_HILL = rgb('#05070c');
const GOLD_TOP = rgb('#3c3a66');
const GOLD_HORIZON = rgb('#e59a62');
const GOLD_HILL = rgb('#6a4a3c');
const LOW_SUN = rgb('#ef7f45');
const LIGHT_INK = rgb('#f5efe2');
const DARK_INK = rgb('#28301f');

/**
 * The sky when the sun stands at `h`: its height above the hills as a share of its highest (1 at
 * the top of its arc, 0 on the hills, below 0 set).
 */
/** On a page (not playing) in the sky look: first light, a sky dark words read on; the player's own otherwise. */
export const page: { light: Sky | null; lift: number | null; sun: boolean; dim: number; crown: number | null } = {
  light: null,
  lift: null,
  sun: true,
  dim: 0,
  // how far down the page the arc's crown is held, so that words have the sky above it
  crown: null,
};
/** A colour no lighter than white words can be read on (4.5:1 and a little over), its hue kept: `k` of the way there. */
const DEEP = 0.145;
/** What a warm sky deepens toward: dusk, not brown. */
const DUSK = rgb('#54406e');
export function deepen(c: RGB, k: number): RGB {
  if (k <= 0) return c;
  const L = luminance(c);
  if (L <= DEEP) return c;
  const f = (DEEP / L) ** (1 / 2.2);
  const low: RGB = [c[0] * f, c[1] * f, c[2] * f];
  const warm = smooth(0, 60, c[0] - c[2]);
  return mix(c, mix(low, DUSK, 0.7 * warm), k);
}
/** While words are read the sky, and the land under it, deepen behind them; the sun does not. */
export function skyAt(h: number, day: Palette): Sky {
  const s = openSky(h, day);
  const k = page.dim;
  if (k <= 0.001) return s;
  return {
    ...s,
    top: deepen(s.top, k),
    horizon: deepen(s.horizon, k),
    hills: [deepen(s.hills[0], k), deepen(s.hills[1], k), deepen(s.hills[2], k)],
  };
}
function openSky(h: number, day: Palette): Sky {
  if (page.light) {
    const far = page.light.horizon;
    const k = luminance(page.light.horizon) < 0.2 ? [0.72, 0.8, 0.88] : [0.42, 0.2, 0];
    const to = luminance(page.light.horizon) < 0.2 ? NIGHT_HILL : far;
    return {
      ...page.light,
      hills: [
        mix(day.hills[0], luminance(page.light.horizon) < 0.2 ? mix(to, far, 0.5) : to, k[0] as number),
        mix(day.hills[1], to, k[1] as number),
        mix(day.hills[2], to, k[2] as number),
      ],
    };
  }
  // dusk is long: the day's blue gives way to gold from well up, and night comes on slowly, from
  // the top of the sky first (well before the sun touches the horizon); the horizon keeps its gold
  // until the sun is down
  const d = smooth(0.15, 0.65, h);
  const nTop = smooth(0.4, -0.14, h);
  const n = smooth(0.1, -0.16, h);
  const gold = Math.max(0, 1 - d - n);
  const blend = (N: RGB, G: RGB, D: RGB, night = n): RGB => {
    const g = Math.max(0, 1 - d - night);
    const c = mix(N, G, g / Math.max(1e-9, g + night));
    return mix(c, D, d);
  };
  const top = blend(NIGHT_TOP, mix(day.sky1, GOLD_TOP, 0.7), day.sky1, nTop);
  const horizon = blend(NIGHT_HORIZON, GOLD_HORIZON, day.sky2);
  const hill = (c: RGB): RGB => blend(mix(c, NIGHT_HILL, 0.75), mix(c, GOLD_HILL, 0.35), c);
  const sun = mix(day.sun, LOW_SUN, 1 - smooth(0.05, 0.45, h));
  // the words take the colour that reads on the sky behind them (the middle of it)
  const behind = mix(top, horizon, 0.45);
  const ink = contrast(LIGHT_INK, behind) >= contrast(DARK_INK, behind) ? LIGHT_INK : DARK_INK;
  return {
    top,
    horizon,
    hills: [hill(day.hills[0]), hill(day.hills[1]), hill(day.hills[2])],
    sun,
    glow: gold,
    // the first stars show while the sky is still gold, and fill in as it darkens
    stars: smooth(0.5, -0.1, h),
    ink,
    muted: mix(ink, behind, 0.35),
  };
}
