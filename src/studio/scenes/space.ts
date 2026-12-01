// Space: a deep dark with the real stars and soft fields of nebular colour. A distant luminous body
// crosses the whole frame slowly over the practice, in past the left edge and out past the right,
// and the colours turn from cool to warm with it. The breath swells the nebula's light, a bell
// sends rings out from the body, and its glow follows the sound.

import {
  cosmicRibbon,
  diffuseCloud,
  ghostlyVeil,
  hollowShell,
  type Nebula,
  random,
  spiralVortex,
  stellarPillars,
} from '../../nebula/index.ts';
import { drawMoon } from '../moon.ts';
import { between, drawNebulae } from '../nebulae.ts';
import type { Light, Signals } from '../scene.ts';
import { css, mix, type RGB, rgb } from '../sky.ts';
import { drawShootingStar, halfBody, MOON_SILVER } from './circle.ts';
import { drawStars, FAR_DRIFT, wrap } from './stars.ts';

const DEEP_TOP = [rgb('#04050d'), rgb('#0a0612')] as const;
const DEEP_BOTTOM = [rgb('#0a1024'), rgb('#160f26')] as const;
/** Where no nebula can be drawn (no WebGL2), the sky's colour instead: where each field lies, how wide (a share of the longer side), its colours over the practice. */
const FIELDS: readonly { x: number; y: number; r: number; from: RGB; to: RGB }[] = [
  { x: 0.28, y: 0.38, r: 0.42, from: rgb('#2c4f8f'), to: rgb('#5a3a86') },
  { x: 0.72, y: 0.62, r: 0.38, from: rgb('#1f6f78'), to: rgb('#7a3f66') },
  { x: 0.55, y: 0.22, r: 0.3, from: rgb('#4b3f8c'), to: rgb('#8a5a4a') },
];
/**
 * The nebulae: a sky of its own each time a practice plays, composed from the play's seed (Signals
 * seed): one or two, of any family, placed, sized and lit by chance; now and then only a faint veil,
 * for the empty sky's sake. Their colours turn warmer over the practice, and they drift with the
 * farthest stars.
 */
interface Placed {
  n: Nebula;
  x: number;
  y: number;
  size: number;
  aspect: number;
  glow: number;
}
type Family = (seed: number) => Nebula;
/** The families, and the shape each is best seen at: how much wider than tall. */
const FAMILY: readonly { make: Family; aspect: readonly [number, number] }[] = [
  { make: diffuseCloud, aspect: [1.1, 1.4] },
  { make: cosmicRibbon, aspect: [1.5, 2] },
  { make: hollowShell, aspect: [1, 1.1] },
  { make: spiralVortex, aspect: [1, 1.2] },
  { make: stellarPillars, aspect: [1, 1.1] },
  { make: ghostlyVeil, aspect: [1.8, 2.4] },
];
function compose(seed: number): Placed[] {
  const r = random(seed);
  const span = (lo: number, hi: number): number => lo + (hi - lo) * r();
  const of = (i: number): (typeof FAMILY)[number] => FAMILY[i % FAMILY.length] as (typeof FAMILY)[number];
  // a quiet sky: only a faint veil
  if (r() < 1 / 7) {
    const v = of(5);
    return [
      {
        n: v.make(Math.floor(r() * 1e6)),
        x: span(0.35, 0.65),
        y: span(0.3, 0.5),
        size: 0.55,
        aspect: span(...v.aspect),
        glow: 0.3,
      },
    ];
  }
  const first = Math.floor(r() * FAMILY.length);
  const a = of(first);
  const left = r() < 0.5;
  const sky: Placed[] = [
    {
      n: a.make(Math.floor(r() * 1e6)),
      x: left ? span(0.25, 0.45) : span(0.55, 0.75),
      y: span(0.32, 0.62),
      size: span(0.32, 0.5),
      aspect: span(...a.aspect),
      glow: span(0.5, 0.7),
    },
  ];
  // a second, smaller, of another family, on the other side
  if (r() < 0.6) {
    const b = of(first + 1 + Math.floor(r() * (FAMILY.length - 1)));
    sky.push({
      n: b.make(Math.floor(r() * 1e6)),
      x: left ? span(0.6, 0.8) : span(0.2, 0.4),
      y: span(0.3, 0.7),
      size: span(0.22, 0.36),
      aspect: span(...b.aspect),
      glow: span(0.35, 0.55),
    });
  }
  return sky;
}
/** The sky of the play now showing, composed once for its seed. */
let made: { seed: number; sky: Placed[] } | null = null;
const skyOf = (seed: number): Placed[] => {
  if (made?.seed !== seed) made = { seed, sky: compose(seed) };
  return made.sky;
};
/** Warmer, toward the end: the colours the gas turns to. */
const WARM = { outer: '#7a3f66', inner: '#ffd6ae' } as const;
function nebulae(s: Signals): Nebula[] {
  const { seed, progress } = s;
  // they drift with the farthest stars, a share of the width; gone past one side, back in at the other
  const drift = s.still ? 0 : (s.at * FAR_DRIFT * Math.min(s.W, s.H)) / Math.max(1, s.W);
  return skyOf(seed).map((p) => ({
    ...p.n,
    place: { ...p.n.place, x: wrap(p.x + drift, -0.6, 2.2), y: p.y, size: p.size, aspect: p.aspect },
    colour: {
      ...p.n.colour,
      outer: between(p.n.colour.outer, WARM.outer, progress * 0.6),
      inner: between(p.n.colour.inner, WARM.inner, progress * 0.5),
      glow: p.glow,
    },
  }));
}
const BODY = [rgb('#dfe8ff'), rgb('#ffd9b0')] as const;

/** The deep itself (its dark and the real stars of the winter sky), turning slowly with the practice: what lies behind anything in space. */
export function drawDeep(g: CanvasRenderingContext2D, s: Signals): RGB {
  const { W, H } = s;
  const bottom = mix(DEEP_BOTTOM[0], DEEP_BOTTOM[1], s.progress);
  const dark = g.createLinearGradient(0, 0, 0, H);
  dark.addColorStop(0, css(mix(DEEP_TOP[0], DEEP_TOP[1], s.progress)));
  dark.addColorStop(1, css(bottom));
  g.fillStyle = dark;
  g.fillRect(0, 0, W, H);
  // the real stars, in layers by their distance, drifting against each other
  drawStars(g, s);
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
  if (!drawNebulae(g, nebulae(s), s)) drawFields(g, s, e);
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
