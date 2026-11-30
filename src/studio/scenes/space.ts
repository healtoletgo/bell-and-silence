// Space: a deep dark with a few stars and soft fields of nebular colour. A distant luminous body
// crosses the whole frame slowly over the practice, in past the left edge and out past the right,
// and the colours turn from cool to warm with it. The breath swells the nebula's light, a bell
// sends rings out from the body, and its glow follows the sound.

import {
  cosmicRibbon,
  diffuseCloud,
  ghostlyVeil,
  hollowShell,
  type Nebula,
  spiralVortex,
  stellarPillars,
} from '../../nebula/index.ts';
import { drawMoon } from '../moon.ts';
import { between, drawNebulae } from '../nebulae.ts';
import type { Light, Signals } from '../scene.ts';
import { css, mix, type RGB, rgb } from '../sky.ts';
import { drawShootingStar, halfBody, MOON_SILVER, seeded } from './circle.ts';

const DEEP_TOP = [rgb('#04050d'), rgb('#0a0612')] as const;
const DEEP_BOTTOM = [rgb('#0a1024'), rgb('#160f26')] as const;
/** The same few stars every time: x, y 0..1 of the canvas, radius, twinkle phase. */
const FAR_STARS = (() => {
  const next = seeded(23);
  return Array.from({ length: 70 }, () => ({ x: next(), y: next(), r: 0.4 + next() * 0.9, ph: next() * 7 }));
})();
/** Where no nebula can be drawn (no WebGL2), the sky's colour instead: where each field lies, how wide (a share of the longer side), its colours over the practice. */
const FIELDS: readonly { x: number; y: number; r: number; from: RGB; to: RGB }[] = [
  { x: 0.28, y: 0.38, r: 0.42, from: rgb('#2c4f8f'), to: rgb('#5a3a86') },
  { x: 0.72, y: 0.62, r: 0.38, from: rgb('#1f6f78'), to: rgb('#7a3f66') },
  { x: 0.55, y: 0.22, r: 0.3, from: rgb('#4b3f8c'), to: rgb('#8a5a4a') },
];
/**
 * The nebulae: each practice has its own sky (by its seed), the same every time it plays; their
 * colours turn warmer over the practice, and they cross a little of the sky as it goes.
 */
interface Placed {
  family: (seed: number) => Nebula;
  seed: number;
  x: number;
  y: number;
  size: number;
  aspect: number;
  glow: number;
}
const SKIES: readonly (readonly Placed[])[] = [
  [
    { family: diffuseCloud, seed: 11, x: 0.3, y: 0.36, size: 0.36, aspect: 1.3, glow: 0.55 },
    { family: cosmicRibbon, seed: 5, x: 0.68, y: 0.64, size: 0.42, aspect: 1.6, glow: 0.65 },
  ],
  [
    { family: hollowShell, seed: 4, x: 0.66, y: 0.4, size: 0.26, aspect: 1, glow: 0.6 },
    { family: ghostlyVeil, seed: 9, x: 0.35, y: 0.7, size: 0.5, aspect: 2.2, glow: 0.4 },
  ],
  [{ family: spiralVortex, seed: 6, x: 0.4, y: 0.42, size: 0.34, aspect: 1.1, glow: 0.55 }],
  [
    { family: stellarPillars, seed: 2, x: 0.62, y: 0.55, size: 0.42, aspect: 1, glow: 0.7 },
    { family: diffuseCloud, seed: 23, x: 0.25, y: 0.3, size: 0.25, aspect: 1.2, glow: 0.4 },
  ],
  [{ family: cosmicRibbon, seed: 17, x: 0.5, y: 0.5, size: 0.5, aspect: 1.8, glow: 0.6 }],
  // a quiet sky: only a faint veil
  [{ family: ghostlyVeil, seed: 31, x: 0.5, y: 0.4, size: 0.55, aspect: 2, glow: 0.3 }],
];
/** Each sky's nebulae, made once from their families. */
const made = SKIES.map((sky) => sky.map((p) => ({ p, n: p.family(p.seed) })));
/** Warmer, toward the end: the colours the gas turns to. */
const WARM = { outer: '#7a3f66', inner: '#ffd6ae' } as const;
function nebulae(seed: number, progress: number): Nebula[] {
  const drift = (progress - 0.5) * 0.12;
  const sky = made[seed % made.length] ?? [];
  return sky.map(({ p, n }) => ({
    ...n,
    place: { ...n.place, x: p.x + drift, y: p.y, size: p.size, aspect: p.aspect },
    colour: {
      ...n.colour,
      outer: between(n.colour.outer, WARM.outer, progress * 0.6),
      inner: between(n.colour.inner, WARM.inner, progress * 0.5),
      glow: p.glow,
    },
  }));
}
const BODY = [rgb('#dfe8ff'), rgb('#ffd9b0')] as const;

/** The deep itself (its dark and its stars), turning slowly with the practice: what lies behind anything in space. */
export function drawDeep(g: CanvasRenderingContext2D, s: Signals): RGB {
  const { W, H } = s;
  const a0 = g.globalAlpha;
  const bottom = mix(DEEP_BOTTOM[0], DEEP_BOTTOM[1], s.progress);
  const dark = g.createLinearGradient(0, 0, 0, H);
  dark.addColorStop(0, css(mix(DEEP_TOP[0], DEEP_TOP[1], s.progress)));
  dark.addColorStop(1, css(bottom));
  g.fillStyle = dark;
  g.fillRect(0, 0, W, H);
  const ms = s.still ? 0 : s.now;
  g.fillStyle = '#f4f1ff';
  for (const st of FAR_STARS) {
    g.globalAlpha = a0 * (0.35 + 0.4 * st.r) * (0.8 + 0.2 * Math.sin(ms / 1300 + st.ph * 3));
    g.beginPath();
    g.arc(st.x * W, st.y * H, st.r, 0, 7);
    g.fill();
  }
  g.globalAlpha = a0;
  // now and then a shooting star, as under the night sky (its start in the upper part of the frame)
  if (!s.still) drawShootingStar(g, s, H * 0.6, 1);
  return bottom;
}

export function drawSpace(g: CanvasRenderingContext2D, s: Signals): Light {
  const { W, H } = s;
  const a0 = g.globalAlpha;
  const e = s.breath.expansion;
  const dark = drawDeep(g, s);
  // the nebula: its gas swells and brightens with the breath; without WebGL2, soft fields of colour
  if (!drawNebulae(g, nebulae(s.seed, s.progress), s)) drawFields(g, s, e);
  // the body: crossing a shallow arc, cool at first and warm by the end; by Night it is the moon,
  // silver throughout. It comes in past the left edge at the start and goes out past the right at
  // the end, its glow and all
  const moon = halfBody(s) === 'moon';
  const colour = moon ? MOON_SILVER : mix(BODY[0], BODY[1], s.progress);
  const r = Math.max(7, Math.min(W, H) * 0.02);
  // its glow, with the sound
  const R = r * 7;
  const x = -R + (W + 2 * R) * s.progress;
  const y = H * (0.44 - 0.12 * Math.sin(Math.PI * s.progress));
  const glow = g.createRadialGradient(x, y, r * 0.5, x, y, R);
  glow.addColorStop(0, css(colour, Math.min(1, 0.3 + 0.3 * s.level * s.level)));
  glow.addColorStop(1, css(colour, 0));
  g.fillStyle = glow;
  g.fillRect(x - R, y - R, R * 2, R * 2);
  // a bell: rings of light widening from it
  if (!s.still) {
    g.strokeStyle = css(colour);
    g.lineWidth = 1.4;
    for (const t of s.strikes) {
      const k = (s.now - t) / 5200;
      for (const off of [0, 0.14, 0.28]) {
        const kk = k - off;
        if (kk <= 0 || kk >= 1) continue;
        g.globalAlpha = a0 * (1 - kk) * 0.5 * Math.min(1, kk * 12);
        g.beginPath();
        g.arc(x, y, r * 1.8 + kk * Math.min(W, H) * 0.32, 0, 7);
        g.stroke();
      }
    }
  }
  g.globalAlpha = a0;
  if (moon) drawMoon(g, x, y, r * 1.6, s.moon);
  else {
    g.fillStyle = css(colour);
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.fill();
  }
  return { x, y, colour, muted: mix(colour, dark, 0.4) };
}

/** The sky's colour where no nebula can be drawn: fields that widen and brighten with the breath. */
function drawFields(g: CanvasRenderingContext2D, s: Signals, e: number): void {
  const { W, H } = s;
  const side = Math.max(W, H);
  for (const f of FIELDS) {
    const c = mix(f.from, f.to, s.progress);
    const r = side * f.r * (0.9 + 0.2 * e);
    const x = f.x * W;
    const y = f.y * H;
    const field = g.createRadialGradient(x, y, 0, x, y, r);
    field.addColorStop(0, css(c, 0.14 + 0.13 * e));
    field.addColorStop(0.5, css(c, 0.05 + 0.05 * e));
    field.addColorStop(1, css(c, 0));
    g.fillStyle = field;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
}
