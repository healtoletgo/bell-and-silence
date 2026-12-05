// The sky behind the ink: the app's own sky (src/studio/sky.ts, as the landscape and foreground studies port it), by the
// sun's height. One number, the sun's height, decides the sky's colours, the stars, the hills' colours, the sun's colour
// and whether the ink is drawn for Day or for Night; Day, Dusk and Night are three heights of the sun.
import { type Palette, type RGB, rgb, type Sky, skyAt } from '../studio/sky.ts';

/** the sky at midday (the foreground study's SKY_DAY) */
const DAY: Palette = {
  sky1: rgb('#3f7cc2'),
  sky2: rgb('#b8d9f0'),
  hills: [rgb('#86a56c'), rgb('#62875a'), rgb('#4a6d43')],
  sun: rgb('#fff0c4'),
};
/** where the far hills meet the sky, as a share of the view's height */
export const HORIZON = 0.6;
/** the highest the sun goes, as a share of the view's height */
const TOP = 0.08;
/** the sun's height for a place in the view: 1 at the top of its arc, 0 on the hills, below 0 set */
export const heightOf = (v: number): number => (HORIZON - v) / (HORIZON - TOP);
/** where the sun stands for Day, Dusk and Night (its share of the view's height) */
export const SUN_AT = { day: 0.16, dusk: 0.47, night: 0.66 } as const;
/** the ink is drawn for Night while the sky is darker than this height's */
export const NIGHT_BELOW = 0.12;

export const skyNow = (v: number): Sky => skyAt(heightOf(v), DAY);
export const css = (c: RGB, a = 1): string => `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${a})`;

// the stars: one layer per size, from a fixed number (the foreground study's)
let stars: { key: string; c: HTMLCanvasElement } | null = null;
function starLayer(w: number, h: number, dpr: number): HTMLCanvasElement {
  const key = `${w}x${h}x${dpr}`;
  if (stars?.key === key) return stars.c;
  const c = document.createElement('canvas');
  c.width = Math.round(w * dpr);
  c.height = Math.round(h * dpr);
  const g = c.getContext('2d');
  if (g) {
    g.scale(dpr, dpr);
    let a = 0x5157;
    const rnd = (): number => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const tints: RGB[] = [
      [255, 244, 230],
      [228, 236, 255],
      [255, 236, 214],
    ];
    const horizon = h * HORIZON;
    for (let i = 0; i < 150; i++) {
      const x = rnd() * w;
      const y = rnd() ** 1.3 * horizon * 0.95;
      const mag = rnd() ** 3;
      const low = 1 - 0.6 * Math.min(1, Math.max(0, (y / horizon - 0.5) * 2));
      g.fillStyle = css(tints[Math.floor(rnd() * 3)] ?? [255, 255, 255], (0.35 + 0.65 * mag) * low);
      g.beginPath();
      g.arc(x, y, 0.5 + 1.1 * mag, 0, Math.PI * 2);
      g.fill();
    }
  }
  stars = { key, c };
  return c;
}

/** paint the sky for the sun at (u, v) (shares of the view) */
export function paintSky(canvas: HTMLCanvasElement, sun: readonly [number, number], dpr: number): Sky {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  const sky = skyNow(sun[1]);
  const g = canvas.getContext('2d');
  if (!g) return sky;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const grad = g.createLinearGradient(0, 0, 0, h * HORIZON);
  grad.addColorStop(0, css(sky.top));
  grad.addColorStop(1, css(sky.horizon));
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);
  // the warm light about a low sun, across the sky
  if (sky.glow > 0.01) {
    const x = sun[0] * w;
    const y = sun[1] * h;
    const r = Math.max(w, h) * 0.6;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, css(sky.sun, 0.45 * sky.glow));
    gr.addColorStop(0.3, css(sky.sun, 0.27 * sky.glow));
    gr.addColorStop(1, css(sky.sun, 0));
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
  }
  if (sky.stars > 0.01) {
    g.globalAlpha = sky.stars;
    g.drawImage(starLayer(w, h, dpr), 0, 0, w, h);
    g.globalAlpha = 1;
  }
  return sky;
}
