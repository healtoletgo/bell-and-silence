// The circle every landscape lives on: the sun and the moon go round it opposite each other, a
// little apart, so only one is up at a time: the sun rises, crosses and sets; a while after, the
// moon rises, crosses and sets; a while after, the sun rises. A session is half of it: Day from
// sunrise to after sunset, Night from dusk through the moon to before dawn (DESIGN.md, Day and
// night). The sky's colours follow the sun's height, the moon's light lifts the night a little,
// and the stars come out when the sun is down. Scenes are given their place on the circle
// (Signals.circle) and never ask which half it is.

import { smooth } from '../../engine/math.ts';
import { drawMoon, litFraction } from '../moon.ts';
import type { Signals } from '../scene.ts';
import { contrast, css, mix, type Palette, page, type RGB, rgb, type Sky, skyAt } from '../sky.ts';
import { drawStars as drawRealStars } from './stars.ts';

/** The two tones of the path's dots. */
const LIGHT: RGB = rgb('#f7f2e6');
const DARK: RGB = rgb('#1f2619');

/** The sky's own palette: a luminous blue, not the theme's. */
export const SKY: Palette = {
  sky1: rgb('#245c9e'),
  sky2: rgb('#9cc6e6'),
  hills: [rgb('#86a56c'), rgb('#62875a'), rgb('#4a6d43')],
  sun: rgb('#fff0c4'),
};
/** A gentle ridge line at x: two sines, its phase giving each layer its own shape. */
export function ridgeY(x: number, W: number, y0: number, amp: number, phase: number): number {
  return (
    y0 + amp * Math.sin((x / W) * Math.PI * 1.6 + phase) + amp * 0.4 * Math.sin((x / W) * Math.PI * 3.3 + phase * 2)
  );
}
/**
 * Where on the circle each rises and sets (0..1 round it): each is up for its whole half, the sun
 * rising as Day begins and setting as it ends, the moon the same for Night. A session draws only
 * its own half's body, so the two are never seen together; the sky's glow at either end is the
 * sun's, just under the horizon (a sunset glow as Night begins, a sunrise glow as it ends).
 */
const SUN_ARC = { rise: 0, set: 0.5 };
const MOON_ARC = { rise: 0.5, set: 1 };
/** How high a body stands at `at` on the circle: 1 at its top, 0 on the horizon, -1 at its lowest. */
function heightOn(arc: { rise: number; set: number }, at: number): { h: number; u: number; up: number } {
  const up = arc.set - arc.rise;
  const u = (((at - arc.rise) % 1) + 1) % 1;
  return { h: u <= up ? Math.sin((Math.PI * u) / up) : -Math.sin((Math.PI * (u - up)) / (1 - up)), u, up };
}
export const MOON_SILVER = rgb('#e4e9f2');
/**
 * The body of the half a session plays: Day's sun or Night's moon. Taken from where it began, so
 * its very end (the circle back at 0) is still its own half.
 */
export function halfBody(s: Signals): 'sun' | 'moon' {
  // a session begins at 0 (Day) or ½ (Night) on the circle
  const began = Math.round(2 * (s.circle - s.progress / 2));
  return ((began % 2) + 2) % 2 === 0 ? 'sun' : 'moon';
}

/**
 * The light in the sky over a horizon at `horizonAt(x)`: the body that is up (or, when neither is,
 * the sun, under the horizon), what the sky is, and the path the half's body takes.
 */
export interface Body {
  kind: 'sun' | 'moon';
  x: number;
  y: number;
  r: number;
  /** its centre's height over the horizon as a share of its highest (1 at its top, below 0 set) */
  height: number;
  /** how much light it gives, the sun's being 1 (the moon's by its phase) */
  light: number;
  /** the moon's phase (0 new, 0.5 full); the sun's is 0 */
  phase: number;
  /** the sky; its `sun` is this body's colour */
  sky: Sky;
  /** where the sun is, set or not, for the glow it leaves */
  sun: { x: number; y: number; r: number; h: number; colour: RGB };
  /** the path this half's body takes, for drawing it dotted: x and y at k in 0..1 of the session */
  path: (k: number) => { x: number; y: number };
}
export function bodyAt(s: Signals, horizonAt: (x: number) => number): Body {
  const { W, H } = s;
  const cx = W / 2;
  const rx = Math.min(W * 0.42, 520);
  const ry = Math.min(H * 0.42, 340);
  const r = Math.max(12, Math.min(W, H) * 0.028);
  const tall = page.lift ?? ry * 0.92;
  const lift = page.crown == null ? tall : Math.max(r * 3, Math.min(tall, horizonAt(cx) - page.crown));
  // where a body is at `at`: across its arc while up; under the horizon at the side it set or will rise
  const place = (body: { rise: number; set: number }, when: number): { x: number; y: number; h: number } => {
    const { h, u, up } = heightOn(body, when);
    const x = u <= up ? cx - rx * Math.cos((Math.PI * u) / up) : u - up < (1 - up) / 2 ? cx + rx : cx - rx;
    // once set it sinks out of sight at once (its whole disc under the horizon within a moment),
    // so the glow it leaves stays but the body is not seen
    const sink = h < 0 ? Math.min(1, -h / 0.02) * r * 1.4 : 0;
    return { x, y: horizonAt(x) - h * lift + sink, h };
  };
  const at = s.circle;
  const sun = place(SUN_ARC, at);
  const moon = place(MOON_ARC, at);
  const moonLight = 0.12 + 0.3 * litFraction(s.moon);
  // the sky is the sun's, lifted a little by a moon that is up
  const sky = skyAt(sun.h, SKY);
  const sunColour = sky.sun;
  const lift_ = Math.max(0, moon.h) * moonLight * smooth(0.05, -0.2, sun.h);
  const night: Sky = {
    ...sky,
    top: mix(sky.top, MOON_SILVER, 0.07 * lift_),
    horizon: mix(sky.horizon, MOON_SILVER, 0.12 * lift_),
    stars: sky.stars * (1 - 0.4 * lift_),
  };
  // this half's body: Day's is the sun, Night's the moon
  const half = halfBody(s) === 'sun' ? 0 : 0.5;
  const arc = half ? MOON_ARC : SUN_ARC;
  const path = (k: number): { x: number; y: number } => place(arc, half + k / 2);
  const glow = { x: sun.x, y: sun.y, r, h: sun.h, colour: sunColour };
  if (halfBody(s) === 'moon')
    return {
      kind: 'moon',
      x: moon.x,
      y: moon.y,
      r,
      height: moon.h,
      light: moonLight,
      phase: s.moon,
      sky: { ...night, sun: MOON_SILVER },
      sun: glow,
      path,
    };
  return { kind: 'sun', x: sun.x, y: sun.y, r, height: sun.h, light: 1, phase: 0, sky: night, sun: glow, path };
}
/** The sky: its gradient down to the horizon, the warm glow round a low sun, and a moon's halo. */
export function drawSky(g: CanvasRenderingContext2D, s: Signals, body: Body, horizon: number): void {
  const sg = g.createLinearGradient(0, 0, 0, horizon);
  sg.addColorStop(0, css(body.sky.top));
  if (body.sky.mid) sg.addColorStop(0.55, css(body.sky.mid));
  sg.addColorStop(1, css(body.sky.horizon));
  g.fillStyle = sg;
  g.fillRect(0, 0, s.W, s.H);
  const sun = body.sun;
  if (body.sky.glow > 0.01) {
    const R = Math.max(s.W, s.H) * 0.6;
    const gl = g.createRadialGradient(sun.x, sun.y, sun.r, sun.x, sun.y, R);
    gl.addColorStop(0, css(sun.colour, 0.45 * body.sky.glow));
    gl.addColorStop(1, css(sun.colour, 0));
    g.fillStyle = gl;
    g.fillRect(0, 0, s.W, s.H);
  }
  if (body.kind === 'moon' && body.height > -0.05) {
    const R = body.r * 9;
    const halo = g.createRadialGradient(body.x, body.y, body.r, body.x, body.y, R);
    halo.addColorStop(0, css(MOON_SILVER, 0.22 * body.light));
    halo.addColorStop(1, css(MOON_SILVER, 0));
    g.fillStyle = halo;
    g.fillRect(body.x - R, body.y - R, 2 * R, 2 * R);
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
/** The real stars over the sky, `out` 0..1 of the way out; the low ones show less, and now and then one falls. */
export function drawStars(g: CanvasRenderingContext2D, s: Signals, horizon: number, out: number): void {
  if (out <= 0.01) return;
  drawRealStars(g, s, { view: 'ground', h: horizon * 0.95, out, fade: 0.6 });
  if (!s.still && out > 0.35) drawShootingStar(g, s, horizon, out);
}
/** How long a shooting star's slot is, and how long one takes to cross, in ms. */
const METEOR_SLOT = 9000;
const METEOR_MS = 1100;
/**
 * Now and then, a shooting star: time is cut into slots, and each slot (seeded by its number, so
 * the same moment always shows the same sky) may have one, starting somewhere in the upper sky and
 * falling at a slant, bright at its head with a fading tail.
 */
export function drawShootingStar(g: CanvasRenderingContext2D, s: Signals, horizon: number, out: number): void {
  const slot = Math.floor(s.now / METEOR_SLOT);
  const next = seeded(slot * 7919 + 13);
  if (next() > 0.3) return;
  const start = next() * (METEOR_SLOT - METEOR_MS);
  const k = (s.now - slot * METEOR_SLOT - start) / METEOR_MS;
  if (k <= 0 || k >= 1) return;
  const x0 = s.W * (0.15 + 0.7 * next());
  const y0 = horizon * (0.05 + 0.35 * next());
  const dir = next() < 0.5 ? -1 : 1;
  const len = Math.min(s.W, s.H) * (0.25 + 0.15 * next());
  const angle = 0.35 + 0.3 * next();
  const dx = Math.cos(angle) * dir;
  const dy = Math.sin(angle);
  // the head moves along its line; the tail trails behind it; it brightens, then fades out
  const head = len * k;
  const tail = Math.min(head, len * 0.35);
  const hx = x0 + dx * head;
  const hy = y0 + dy * head;
  const fade = Math.sin(Math.PI * k) * out;
  const gr = g.createLinearGradient(hx - dx * tail, hy - dy * tail, hx, hy);
  gr.addColorStop(0, 'rgba(255, 248, 232, 0)');
  gr.addColorStop(1, `rgba(255, 248, 232, ${0.85 * fade})`);
  g.strokeStyle = gr;
  g.lineWidth = 1.4;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(hx - dx * tail, hy - dy * tail);
  g.lineTo(hx, hy);
  g.stroke();
}
/**
 * The sun's path, dotted. Each dot takes its ink from the sky behind it: light, dark, or a blend
 * of the two as the sky behind it passes between them, with a soft halo of the other.
 */
export function drawPath(g: CanvasRenderingContext2D, sun: Body, horizon: number): void {
  if (!page.sun) return;
  const was = g.globalAlpha;
  // it steps back while words are read
  const a0 = was * (1 - 0.35 * page.dim);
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
  g.globalAlpha = was;
}
/** The body that is up (the sun, or the moon in its phase), and arcs rising from it after each strike. */
export function drawBody(g: CanvasRenderingContext2D, s: Signals, sun: Body, accent: string): void {
  if (!page.sun) return;
  const a0 = g.globalAlpha;
  const { x, y, r } = sun;
  const gilded = css(sun.sky.sun);
  // the sun only crosses the sky and rings with the bell: nothing else moves it
  // words have the sky (page.crown): the rings leave the sun downward, over the land
  const [from, to] = page.crown != null ? [0.18, 0.82] : [1.18, 1.82];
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
        g.arc(x, y, r * 1.8 + kk * Math.min(s.W, s.H) * 0.22, Math.PI * from, Math.PI * to);
        g.stroke();
      }
    }
  g.globalAlpha = a0;
  if (sun.kind === 'moon') {
    drawMoon(g, x, y, r, sun.phase);
    return;
  }
  g.fillStyle = gilded;
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  g.fill();
}
