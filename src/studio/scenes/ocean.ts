// Ocean: the hills' sibling. The same day (day.ts) over a wide sky and a low, flat water horizon.
// The water is a few layered bands, not a simulation; its colours come from the sky's, so it is
// blue by day, warm at sunset and a silvery indigo at night. It rises a little with the breath,
// carries the sun's light as a broken path, the stars as fainter dashes, a ring after each strike,
// and a faint, broken reflection of the words (DESIGN.md, Living world).

import { cssVar } from '../../dom.ts';
import { smooth } from '../../engine/math.ts';
import type { Light, Signals } from '../scene.ts';
import { css, mix, type RGB, rgb } from '../sky.ts';
import { type Body, bodyAt, drawBody, drawPath, drawSky, drawStars, STARS, seeded } from './circle.ts';

const DEEP = rgb('#0b2c5e');
const INDIGO = rgb('#1b2149');
const SILVER = rgb('#8f97bd');
const WHITE = rgb('#ffffff');
/** How much shorter a reflection is than what it reflects (the water is seen at a low angle). */
const SQUASH = 0.5;
const BANDS = 6;

/**
 * The glints of the sun's path, the same every time (a fixed seed): depth (0 the horizon .. 1 the
 * near edge), place across the path (-1..1), length, and their own phase and pace.
 */
const GLINTS = (() => {
  const next = seeded(11);
  return Array.from({ length: 64 }, () => ({
    d: next() ** 1.25,
    u: next() * 2 - 1,
    len: 0.4 + next(),
    ph: next() * 6.283,
    pace: 0.6 + next() * 0.8,
  }));
})();

/** The words' face (styles.css, .player .media p), read once: it does not change. */
let face = '';

/** A wave line's height at x: two sines running against each other, longer and taller when near. */
/**
 * Each band's surface: a handful of swells, each with its own length, phase and pace, drawn from
 * a fixed seed as the glints are. Every swell travels and breathes (its height wanders) at its own
 * speed, so the outline never holds a shape: it is water, it all changes.
 */
const SWELLS = (() => {
  const next = seeded(23);
  return Array.from({ length: BANDS }, () =>
    Array.from({ length: 5 }, (_, j) => ({
      // longer swells carry the shape, shorter ones the chop on them
      cycles: (2.2 + next() * 1.6) * 1.75 ** j,
      share: 0.75 ** j,
      ph: next() * 6.283,
      pace: (0.6 + next() * 0.8) * (next() < 0.5 ? -1 : 1),
      breathe: 0.5 + next() * 0.8,
      bph: next() * 6.283,
    })),
  );
})();
/**
 * A band's surface at x. Parallax: the nearer the band, the longer its swells and the faster they
 * travel (the far water barely drifts), so the water moves within itself by depth.
 */
function waveY(x: number, W: number, band: number, near: number, amp: number, t: number): number {
  const swells = SWELLS[band] ?? [];
  const speed = (0.15 + 1.6 * near * near) / 1000;
  const stretch = 1 - 0.55 * near;
  let y = 0;
  let total = 0;
  for (const w of swells) {
    // each swell's height wanders between low and well up, so the crests differ along the band
    const height = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin((t / 1300) * w.breathe + w.bph));
    const v = Math.sin(
      (x / W) * w.cycles * stretch * Math.PI + w.ph + t * speed * w.pace * (1 + (0.15 * w.cycles) / 3),
    );
    // crests a little peaked and troughs a little broad, as water is (up is negative y)
    y += w.share * height * (v - 0.3 * (v * v - 0.5));
    total += w.share;
  }
  return (amp * 2.6 * y) / total;
}

/** The water itself: a gradient from the far colour to the near, and light crests layered on it. */
function drawWater(g: CanvasRenderingContext2D, s: Signals, sun: Body, surface: number, t: number): void {
  const { W, H } = s;
  const a0 = g.globalAlpha;
  const { sky } = sun;
  // the far water takes the horizon's light, the near water the height of the sky
  const far = mix(mix(mix(sky.horizon, sky.top, 0.45), sky.sun, 0.14 * sky.glow), SILVER, 0.16 * sky.stars);
  const near = mix(mix(sky.top, DEEP, 0.5), INDIGO, 0.5 * sky.stars);
  const crest = mix(sky.horizon, WHITE, 0.25);
  const wg = g.createLinearGradient(0, surface, 0, H);
  wg.addColorStop(0, css(far));
  wg.addColorStop(0.35, css(mix(far, near, 0.6)));
  wg.addColorStop(1, css(near));
  g.fillStyle = wg;
  g.fillRect(0, surface, W, H - surface);
  const depth = H - surface;
  for (let i = 1; i < BANDS; i++) {
    const k = i / BANDS;
    // nearer bands sit lower, stand taller and rise more with the breath
    // parallax: the far water rises a little with the breath, the near water far more
    const y0 = surface + depth * k ** 1.7 - s.breath.expansion * H * 0.13 * k ** 1.4;
    // and the swell itself grows with the inhale, the near swell most
    const amp = H * (0.002 + 0.016 * k * k) * (1 + 1.1 * s.breath.expansion);
    const span = depth * (0.06 + 0.2 * k);
    const bg = g.createLinearGradient(0, y0 - amp, 0, y0 + span);
    bg.addColorStop(0, css(crest, 0.05 + 0.1 * (1 - k)));
    bg.addColorStop(1, css(crest, 0));
    g.fillStyle = bg;
    g.globalAlpha = a0;
    g.beginPath();
    g.moveTo(0, H);
    for (let x = 0; x <= W + 6; x += 6) g.lineTo(x, y0 + waveY(x, W, i, k, amp, t));
    g.lineTo(W, H);
    g.closePath();
    g.fill();
  }
  g.globalAlpha = a0;
}

/** The stars in the water: every other one, a short dash, fainter than the star and never steady. */
function drawStarReflections(g: CanvasRenderingContext2D, s: Signals, horizon: number, surface: number, out: number) {
  if (out <= 0.01) return;
  const a0 = g.globalAlpha;
  g.fillStyle = '#fff8e8';
  for (let i = 0; i < STARS.length; i += 2) {
    const st = STARS[i];
    if (!st) continue;
    const y = surface + (horizon - st.y * horizon * 0.95) * SQUASH;
    if (y > s.H) continue;
    const t = s.still ? 0 : s.now;
    const a = out * 0.3 * (1 - st.y * 0.6) * (0.5 + 0.5 * Math.sin(t / 640 + st.ph * 5));
    if (a <= 0.01) continue;
    const w = 2 + st.r * 3;
    g.globalAlpha = a0 * a;
    g.fillRect(st.x * s.W - w / 2 + 2.5 * Math.sin(t / 1300 + st.ph), y, w, 1);
  }
  g.globalAlpha = a0;
}

/** The sun's light on the water: a soft glow where it meets the horizon, and the path of glints. */
function drawSunPath(g: CanvasRenderingContext2D, s: Signals, sun: Body, surface: number, t: number): void {
  // the path goes as the sun does: gone a little after it has set
  const strength = smooth(-0.12, 0.04, sun.height) * (0.35 + 0.65 * sun.light);
  if (strength <= 0.01) return;
  const a0 = g.globalAlpha;
  const depth = s.H - surface;
  const light = mix(sun.sky.sun, WHITE, 0.3);
  const R = sun.r * 7;
  const gl = g.createRadialGradient(sun.x, surface, 0, sun.x, surface, R);
  gl.addColorStop(0, css(sun.sky.sun, 0.3 * strength));
  gl.addColorStop(1, css(sun.sky.sun, 0));
  g.fillStyle = gl;
  g.fillRect(sun.x - R, surface, R * 2, Math.min(R, depth));
  g.strokeStyle = css(light);
  g.lineCap = 'round';
  for (const gt of GLINTS) {
    const twinkle = 0.5 + 0.5 * Math.sin((t / 700) * gt.pace + gt.ph);
    const a = strength * (1 - 0.7 * gt.u * gt.u) * (0.2 + 0.8 * twinkle) * (0.85 - 0.4 * gt.d);
    if (a <= 0.02) continue;
    // the path widens toward the viewer, and each glint drifts and bobs with the surface
    const x = sun.x + gt.u * sun.r * (0.8 + 5 * gt.d) + sun.r * 0.5 * Math.sin(t / 1500 + gt.ph * 2);
    const y = surface + 2 + gt.d * depth * 0.92 + (1 + 3 * gt.d) * Math.sin(t / 1700 + gt.ph);
    const half = sun.r * (0.25 + 1.2 * gt.d) * gt.len * (0.75 + 0.25 * Math.sin(t / 1100 + gt.ph * 3));
    g.globalAlpha = a0 * Math.min(1, a);
    g.lineWidth = 1 + 1.6 * gt.d;
    g.beginPath();
    g.moveTo(x - half, y);
    g.lineTo(x + half, y);
    g.stroke();
  }
  g.globalAlpha = a0;
}

/** A strike on the water: a faint ring opening under the sun, lying flat, gone in about 4 s. */
function drawRings(g: CanvasRenderingContext2D, s: Signals, sun: Body, surface: number): void {
  if (s.still) return;
  const a0 = g.globalAlpha;
  const cy = surface + (s.H - surface) * 0.24;
  g.strokeStyle = css(mix(sun.sky.sun, WHITE, 0.3));
  g.lineWidth = 1.2;
  for (const t0 of s.strikes) {
    const k = (s.now - t0) / 4000;
    if (k <= 0 || k >= 1) continue;
    const rx = sun.r * 2 + k * Math.min(s.W, s.H) * 0.3;
    g.globalAlpha = a0 * (1 - k) * 0.28 * Math.min(1, k * 12);
    g.beginPath();
    g.ellipse(sun.x, cy, rx, rx * 0.16, 0, 0, 7);
    g.stroke();
  }
  g.globalAlpha = a0;
}

/** Break the words into the lines they take in a box this wide (the font is already set). */
function wrap(g: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const longer = line ? `${line} ${word}` : word;
    if (line && g.measureText(longer).width > width + 1) {
      lines.push(line);
      line = word;
    } else line = longer;
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * The words in the water: upside down under where they stand, squashed, soft and very faint, and
 * drawn in thin strips each pushed a little sideways, so the surface breaks them.
 */
function drawWordsReflection(
  g: CanvasRenderingContext2D,
  s: Signals,
  ink: RGB,
  horizon: number,
  surface: number,
  t: number,
): void {
  const { text, box, opacity } = s.words;
  const alpha = 0.12 * opacity;
  if (!text || !box || alpha <= 0.004 || box.y >= horizon) return;
  face ||= cssVar('--f-accent') || 'sans-serif';
  const a0 = g.globalAlpha;
  const size = Math.min(36, Math.max(22, s.W * 0.04));
  g.font = `300 ${size}px ${face}`;
  const lines = wrap(g, text, box.w);
  const top = Math.max(surface, surface + (horizon - box.y - box.h) * SQUASH);
  const bottom = Math.min(s.H, surface + (horizon - box.y) * SQUASH);
  const strip = Math.max(5, (bottom - top) / 10);
  const mid = box.y + box.h / 2 - horizon;
  for (let y = top; y < bottom; y += strip) {
    // strips slide further apart the nearer they are
    const dx = (1.5 + (y - surface) * 0.03) * Math.sin(y * 0.11 + t / 900);
    g.save();
    g.beginPath();
    g.rect(box.x - 24, y, box.w + 48, Math.min(strip, bottom - y));
    g.clip();
    g.translate(dx, surface);
    g.scale(1, -SQUASH);
    g.globalAlpha = a0 * alpha;
    g.fillStyle = css(ink);
    g.shadowColor = css(ink);
    g.shadowBlur = 3;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (const [i, line] of lines.entries())
      g.fillText(line, box.x + box.w / 2, mid + (i - (lines.length - 1) / 2) * size * 1.4);
    g.restore();
  }
  g.globalAlpha = a0;
}

export function drawOcean(g: CanvasRenderingContext2D, s: Signals): Light {
  const { H } = s;
  const horizon = H * 0.62;
  // the breath lifts the water; the sun keeps its own horizon, so the day does not bob with it
  const surface = horizon - s.breath.expansion * H * 0.035;
  const t = s.still ? 0 : s.now;
  const sun = bodyAt(s, () => horizon);
  drawSky(g, s, sun, horizon);
  drawStars(g, s, horizon, sun.sky.stars);
  drawPath(g, sun, horizon);
  drawBody(g, s, sun, cssVar('--accent'));
  drawWater(g, s, sun, surface, t);
  drawStarReflections(g, s, horizon, surface, sun.sky.stars);
  drawSunPath(g, s, sun, surface, t);
  drawRings(g, s, sun, surface);
  drawWordsReflection(g, s, sun.sky.ink, horizon, surface, t);
  return { x: sun.x, y: sun.y, colour: sun.sky.sun, muted: mix(sun.sky.muted, sun.sky.sun, 0.2) };
}
