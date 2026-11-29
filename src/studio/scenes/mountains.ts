// Mountains: three ranges of abstract peaks under the day (day.ts). The mountains never move: the
// sun lights the faces turned to it, the breath gathers mist in the valleys between the ranges, a
// bell sends a soft wave of light out across the peaks, and the heart glows faintly in the far mist.

import { cssVar } from '../../dom.ts';
import type { Light, Signals } from '../scene.ts';
import { css, mix, type RGB, rgb, skyAt } from '../sky.ts';
import { DAY, drawPath, drawSky, drawStars, drawSun, sunAt } from './day.ts';

/** Stone through the day: the far range hazy and blue, the near one dark. */
const ROCK = { ...DAY, hills: [rgb('#8d9bb0'), rgb('#66758c'), rgb('#46546a')] as const };
const WHITE: RGB = [255, 255, 255];
const STEP = 6;
const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
/** A triangle wave, 0..1, its top at t = 0.5. */
const tri = (t: number): number => 1 - 2 * Math.abs(t - Math.floor(t) - 0.5);
/** A range's skyline at x: two triangle waves, its phase giving each range its own peaks. */
function peakY(x: number, W: number, y0: number, amp: number, phase: number): number {
  const u = x / W;
  return y0 - amp * (0.62 * tri(u * 2.3 + phase) + 0.38 * tri(u * 5.1 + phase * 2.7));
}

export function drawMountains(g: CanvasRenderingContext2D, s: Signals): Light {
  const { W, H } = s;
  const a0 = g.globalAlpha;
  const horizon = H * 0.7;
  const e = s.breath.expansion;
  // the sun rises behind the far range: over its middle height, so a peak may hide it
  const sun = sunAt(s, () => horizon - H * 0.1);
  const rock = skyAt(sun.height, ROCK).hills;
  drawSky(g, s, sun, horizon);
  drawStars(g, s, horizon, sun.sky.stars);
  drawPath(g, sun);
  drawSun(g, s, sun, cssVar('--accent'));

  // how much light there is to fall on a face, and how it is shared by where the sun stands
  const daylight = clamp01(sun.height * 4);
  const east = clamp01(sun.x / W);
  const range = (y0: number, amp: number, phase: number, colour: RGB): void => {
    const body = new Path2D();
    // the faces turned left and the ones turned right, each run of a slope one shape
    const left = new Path2D();
    const right = new Path2D();
    let run: Path2D | null = null;
    let runX = 0;
    let px = 0;
    let py = peakY(0, W, y0, amp, phase);
    const endRun = (): void => {
      if (!run) return;
      run.lineTo(px, H);
      run.lineTo(runX, H);
      run.closePath();
    };
    body.moveTo(0, H);
    body.lineTo(px, py);
    for (let x = STEP; x < W + STEP; x += STEP) {
      const y = peakY(x, W, y0, amp, phase);
      body.lineTo(x, y);
      const face = y < py ? left : right;
      if (face !== run) {
        endRun();
        run = face;
        runX = px;
        face.moveTo(px, py);
      }
      face.lineTo(x, y);
      px = x;
      py = y;
    }
    endRun();
    body.lineTo(px, H);
    body.closePath();
    g.globalAlpha = a0;
    g.fillStyle = css(colour);
    g.fill(body);
    // sunlight on the faces: strongest at the peaks, gone by the foot
    const lit = g.createLinearGradient(0, y0 - amp, 0, y0 + amp * 0.3);
    lit.addColorStop(0, css(sun.sky.sun, 0.34));
    lit.addColorStop(1, css(sun.sky.sun, 0));
    g.fillStyle = lit;
    g.globalAlpha = a0 * daylight * (1 - east);
    g.fill(left);
    g.globalAlpha = a0 * daylight * east;
    g.fill(right);
    // a bell: a soft wave of light leaving the sun both ways across the peaks
    if (!s.still)
      for (const t of s.strikes) {
        const k = (s.now - t) / 4200;
        if (k <= 0 || k >= 1) continue;
        g.globalAlpha = a0 * (1 - k) * Math.min(1, k * 8);
        const w = W * 0.14;
        for (const side of [-1, 1]) {
          const front = sun.x + side * k * W * 0.9;
          const wave = g.createLinearGradient(front - w, 0, front + w, 0);
          wave.addColorStop(0, css(sun.sky.sun, 0));
          wave.addColorStop(0.5, css(sun.sky.sun, 0.2));
          wave.addColorStop(1, css(sun.sky.sun, 0));
          g.fillStyle = wave;
          g.fill(body);
        }
      }
    g.globalAlpha = a0;
  };
  // valley mist: a soft band that gathers and rises with the breath, and settles
  const haze = mix(sun.sky.horizon, WHITE, 0.45);
  const mist = (base: number): number => {
    const y = base - e * H * 0.025;
    const t = H * (0.04 + 0.035 * e);
    const band = g.createLinearGradient(0, y - t, 0, y + t);
    band.addColorStop(0, css(haze, 0));
    band.addColorStop(0.5, css(haze, 0.16 + 0.34 * e));
    band.addColorStop(1, css(haze, 0));
    g.fillStyle = band;
    g.fillRect(0, y - t, W, t * 2);
    return y;
  };

  const [far, mid, near] = rock;
  range(horizon, H * 0.2, 0.15, far);
  const mistY = mist(horizon + H * 0.02);
  // the heart: a tiny glow in the far mist, under the sun
  if (s.heart.pulse > 0.003) {
    const x = Math.min(W * 0.9, Math.max(W * 0.1, sun.x));
    const r = Math.min(W, H) * 0.07;
    const glow = g.createRadialGradient(x, mistY, 0, x, mistY, r);
    glow.addColorStop(0, css(sun.sky.sun, 0.16 * s.heart.pulse));
    glow.addColorStop(1, css(sun.sky.sun, 0));
    g.fillStyle = glow;
    g.fillRect(x - r, mistY - r, r * 2, r * 2);
  }
  range(horizon + H * 0.09, H * 0.15, 0.6, mid);
  mist(horizon + H * 0.12);
  range(horizon + H * 0.2, H * 0.12, 0.33, near);
  g.globalAlpha = a0;
  return { x: sun.x, y: sun.y, colour: sun.sky.sun, muted: mix(sun.sky.muted, sun.sky.sun, 0.2) };
}
