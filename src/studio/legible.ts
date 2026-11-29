// Words over a scene stay readable: each takes a colour and, only when the colour alone is not
// enough, a halo that follows its letters (a drop-shadow with no offset: no ovals, no cards). Both
// come from the pixels actually under the words, and both ease, so nothing flips or flickers: the
// halo strengthens before the colour crosses from light to dark, and lets go after.

import { type Eased, eased, toward } from './ease.ts';
import { contrast, css, mix, type RGB, rgb } from './sky.ts';

export const LIGHT: RGB = rgb('#f7f2e6');
export const DARK: RGB = rgb('#1f2619');
/** The contrast the words aim for (ordinary text's 4.5:1, even when large: the type is delicate). */
const AIM = 4.5;

/** What is under some words: the darkest, lightest and average luminance, as colours. */
export interface Under {
  dark: RGB;
  light: RGB;
  mean: RGB;
}
/** Read the pixels under a box of the page off the canvas (every few pixels); null if it cannot be read. */
export function sample(g: CanvasRenderingContext2D, box: DOMRect, origin: DOMRect, dpr: number): Under | null {
  const x = Math.max(0, Math.floor((box.left - origin.left) * dpr));
  const y = Math.max(0, Math.floor((box.top - origin.top) * dpr));
  const w = Math.min(g.canvas.width - x, Math.ceil(box.width * dpr));
  const h = Math.min(g.canvas.height - y, Math.ceil(box.height * dpr));
  if (w <= 0 || h <= 0) return null;
  let data: Uint8ClampedArray;
  try {
    data = g.getImageData(x, y, w, h).data;
  } catch {
    // a picture from elsewhere that does not allow reading: the caller assumes the worst
    return null;
  }
  const step = Math.max(1, Math.floor(Math.min(w, h) / 12)) * 4;
  let lo: RGB = [255, 255, 255];
  let hi: RGB = [0, 0, 0];
  let lumLo = 2;
  let lumHi = -1;
  const sum = [0, 0, 0];
  let n = 0;
  for (let i = 0; i < data.length; i += step) {
    const c: RGB = [data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0];
    const l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    if (l < lumLo) {
      lumLo = l;
      lo = c;
    }
    if (l > lumHi) {
      lumHi = l;
      hi = c;
    }
    sum[0] = (sum[0] ?? 0) + c[0];
    sum[1] = (sum[1] ?? 0) + c[1];
    sum[2] = (sum[2] ?? 0) + c[2];
    n++;
  }
  if (!n) return null;
  return { dark: lo, light: hi, mean: [(sum[0] ?? 0) / n, (sum[1] ?? 0) / n, (sum[2] ?? 0) / n] };
}

/** The worst contrast an ink has against what is under it. */
const worst = (ink: RGB, u: Under): number => Math.min(contrast(ink, u.dark), contrast(ink, u.light));

/** One group of words (a title, a line, a control): its ink (0 light .. 1 dark) and halo, easing. */
export interface Words {
  el: HTMLElement;
  /** 0 = light ink, 1 = dark ink */
  ink: Eased;
  halo: Eased;
  /** the side it is heading for, kept until the other side is clearly better (hysteresis) */
  side: 0 | 1;
  under: Under | null;
  written: string;
}
export const words = (el: HTMLElement): Words => ({
  el,
  ink: eased(0),
  halo: eased(0),
  side: 0,
  under: null,
  written: '',
});

/** Choose where the words are heading from what is under them (called a few times a second). */
export function judge(w: Words, u: Under | null): void {
  w.under = u;
  if (!u) return;
  const light = worst(LIGHT, u);
  const dark = worst(DARK, u);
  // change sides only when the other is clearly better: small changes in the scene never flip it
  if (w.side === 0 && dark > light * 1.25) w.side = 1;
  else if (w.side === 1 && light > dark * 1.25) w.side = 0;
}

/** Ease the words toward their side and the halo they need now; write them to the element. */
export function settle(w: Words, dt: number, still: boolean, near?: RGB): void {
  const u = w.under;
  toward(w.ink, w.side, dt, still ? 0.6 : 3);
  const ink = mix(LIGHT, DARK, w.ink.value);
  // the halo the current ink needs: none when it already reads; it grows as the contrast falls short,
  // with an unreadable picture treated as the worst case
  const have = u ? worst(ink, u) : 1.5;
  const need = Math.min(1, Math.max(0, (AIM - have) / (AIM - 1.5)));
  // it comes in faster than it goes (but never at once): help arrives before it is missed
  toward(w.halo, need, dt, need > w.halo.value ? 1.2 : 4);
  const h = w.halo.value;
  const halo = mix(DARK, LIGHT, w.ink.value);
  const nearInk = near ? mix(ink, near, 0.55) : ink;
  const out = [
    css(ink),
    css(nearInk),
    css(mix(ink, u?.mean ?? ink, 0.35)),
    h < 0.01
      ? 'none'
      : `drop-shadow(0 0 ${(1 + 3 * h).toFixed(1)}px ${css(halo, 0.35 + 0.55 * h)}) drop-shadow(0 0 ${(4 + 10 * h).toFixed(1)}px ${css(halo, 0.25 + 0.4 * h)})`,
  ];
  const text = out.join('|');
  if (text === w.written) return;
  w.written = text;
  w.el.style.setProperty('--w-ink', out[0] ?? '');
  w.el.style.setProperty('--w-near', out[1] ?? '');
  w.el.style.setProperty('--w-muted', out[2] ?? '');
  w.el.style.setProperty('--w-halo', out[3] ?? 'none');
}
