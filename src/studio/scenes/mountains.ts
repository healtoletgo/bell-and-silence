// Mountains: three ranges of abstract peaks under the day (day.ts). The mountains never move: the
// sun lights the faces turned to it, the breath gathers mist in the valleys between the ranges, a
// bell sends a soft wave of light out across the peaks.

import { cssVar } from '../../dom.ts';
import { clamp01 } from '../../engine/math.ts';
import type { Signals } from '../scene.ts';
import { css, mix, type RGB, rgb, skyAt } from '../sky.ts';
import { bodyAt, drawBody, drawPath, drawSky, drawStars, SKY } from './circle.ts';

/** Stone through the day: the far range hazy and blue, the near one dark. */
const ROCK = { ...SKY, hills: [rgb('#8d9bb0'), rgb('#66758c'), rgb('#46546a')] as const };
const WHITE: RGB = [255, 255, 255];
const STEP = 3;
/** A triangle wave, 0..1, its top at t = 0.5. */
const tri = (t: number): number => 1 - 2 * Math.abs(t - Math.floor(t) - 0.5);
/**
 * A range's skyline at x: the two triangle waves of its peaks, and a third, smaller one that adds a
 * shoulder or notch between them (about two and a half times the corners of the peaks alone). Its
 * phase gives each range its own peaks.
 */
function peakY(x: number, W: number, y0: number, amp: number, phase: number): number {
  return bigY(x, W, y0, amp, phase) - amp * 0.12 * tri((x / W) * 11.3 + phase * 4.1);
}
/** The large peaks alone: which way a slope faces is theirs to say (the notches would stripe it). */
function bigY(x: number, W: number, y0: number, amp: number, phase: number): number {
  const u = x / W;
  return y0 - amp * (0.56 * tri(u * 2.3 + phase) + 0.32 * tri(u * 5.1 + phase * 2.7));
}

export function drawMountains(g: CanvasRenderingContext2D, s: Signals): void {
  const { W, H } = s;
  const a0 = g.globalAlpha;
  const horizon = H * 0.7;
  const e = s.breath.expansion;
  // the sun rises behind the far range: over its middle height, so a peak may hide it
  const sun = bodyAt(s, () => horizon - H * 0.1);
  const rock = skyAt(sun.sun.h, ROCK).hills;
  drawSky(g, s, sun, horizon);
  drawStars(g, s, horizon, sun.sky.stars);
  drawPath(g, sun, horizon);
  drawBody(g, s, sun, cssVar('--accent'));

  // how much light there is to fall on a face, and how it is shared by where the sun stands
  const daylight = clamp01(sun.height * 4) * sun.light;
  const east = clamp01(sun.x / W);
  const range = (y0: number, amp: number, phase: number, colour: RGB): void => {
    const body = new Path2D();
    // the faces turned left and the ones turned right, each run of a slope one shape; the two that meet
    // at a summit share the ridge that comes down from it, aslant, as rock folds (cut straight down, the
    // edge of the light was a column to the foot of the page)
    const left = new Path2D();
    const right = new Path2D();
    let run: Path2D | null = null;
    let summit = { x: 0, y: 0 };
    let px = 0;
    let py = peakY(0, W, y0, amp, phase);
    let pb = bigY(0, W, y0, amp, phase);
    const endRun = (): void => {
      if (!run) return;
      if (run === left) summit = { x: px, y: py };
      run.lineTo(summit.x + amp * 0.16, summit.y + amp * 0.95);
      run.closePath();
    };
    body.moveTo(0, H);
    body.lineTo(px, py);
    for (let x = STEP; x < W + STEP; x += STEP) {
      const y = peakY(x, W, y0, amp, phase);
      body.lineTo(x, y);
      const b = bigY(x, W, y0, amp, phase);
      const face = b < pb ? left : right;
      pb = b;
      if (face !== run) {
        endRun();
        run = face;
        face.moveTo(px, py);
        if (face === right) summit = { x: px, y: py };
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
          // a round pool on the peaks, gone by the range's foot
          g.save();
          g.clip(body);
          g.translate(front, y0 - amp * 0.45);
          g.scale(w, amp * 1.05);
          const wave = g.createRadialGradient(0, 0, 0, 0, 0, 1);
          wave.addColorStop(0, css(sun.sky.sun, 0.26));
          wave.addColorStop(0.5, css(sun.sky.sun, 0.09));
          wave.addColorStop(1, css(sun.sky.sun, 0));
          g.fillStyle = wave;
          g.fillRect(-1, -1, 2, 2);
          g.restore();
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
  mist(horizon + H * 0.02);
  range(horizon + H * 0.09, H * 0.15, 0.6, mid);
  mist(horizon + H * 0.12);
  range(horizon + H * 0.2, H * 0.12, 0.33, near);
  g.globalAlpha = a0;
}
