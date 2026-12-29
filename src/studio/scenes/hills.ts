// Rolling hills: the default scene. The sky and the sun of the day (day.ts) over three layers of
// hills; the hills swell with the breath (each layer its own amount, so the land has depth).

import { cssVar } from '../../dom.ts';
import type { Light, Signals } from '../scene.ts';
import { css, mix, type RGB } from '../sky.ts';
import { bodyAt, drawBody, drawPath, drawSky, drawStars, ridgeY } from './circle.ts';

export function drawHills(g: CanvasRenderingContext2D, s: Signals): Light {
  const { W, H } = s;
  const a0 = g.globalAlpha;
  const horizon = H * 0.7;
  // the breath swells the land: the far hill least, the near hill most
  const swell = s.breath.expansion * H;
  const ridge = (x: number): number => ridgeY(x, W, horizon - 4 - swell * 0.024, H * 0.035, 0.6);
  const sun = bodyAt(s, (x) => ridgeY(x, W, horizon - 4, H * 0.035, 0.6));
  drawSky(g, s, sun, horizon);
  drawStars(g, s, horizon, sun.sky.stars);
  drawPath(g, sun, horizon);
  drawBody(g, s, sun, cssVar('--accent'));
  const hill = (lift: (x: number) => number, color: RGB, a: number): void => {
    g.fillStyle = css(color);
    g.globalAlpha = a0 * a;
    g.beginPath();
    g.moveTo(0, H);
    // to the very edge: a width that is no multiple of the step left a sliver of sky there
    for (let x = 0; x < W; x += 8) g.lineTo(x, lift(x));
    g.lineTo(W, lift(W));
    g.lineTo(W, H);
    g.closePath();
    g.fill();
  };
  const [far, mid, near] = sun.sky.hills;
  hill(ridge, far, 1);
  hill((x) => ridgeY(x, W, horizon + H * 0.08 - swell * 0.044, H * 0.03 * (1 + 0.5 * s.breath.expansion), 2.1), mid, 1);
  hill(
    (x) => ridgeY(x, W, horizon + H * 0.17 - swell * 0.068, H * 0.025 * (1 + 0.8 * s.breath.expansion), 4.0),
    near,
    0.85,
  );
  g.globalAlpha = a0;
  return { x: sun.x, y: sun.y, colour: sun.sky.sun, muted: mix(sun.sky.muted, sun.sky.sun, 0.2) };
}
