// The day every landscape lives in: the sun crossing an arc over the practice (rising just over
// the horizon, setting under it), the sky's colours by its height, the stars when it is down.
// Landscapes share it so time reads the same in every scene (DESIGN.md, Living world).

import { smooth } from '../../engine/math.ts';
import { DARK, LIGHT } from '../legible.ts';
import type { Signals } from '../scene.ts';
import { contrast, css, type DayColours, mix, rgb, type Sky, skyAt } from '../sky.ts';

/** The day's own palette: a luminous blue, not the theme's. */
export const DAY: DayColours = {
  sky1: rgb('#3f7cc2'),
  sky2: rgb('#b8d9f0'),
  hills: [rgb('#86a56c'), rgb('#62875a'), rgb('#4a6d43')],
  sun: rgb('#fff0c4'),
};
/** A gentle ridge line at x: two sines, its phase giving each layer its own shape. */
export function ridgeY(x: number, W: number, y0: number, amp: number, phase: number): number {
  return (
    y0 + amp * Math.sin((x / W) * Math.PI * 1.6 + phase) + amp * 0.4 * Math.sin((x / W) * Math.PI * 3.3 + phase * 2)
  );
}
/** Where the sun is and what the sky is, at this point of the practice, over a horizon at `horizon`. */
export interface Sun {
  x: number;
  y: number;
  r: number;
  /** its centre's height over the horizon as a share of its highest (1 noon, below 0 set) */
  height: number;
  sky: Sky;
  /** the sun's path, for drawing it dotted: x and y at k in 0..1 */
  path: (k: number) => { x: number; y: number };
}
export function sunAt(s: Signals, horizonAt: (x: number) => number): Sun {
  const { W, H } = s;
  const cx = W / 2;
  const rx = Math.min(W * 0.42, 520);
  const ry = Math.min(H * 0.42, 340);
  const r = Math.max(12, Math.min(W, H) * 0.028);
  const lift = ry * 0.92;
  // just peeking over the horizon at the start, well under it at the end
  const heightAt = (k: number): number => -r * (0.5 + 1.3 * k) + lift * Math.sin(Math.PI * k);
  const path = (k: number): { x: number; y: number } => {
    const x = cx - rx * Math.cos(Math.PI * k);
    return { x, y: horizonAt(x) - heightAt(k) };
  };
  const at = path(s.progress);
  const h = heightAt(s.progress) / lift;
  return { x: at.x, y: at.y, r, height: h, sky: skyAt(h, DAY), path };
}
/** The sky: its gradient down to the horizon, and the warm glow round a low sun. */
export function drawSky(g: CanvasRenderingContext2D, s: Signals, sun: Sun, horizon: number): void {
  const sg = g.createLinearGradient(0, 0, 0, horizon);
  sg.addColorStop(0, css(sun.sky.top));
  sg.addColorStop(1, css(sun.sky.horizon));
  g.fillStyle = sg;
  g.fillRect(0, 0, s.W, s.H);
  if (sun.sky.glow > 0.01) {
    const R = Math.max(s.W, s.H) * 0.6;
    const gl = g.createRadialGradient(sun.x, sun.y, sun.r, sun.x, sun.y, R);
    gl.addColorStop(0, css(sun.sky.sun, 0.45 * sun.sky.glow));
    gl.addColorStop(1, css(sun.sky.sun, 0));
    g.fillStyle = gl;
    g.fillRect(0, 0, s.W, s.H);
  }
}
/** The same numbers in 0..1 every time, from a seed: for what a scene scatters (stars, grass, clouds). */
export function seeded(seed: number): () => number {
  let n = seed;
  return () => {
    n = (n * 16807) % 2147483647;
    return n / 2147483647;
  };
}
/** The same stars every time (a fixed seed): x, y (0 top .. 1 the horizon), radius, twinkle phase. */
export const STARS = (() => {
  const next = seeded(7);
  return Array.from({ length: 160 }, () => ({ x: next(), y: next() ** 1.4, r: 0.4 + next() * 1.1, ph: next() * 7 }));
})();
/** The stars, `out` 0..1 of the way out; lower ones come out last, and each twinkles a little. */
export function drawStars(g: CanvasRenderingContext2D, s: Signals, horizon: number, out: number): void {
  if (out <= 0.01) return;
  const ms = s.still ? 0 : s.now;
  g.fillStyle = '#fff8e8';
  const a0 = g.globalAlpha;
  for (const st of STARS) {
    const a = out * (1 - st.y * 0.6) * (0.75 + 0.25 * Math.sin(ms / 900 + st.ph * 3));
    if (a <= 0.01) continue;
    g.globalAlpha = a0 * a;
    g.beginPath();
    g.arc(st.x * s.W, st.y * horizon * 0.95, st.r, 0, 7);
    g.fill();
  }
  if (!s.still && out > 0.35) drawShootingStar(g, s, horizon, out);
  g.globalAlpha = a0;
}
/** How long a shooting star's slot is, and how long one takes to cross the whole view, in ms. */
const METEOR_SLOT = 9000;
const METEOR_MS = 1800;
/**
 * Now and then, a shooting star: time is cut into slots, and each slot (seeded by its number, so
 * the same moment always shows the same sky) may have one. It never starts or stops in view: it
 * comes in past one side of the frame, falls at a slant right across it, and goes out past the
 * other, bright at its head with a fading tail.
 */
export function drawShootingStar(g: CanvasRenderingContext2D, s: Signals, horizon: number, out: number): void {
  const slot = Math.floor(s.now / METEOR_SLOT);
  const next = seeded(slot * 7919 + 13);
  if (next() > 0.3) return;
  const start = next() * (METEOR_SLOT - METEOR_MS);
  const k = (s.now - slot * METEOR_SLOT - start) / METEOR_MS;
  if (k <= 0 || k >= 1) return;
  const dir = next() < 0.5 ? -1 : 1;
  const slope = 0.12 + 0.22 * next();
  const tail = Math.min(s.W, s.H) * (0.18 + 0.1 * next());
  // from beyond one edge to beyond the other, the tail included, so it is whole as it enters and leaves
  const y0 = horizon * (0.02 + 0.3 * next());
  const x0 = dir > 0 ? -tail : s.W + tail;
  const run = s.W + tail * 2;
  const len = Math.hypot(run, run * slope);
  const dx = (dir * run) / len;
  const dy = (run * slope) / len;
  const hx = x0 + dir * run * k;
  const hy = y0 + run * slope * k;
  const fade = 0.85 * out;
  const gr = g.createLinearGradient(hx - dx * tail, hy - dy * tail, hx, hy);
  gr.addColorStop(0, 'rgba(255, 248, 232, 0)');
  gr.addColorStop(1, `rgba(255, 248, 232, ${fade})`);
  g.strokeStyle = gr;
  g.lineWidth = 1.4;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(hx - dx * tail, hy - dy * tail);
  g.lineTo(hx, hy);
  g.stroke();
}
/**
 * The sun's path, dotted. Each dot takes its ink as words do (legible.ts): light, dark, or a blend
 * of the two as the sky behind it passes between them, with a soft halo of the other.
 */
export function drawPath(g: CanvasRenderingContext2D, sun: Sun, horizon: number): void {
  const a0 = g.globalAlpha;
  const GAP = 9;
  let left = 0;
  let prev = sun.path(0);
  for (let k = 1; k <= 256; k++) {
    const p = sun.path(k / 256);
    const step = Math.hypot(p.x - prev.x, p.y - prev.y);
    left -= step;
    prev = p;
    if (left > 0 || p.y > horizon) continue;
    left = GAP;
    const under = mix(sun.sky.top, sun.sky.horizon, Math.max(0, Math.min(1, p.y / horizon)));
    // how much the light ink wins, as an amount rather than a choice. A dot is three discs: a dark
    // rim, a light disc, a dark centre. Light ink (w 1): the light disc is the dot, the rim its halo.
    // Dark ink (w 0): the centre is the dot, the light disc its halo. Between, each grows and fades
    // into the other, so along the sky and over the day it changes without a jump, and the middle
    // still reads (light ring on a dark centre).
    const lean = Math.log(contrast(LIGHT, under) / contrast(DARK, under));
    const w = smooth(-0.7, 0.7, lean);
    const disc = (colour: typeof LIGHT, r: number, alpha: number): void => {
      if (alpha <= 0.002) return;
      g.globalAlpha = a0 * alpha;
      g.fillStyle = css(colour);
      g.beginPath();
      g.arc(p.x, p.y, r, 0, 7);
      g.fill();
    };
    disc(DARK, 2.4, 0.3 * w);
    disc(LIGHT, 2.4 - 1.3 * w, 0.3 + 0.45 * w);
    disc(DARK, 1.1, 0.75 * (1 - w));
  }
  g.globalAlpha = a0;
}
/** The sun, its halo with the sound, and arcs rising from it after each strike. */
export function drawSun(g: CanvasRenderingContext2D, s: Signals, sun: Sun, accent: string): void {
  const a0 = g.globalAlpha;
  const { x, y, r } = sun;
  const gilded = css(sun.sky.sun);
  // the sun only crosses the sky and rings with the bell: nothing else moves it
  if (!s.still)
    for (const r0 of s.strikes) {
      const k = (s.now - r0) / 4200;
      g.strokeStyle = accent;
      g.lineWidth = 1.6;
      g.lineCap = 'round';
      for (const off of [0, 0.14, 0.28]) {
        const kk = k - off;
        if (kk <= 0 || kk >= 1) continue;
        g.globalAlpha = a0 * (1 - kk) * 0.55 * Math.min(1, kk * 12);
        g.beginPath();
        g.arc(x, y, r * 1.8 + kk * Math.min(s.W, s.H) * 0.22, Math.PI * 1.18, Math.PI * 1.82);
        g.stroke();
      }
    }
  g.globalAlpha = a0;
  g.fillStyle = gilded;
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  g.fill();
}
