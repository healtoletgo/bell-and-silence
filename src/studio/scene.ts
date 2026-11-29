// The scene: what the player shows behind everything. An image is the scene; each image choice is
// a picture (a file, cover-fitted) or a scene the app draws, named in its src: `scene:hills`, or
// `scene:colour:#rrggbb` (Darkness is a colour). Before the first image, the scene is the
// catalog's Rolling hills (image:hills), not a copy of it. Scenes change by crossfade, emerge
// from black at the start and dissolve to black at the end; nothing changes abruptly (ease.ts).

import { cssVar } from '../dom.ts';
import type { Media } from '../score/index.ts';
import { cosEase, type Eased, eased, toward } from './ease.ts';
import { mediaUrl } from './media.ts';
import { css, type DayColours, mix, type RGB, rgb, type Sky, skyAt } from './sky.ts';

// ---------- what a choice draws: the one parse of a scene src ----------
export type SceneSpec = { draw: 'hills' } | { draw: 'colour'; colour: RGB } | { draw: 'picture'; media: Media };
const SCENE = 'scene:';
export function sceneOf(m: Media): SceneSpec {
  if (!m.src.startsWith(SCENE)) return { draw: 'picture', media: m };
  const rest = m.src.slice(SCENE.length);
  if (rest.startsWith('colour:')) return { draw: 'colour', colour: rgb(rest.slice('colour:'.length)) };
  return { draw: 'hills' };
}
/** A picture's src: an app-drawn scene has none to load. */
export const isDrawn = (m: Media): boolean => m.src.startsWith(SCENE);
/** The scene before any image: the catalog's own Rolling hills. */
export const DEFAULT_SCENE = 'image:hills';

// ---------- what every scene is told each frame ----------
export interface Signals {
  /** the practice: 0 at the start, 1 at the end */
  progress: number;
  /** ms of each strike's arrival still resonating (the scene draws them; it never schedules them) */
  strikes: readonly number[];
  /** the sound's level, 0..1, eased */
  level: number;
  /** the environment: now, size, reduced motion */
  now: number;
  W: number;
  H: number;
  still: boolean;
}
/** What a scene tells the words drawn over it: where its light is, if it has one. */
export interface Light {
  x: number;
  y: number;
  colour: RGB;
  muted: RGB;
}

// ---------- Rolling hills ----------
/** The day the hills live in: its own blue, not the theme's. */
const DAY: DayColours = {
  sky1: rgb('#3f7cc2'),
  sky2: rgb('#b8d9f0'),
  hills: [rgb('#86a56c'), rgb('#62875a'), rgb('#4a6d43')],
  sun: rgb('#fff0c4'),
};
function hillY(x: number, W: number, y0: number, amp: number, phase: number): number {
  return (
    y0 + amp * Math.sin((x / W) * Math.PI * 1.6 + phase) + amp * 0.4 * Math.sin((x / W) * Math.PI * 3.3 + phase * 2)
  );
}
const STARS = (() => {
  let seed = 7;
  const next = (): number => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  return Array.from({ length: 160 }, () => ({ x: next(), y: next() ** 1.4, r: 0.4 + next() * 1.1, ph: next() * 7 }));
})();
function drawStars(g: CanvasRenderingContext2D, W: number, horizon: number, out: number, ms: number): void {
  g.fillStyle = '#fff8e8';
  const a0 = g.globalAlpha;
  for (const st of STARS) {
    // lower stars come out last, and each one twinkles a little
    const a = out * (1 - st.y * 0.6) * (0.75 + 0.25 * Math.sin(ms / 900 + st.ph * 3));
    if (a <= 0.01) continue;
    g.globalAlpha = a0 * a;
    g.beginPath();
    g.arc(st.x * W, st.y * horizon * 0.95, st.r, 0, 7);
    g.fill();
  }
  g.globalAlpha = a0;
}
/** The sky, three hills, and the sun crossing its arc over the practice; a strike sends arcs up from the sun. */
function drawHills(g: CanvasRenderingContext2D, s: Signals): Light {
  const { W, H } = s;
  const a0 = g.globalAlpha;
  const alpha = (a: number): void => {
    g.globalAlpha = a0 * a;
  };
  const horizon = H * 0.7;
  const cx = W / 2;
  const rx = Math.min(W * 0.42, 520);
  const ry = Math.min(H * 0.42, 340);
  const u = s.progress;
  const sx = cx + rx * Math.cos(Math.PI * (1 - u));
  const r = Math.max(12, Math.min(W, H) * 0.028);
  const lift = ry * 0.92;
  const ridge = (x: number): number => hillY(x, W, horizon - 4, H * 0.035, 0.6);
  // the sun's height over the ridge: just peeking over it at the start, well under at the end
  const heightAt = (k: number): number => -r * (0.5 + 1.3 * k) + lift * Math.sin(Math.PI * k);
  const above = heightAt(u);
  const sy = ridge(sx) - above;
  const sky: Sky = skyAt(above / lift, DAY);
  const sg = g.createLinearGradient(0, 0, 0, horizon);
  sg.addColorStop(0, css(sky.top));
  sg.addColorStop(1, css(sky.horizon));
  g.fillStyle = sg;
  g.fillRect(0, 0, W, H);
  if (sky.glow > 0.01) {
    const R = Math.max(W, H) * 0.6;
    const gl = g.createRadialGradient(sx, sy, r, sx, sy, R);
    gl.addColorStop(0, css(sky.sun, 0.45 * sky.glow));
    gl.addColorStop(1, css(sky.sun, 0));
    g.fillStyle = gl;
    g.fillRect(0, 0, W, H);
  }
  if (sky.stars > 0.01) drawStars(g, W, horizon, sky.stars, s.still ? 0 : s.now);
  // the sun's path, dotted
  g.setLineDash([2, 7]);
  g.strokeStyle = css(sky.muted);
  alpha(0.35);
  g.lineWidth = 1;
  g.beginPath();
  for (let k = 0; k <= 64; k++) {
    const x = cx - rx * Math.cos((Math.PI * k) / 64);
    const y = ridge(x) - heightAt(k / 64);
    if (k) g.lineTo(x, y);
    else g.moveTo(x, y);
  }
  g.stroke();
  g.setLineDash([]);
  alpha(1);
  const gilded = css(sky.sun);
  // a halo with the sound
  if (s.level > 0.003) {
    const gr = g.createRadialGradient(sx, sy, r, sx, sy, r * 9);
    gr.addColorStop(0, gilded);
    gr.addColorStop(1, 'transparent');
    alpha(0.35 * s.level * s.level);
    g.fillStyle = gr;
    g.beginPath();
    g.arc(sx, sy, r * 9, 0, 7);
    g.fill();
    alpha(1);
  }
  // sound arcs rising from the sun after each strike
  if (!s.still)
    for (const r0 of s.strikes) {
      const k = (s.now - r0) / 4200;
      g.strokeStyle = cssVar('--accent');
      g.lineWidth = 1.6;
      g.lineCap = 'round';
      for (const off of [0, 0.14, 0.28]) {
        const kk = k - off;
        if (kk <= 0 || kk >= 1) continue;
        alpha((1 - kk) * 0.55 * Math.min(1, kk * 12));
        g.beginPath();
        g.arc(sx, sy, r * 1.8 + kk * Math.min(W, H) * 0.22, Math.PI * 1.18, Math.PI * 1.82);
        g.stroke();
      }
    }
  alpha(1);
  g.fillStyle = gilded;
  g.beginPath();
  g.arc(sx, sy, r, 0, 7);
  g.fill();
  // the hills, in front of the sun as it sets
  const hill = (y0: number, amp: number, phase: number, color: RGB, a: number): void => {
    g.fillStyle = css(color);
    alpha(a);
    g.beginPath();
    g.moveTo(0, H);
    for (let x = 0; x <= W; x += 8) g.lineTo(x, hillY(x, W, y0, amp, phase));
    g.lineTo(W, H);
    g.closePath();
    g.fill();
  };
  hill(horizon - 4, H * 0.035, 0.6, sky.hills[0], 1);
  hill(horizon + H * 0.08, H * 0.03, 2.1, sky.hills[1], 1);
  hill(horizon + H * 0.17, H * 0.025, 4.0, sky.hills[2], 0.85);
  g.globalAlpha = a0;
  return { x: sx, y: sy, colour: sky.sun, muted: mix(sky.muted, sky.sun, 0.2) };
}

// ---------- a picture, cover-fitted ----------
const pictures = new Map<string, HTMLImageElement | 'loading' | 'failed'>();
function pictureOf(m: Media): HTMLImageElement | null {
  const hit = pictures.get(m.src);
  if (hit instanceof HTMLImageElement) return hit;
  if (hit) return null;
  pictures.set(m.src, 'loading');
  void mediaUrl(m).then((u) => {
    if (!u) {
      pictures.set(m.src, 'failed');
      return;
    }
    const img = new Image();
    // a picture from elsewhere must allow its pixels to be read, or the words cannot see it
    if (/^https?:/.test(u)) img.crossOrigin = 'anonymous';
    img.onload = () => pictures.set(m.src, img);
    img.onerror = () => pictures.set(m.src, 'failed');
    img.src = u;
  });
  return null;
}
function drawPicture(g: CanvasRenderingContext2D, m: Media, s: Signals): void {
  const img = pictureOf(m);
  if (!img) return;
  const k = Math.max(s.W / img.naturalWidth, s.H / img.naturalHeight);
  const w = img.naturalWidth * k;
  const h = img.naturalHeight * k;
  g.drawImage(img, (s.W - w) / 2, (s.H - h) / 2, w, h);
}

/** Draw one scene at the canvas's current alpha; its light, if it has one. */
export function drawScene(g: CanvasRenderingContext2D, spec: SceneSpec, s: Signals): Light | null {
  if (spec.draw === 'hills') return drawHills(g, s);
  if (spec.draw === 'colour') {
    g.fillStyle = css(spec.colour);
    g.fillRect(0, 0, s.W, s.H);
    return null;
  }
  drawPicture(g, spec.media, s);
  return null;
}

// ---------- the compositor ----------
/** How long scenes take: emerging from black, crossfading, dissolving at the end (seconds). */
export const EMERGE = 8;
export const CROSSFADE = 8;
export const DISSOLVE = 12;
interface Layer {
  key: string;
  spec: SceneSpec;
  opacity: Eased;
}
/** The scenes showing: the current one on top, fading in over the ones before it. */
export class Stage {
  private layers: Layer[] = [];
  /** the whole stage over black: up from 0 at the start, down to 0 at the end */
  private presence: Eased = eased(0);
  /** Show this scene now (a crossfade when another is showing). */
  show(key: string, spec: SceneSpec): void {
    if (this.layers.at(-1)?.key === key) return;
    this.layers.push({ key, spec, opacity: eased(this.layers.length ? 0 : 1) });
  }
  /**
   * Draw a frame. `ending` dissolves the stage to black. Returns the light of the scene on top
   * (for the words), and the stage's own presence.
   */
  draw(g: CanvasRenderingContext2D, s: Signals, dt: number, ending: boolean): Light | null {
    const motion = (seconds: number): number => (s.still ? Math.min(seconds, 1.5) : seconds);
    toward(this.presence, ending ? 0 : 1, dt, motion(ending ? DISSOLVE : EMERGE));
    g.fillStyle = '#000';
    g.fillRect(0, 0, s.W, s.H);
    let light: Light | null = null;
    const top = this.layers.at(-1);
    for (const l of this.layers) {
      if (l !== this.layers[0]) toward(l.opacity, 1, dt, motion(CROSSFADE));
      g.globalAlpha = this.presence.value * cosEase(l.opacity.value);
      const lit = drawScene(g, l.spec, s);
      if (l === top) light = lit;
    }
    g.globalAlpha = 1;
    // a layer wholly covered by a later one is gone
    const lastFull = this.layers.map((l) => l.opacity.value >= 0.999).lastIndexOf(true);
    if (lastFull > 0) this.layers = this.layers.slice(lastFull);
    return light;
  }
  /** 0 (black) to 1 (the scene, fully). */
  get shown(): number {
    return this.presence.value;
  }
}
