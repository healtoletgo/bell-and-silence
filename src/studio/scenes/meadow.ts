// Meadow: nearly flat land and its grass under the day (day.ts). The breath is a wind: every blade
// bends with the expansion and stands again as it empties. A bell sends a wave of light through
// the grass toward us, and the heart is a faint glow in the grass under the sun.

import { cssVar } from '../../dom.ts';
import type { Light, Signals } from '../scene.ts';
import { css, mix } from '../sky.ts';
import { drawPath, drawSky, drawStars, drawSun, ridgeY, seeded, sunAt } from './day.ts';

/** How near a blade is decides its band: the blades of a band are drawn as one stroke. */
const BANDS = 4;
/** The same grass every time: x 0..1, depth 0 (the horizon) .. 1 (at our feet), height, own give. */
const BLADES = (() => {
  const next = seeded(11);
  return Array.from({ length: 340 }, () => ({ x: next(), d: next(), h: 0.7 + next() * 0.6, give: 0.8 + next() * 0.4 }));
})();

export function drawMeadow(g: CanvasRenderingContext2D, s: Signals): Light {
  const { W, H } = s;
  const a0 = g.globalAlpha;
  const horizon = H * 0.74;
  const field = H - horizon;
  const far = (x: number): number => ridgeY(x, W, horizon, H * 0.012, 0.9);
  const sun = sunAt(s, far);
  drawSky(g, s, sun, horizon);
  drawStars(g, s, horizon, sun.sky.stars);
  drawPath(g, sun, horizon);
  drawSun(g, s, sun, cssVar('--accent'));

  const [pale, green, deep] = sun.sky.hills;
  const land = (lift: (x: number) => number, fill: string | CanvasGradient): void => {
    g.fillStyle = fill;
    g.beginPath();
    g.moveTo(0, H);
    for (let x = 0; x <= W; x += 8) g.lineTo(x, lift(x));
    g.lineTo(W, H);
    g.closePath();
    g.fill();
  };
  land(far, css(pale));
  const near = g.createLinearGradient(0, horizon + H * 0.05, 0, H);
  near.addColorStop(0, css(green));
  near.addColorStop(1, css(deep));
  land((x) => ridgeY(x, W, horizon + H * 0.06, H * 0.01, 2.4), near);

  // the heart: a small glow lying in the grass under the sun
  if (s.heart.pulse > 0.003) {
    const r = Math.min(W, H) * 0.16;
    g.save();
    g.translate(sun.x, horizon + H * 0.05);
    g.scale(1, 0.3);
    const glow = g.createRadialGradient(0, 0, 0, 0, 0, r);
    glow.addColorStop(0, css(sun.sky.sun, 0.14 * s.heart.pulse));
    glow.addColorStop(1, css(sun.sky.sun, 0));
    g.fillStyle = glow;
    g.fillRect(-r, -r, r * 2, r * 2);
    g.restore();
  }

  // the grass: one wind for every blade (the breath), each giving a little more or less
  const wind = s.breath.expansion * 0.55;
  const air = s.still ? 0 : s.now / 2600;
  const bands = Array.from({ length: BANDS }, () => new Path2D());
  for (const b of BLADES) {
    const x = b.x * W;
    const y = far(x) + field * b.d ** 1.6 * 1.03;
    const h = H * (0.012 + 0.07 * b.d) * b.h;
    const lean = wind * b.give + (s.still ? 0 : 0.03 * Math.sin(air + b.x * 5));
    const band = bands[Math.min(BANDS - 1, Math.floor(b.d * BANDS))];
    if (!band) continue;
    band.moveTo(x, y);
    band.quadraticCurveTo(x, y - h * 0.55, x + lean * h, y - h * (1 - 0.35 * lean * lean));
  }
  g.lineCap = 'round';
  const widthOf = (i: number): number => 1 + i * 0.5;
  bands.forEach((band, i) => {
    g.strokeStyle = css(mix(mix(pale, deep, i / (BANDS - 1)), sun.sky.sun, 0.2));
    g.lineWidth = widthOf(i);
    g.stroke(band);
  });
  // a bell: a wave of light through the grass, from the horizon toward us
  if (!s.still)
    for (const t of s.strikes) {
      const k = (s.now - t) / 4200;
      if (k <= 0 || k >= 1) continue;
      const front = horizon + k * field * 1.1;
      const w = H * 0.04 * (1 + 2 * k);
      const wave = g.createLinearGradient(0, front - w, 0, front + w);
      wave.addColorStop(0, css(sun.sky.sun, 0));
      wave.addColorStop(0.5, css(sun.sky.sun, 0.7));
      wave.addColorStop(1, css(sun.sky.sun, 0));
      g.strokeStyle = wave;
      g.globalAlpha = a0 * (1 - k) * Math.min(1, k * 10);
      bands.forEach((band, i) => {
        g.lineWidth = widthOf(i);
        g.stroke(band);
      });
    }
  g.globalAlpha = a0;
  return { x: sun.x, y: sun.y, colour: sun.sky.sun, muted: mix(sun.sky.muted, sun.sky.sun, 0.2) };
}
