// Rolling hills: the default scene. The sky and the sun of the day (day.ts) over three layers of
// hills; the hills swell with the breath (each layer its own amount, so the land has depth), and
// a heartbeat lifts the light on the near hill a little.

import { cssVar } from '../../dom.ts';
import type { Light, Signals } from '../scene.ts';
import { css, mix, type RGB } from '../sky.ts';
import { drawPath, drawSky, drawStars, drawSun, ridgeY, sunAt } from './day.ts';

export function drawHills(g: CanvasRenderingContext2D, s: Signals): Light {
  const { W, H } = s;
  const a0 = g.globalAlpha;
  const horizon = H * 0.7;
  // the breath swells the land: the far hill least, the near hill most
  const swell = s.breath.expansion * H;
  const ridge = (x: number): number => ridgeY(x, W, horizon - 4 - swell * 0.012, H * 0.035, 0.6);
  const sun = sunAt(s, (x) => ridgeY(x, W, horizon - 4, H * 0.035, 0.6));
  drawSky(g, s, sun, horizon);
  drawStars(g, s, horizon, sun.sky.stars);
  drawPath(g, sun);
  drawSun(g, s, sun, cssVar('--accent'));
  const hill = (lift: (x: number) => number, color: RGB, a: number): void => {
    g.fillStyle = css(color);
    g.globalAlpha = a0 * a;
    g.beginPath();
    g.moveTo(0, H);
    for (let x = 0; x <= W; x += 8) g.lineTo(x, lift(x));
    g.lineTo(W, H);
    g.closePath();
    g.fill();
  };
  const [far, mid, near] = sun.sky.hills;
  hill(ridge, far, 1);
  hill(
    (x) => ridgeY(x, W, horizon + H * 0.08 - swell * 0.022, H * 0.03 * (1 + 0.25 * s.breath.expansion), 2.1),
    mid,
    1,
  );
  // the heart: a faint lift of light on the near hill
  const nearLit = mix(near, sun.sky.sun, 0.06 * s.heart.pulse);
  hill(
    (x) => ridgeY(x, W, horizon + H * 0.17 - swell * 0.034, H * 0.025 * (1 + 0.4 * s.breath.expansion), 4.0),
    nearLit,
    0.85,
  );
  g.globalAlpha = a0;
  return { x: sun.x, y: sun.y, colour: sun.sky.sun, muted: mix(sun.sky.muted, sun.sky.sun, 0.2) };
}
