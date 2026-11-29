// Words over a scene stay readable: each takes a colour and, only when the colour alone is not
// enough, a halo that follows its letters (a drop-shadow with no offset: no ovals, no cards). Both
// come from the pixels actually under the words: their darkest and lightest, and how busy they are.
// The halo is the smallest whose effect (the ink against the scene as the halo changes it) reaches
// the aim. Everything eases, so nothing flips or flickers: the halo strengthens before the colour
// crosses from light to dark, holds through the crossing, and lets go after.

import { type Eased, eased, toward } from '../ease.ts';
import { contrast, css, luminance, mix, type RGB, rgb } from './sky.ts';

export const LIGHT: RGB = rgb('#f7f2e6');
export const DARK: RGB = rgb('#1f2619');
/** The contrast the words aim for (ordinary text's 4.5:1, even when large: the type is delicate). */
const AIM = 4.5;
/** What a busy scene adds to the aim (to 7:1): detail behind letters competes with their shapes. */
const AIM_BUSY = 2.5;
/** Seconds over which the worst pixels seen lately are let go. */
const MEMORY = 2;
/** The halo strengths tried, weakest first. */
const STEPS = 20;

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
const smooth = (e0: number, e1: number, x: number): number => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};

/** What is under some words: the darkest, lightest and average pixel, and how busy they are. */
export interface Under {
  dark: RGB;
  light: RGB;
  mean: RGB;
  /** 0 plain (flat, or a smooth gradient) .. 1 busy (strong detail: many edges, wide spread) */
  busy: number;
}
/** Read the pixels under a box of the page off the canvas (a grid of points); null if it cannot be read. */
export function sample(g: CanvasRenderingContext2D, box: DOMRect, origin: DOMRect, dpr: number): Under | null {
  // the part of the box that is on the canvas: a box over an edge is narrowed, not moved
  const left = Math.floor((box.left - origin.left) * dpr);
  const top = Math.floor((box.top - origin.top) * dpr);
  const x = Math.max(0, left);
  const y = Math.max(0, top);
  const w = Math.min(g.canvas.width, left + Math.ceil(box.width * dpr)) - x;
  const h = Math.min(g.canvas.height, top + Math.ceil(box.height * dpr)) - y;
  if (w <= 0 || h <= 0) return null;
  let data: Uint8ClampedArray;
  try {
    data = g.getImageData(x, y, w, h).data;
  } catch {
    // a picture from elsewhere that does not allow reading: the caller assumes the worst
    return null;
  }
  const cols = Math.min(w, 48);
  const rows = Math.min(h, 16);
  const lum = new Float32Array(cols * rows);
  let lo: RGB = [255, 255, 255];
  let hi: RGB = [0, 0, 0];
  let lumLo = 2;
  let lumHi = -1;
  let r = 0;
  let gr = 0;
  let b = 0;
  let sum = 0;
  let squares = 0;
  for (let j = 0; j < rows; j++) {
    const py = Math.min(h - 1, Math.floor(((j + 0.5) * h) / rows));
    for (let i = 0; i < cols; i++) {
      const px = Math.min(w - 1, Math.floor(((i + 0.5) * w) / cols));
      const at = (py * w + px) * 4;
      const c: RGB = [data[at] ?? 0, data[at + 1] ?? 0, data[at + 2] ?? 0];
      const l = (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255;
      lum[j * cols + i] = l;
      if (l < lumLo) {
        lumLo = l;
        lo = c;
      }
      if (l > lumHi) {
        lumHi = l;
        hi = c;
      }
      r += c[0];
      gr += c[1];
      b += c[2];
      sum += l;
      squares += l * l;
    }
  }
  const n = cols * rows;
  // edge density: how much each point differs from its neighbours, on average
  let edges = 0;
  let pairs = 0;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const l = lum[j * cols + i] ?? 0;
      if (i + 1 < cols) {
        edges += Math.abs(l - (lum[j * cols + i + 1] ?? 0));
        pairs++;
      }
      if (j + 1 < rows) {
        edges += Math.abs(l - (lum[(j + 1) * cols + i] ?? 0));
        pairs++;
      }
    }
  }
  const edge = pairs ? edges / pairs : 0;
  const spread = Math.sqrt(Math.max(0, squares / n - (sum / n) ** 2));
  // busy needs both: a smooth gradient has spread but no edges; faint grain has edges but no spread
  const busy = clamp01((edge - 0.02) / 0.1) * clamp01(spread / 0.12);
  return { dark: lo, light: hi, mean: [r / n, gr / n, b / n], busy };
}

/** The worst contrast an ink has against what is under it. */
const worst = (ink: RGB, u: Under): number => Math.min(contrast(ink, u.dark), contrast(ink, u.light));

/**
 * The halo as drawn at strength `h` (0..1) on a scene `tight` (0 plain .. 1 busy): two shadows of
 * the letters, each a blur radius (px) and an opacity. Busy scenes get a tighter, more opaque one.
 */
const shape = (h: number, tight: number): readonly [number, number, number, number] => [
  (1 + 2 * h) * (1 - 0.5 * tight),
  h * (0.7 + 0.28 * tight),
  (4 + 8 * h) * (1 - 0.5 * tight),
  h * (0.4 + 0.3 * tight),
];
/**
 * The contrast an ink is estimated to have with a halo around it: near the letters the halo pulls
 * what is under them toward its colour by about its opacity.
 */
export function reads(ink: RGB, halo: RGB, u: Under, h: number, tight: number): number {
  const s = shape(h, tight);
  // a blurred shadow never covers in full: count somewhat less than the two opacities together
  const cover = 0.85 * (1 - (1 - s[1]) * (1 - s[3]));
  return Math.min(contrast(ink, mix(u.dark, halo, cover)), contrast(ink, mix(u.light, halo, cover)));
}
/** The weakest halo with which the ink reads; the strongest when none is enough. */
function needed(ink: RGB, halo: RGB, u: Under, tight: number): number {
  const aim = AIM + AIM_BUSY * tight;
  for (let i = 0; i <= STEPS; i++) if (reads(ink, halo, u, i / STEPS, tight) >= aim) return i / STEPS;
  return 1;
}

/** One group of words (a title, a line, a control): its ink (0 light .. 1 dark) and halo, easing. */
export interface Words {
  el: HTMLElement;
  /** 0 = light ink, 1 = dark ink */
  ink: Eased;
  halo: Eased;
  /** how tight and opaque the halo is drawn (the scene's busyness, eased) */
  tight: Eased;
  /** the side it is heading for, kept until the other side is clearly better (hysteresis) */
  side: 0 | 1;
  /** the latest reading; null when the scene cannot be read */
  under: Under | null;
  /**
   * The worst seen lately: the darkest of the darks, the lightest of the lights, the busiest. It
   * takes a worse reading at once and lets it go slowly, so something passing does not flicker.
   */
  seen: Under | null;
  written: string;
}
export const words = (el: HTMLElement): Words => ({
  el,
  ink: eased(0),
  halo: eased(0),
  tight: eased(0),
  side: 0,
  under: null,
  seen: null,
  written: '',
});

/** Choose where the words are heading from what is under them (called a few times a second). */
export function judge(w: Words, u: Under | null): void {
  w.under = u;
  const s = w.seen;
  if (!u || !s) {
    w.seen = u;
  } else {
    w.seen = {
      dark: luminance(u.dark) < luminance(s.dark) ? u.dark : s.dark,
      light: luminance(u.light) > luminance(s.light) ? u.light : s.light,
      mean: s.mean,
      busy: Math.max(u.busy, s.busy),
    };
  }
  const seen = w.seen;
  if (!seen) return;
  const light = worst(LIGHT, seen);
  const dark = worst(DARK, seen);
  // change sides only when the other is clearly better: small changes in the scene never flip it
  if (w.side === 0 && dark > light * 1.25) w.side = 1;
  else if (w.side === 1 && light > dark * 1.25) w.side = 0;
}

/** Ease the words toward their side and the halo they need now; write them to the element. */
export function settle(w: Words, dt: number, still: boolean, near?: RGB): void {
  const u = w.under;
  let seen = w.seen;
  if (u && seen) {
    // the memory lets go toward the latest reading (the average follows faster: it only tints)
    const k = Number.isFinite(dt) ? 1 - Math.exp(-Math.max(0, dt) / MEMORY) : 1;
    const km = Number.isFinite(dt) ? 1 - Math.exp(-Math.max(0, dt) / 0.5) : 1;
    seen = {
      dark: mix(seen.dark, u.dark, k),
      light: mix(seen.light, u.light, k),
      mean: mix(seen.mean, u.mean, km),
      busy: seen.busy + (u.busy - seen.busy) * k,
    };
    w.seen = seen;
  }
  // a side change: while the ink has yet to cross, the halo is called for in full, and the ink
  // does not leave its side until the halo has come up; after the crossing the halo holds until
  // the ink is nearly home
  const before = clamp01(w.ink.value);
  const turning = Math.abs(w.side - before) > 0.5;
  const wait = turning && Math.min(before, 1 - before) < 0.02 && w.halo.value < 0.8;
  toward(w.ink, wait ? 1 - w.side : w.side, dt, still ? 0.6 : 3);
  const x = clamp01(w.ink.value);
  const away = Math.min(x, 1 - x);
  const guard = Math.abs(w.side - x) > 0.5 ? 1 : clamp01((away - 0.05) / 0.2);
  const ink = mix(LIGHT, DARK, x);
  // the halo is the opposite tone, and stays fully so until the ink is close to mid-grey
  const halo = mix(DARK, LIGHT, smooth(0.35, 0.65, x));
  // an unreadable picture is treated as the worst case
  toward(w.tight, seen ? seen.busy : 1, dt, 1.2);
  const tight = clamp01(w.tight.value);
  const need = Math.max(guard, seen ? needed(ink, halo, seen, tight) : 1);
  // it comes in faster than it goes (but never at once): help arrives before it is missed
  toward(w.halo, need, dt, need > w.halo.value ? 1.2 : 4);
  const h = clamp01(w.halo.value);
  const s = shape(h, tight);
  const alpha = (a: number): number => Math.round(a * 100) / 100;
  const nearInk = near ? mix(ink, near, 0.55) : ink;
  const out = [
    css(ink),
    css(nearInk),
    css(mix(ink, seen?.mean ?? ink, 0.35)),
    h < 0.01
      ? 'none'
      : `drop-shadow(0 0 ${s[0].toFixed(1)}px ${css(halo, alpha(s[1]))}) drop-shadow(0 0 ${s[2].toFixed(1)}px ${css(halo, alpha(s[3]))})`,
  ];
  const text = out.join('|');
  if (text === w.written) return;
  w.written = text;
  w.el.style.setProperty('--w-ink', out[0] ?? '');
  w.el.style.setProperty('--w-near', out[1] ?? '');
  w.el.style.setProperty('--w-muted', out[2] ?? '');
  w.el.style.setProperty('--w-halo', out[3] ?? 'none');
}
