// The scene: what the player shows behind everything. An image is the scene; each image choice is
// a picture (a file, still or a video, cover-fitted) or a scene the app draws, named in its src: `scene:hills`, or
// `scene:colour:#rrggbb` (Darkness is a colour). Before the first image, the scene is the
// catalog's Darkness (image:darkness), not a copy of it. Scenes change by crossfade, emerge
// from black at the start and dissolve to black at the end; nothing changes abruptly (ease.ts).

import { fail, noteError } from '../dom.ts';
import { cosEase, type Eased, eased, toward } from '../ease.ts';
import type { Media } from '../score/index.ts';
import { drawBreathViz } from './breathviz.ts';
import { mediaSource, release } from './media.ts';
import { drawEarth } from './scenes/earth.ts';
import { drawHills } from './scenes/hills.ts';
import { drawMountains } from './scenes/mountains.ts';
import { drawOcean } from './scenes/ocean.ts';
import { drawSpace } from './scenes/space.ts';
import { css, type RGB, rgb } from './sky.ts';

/** The scenes the app draws, by the name a src gives them (`scene:<name>`): one renderer each. */
export type Renderer = (g: CanvasRenderingContext2D, s: Signals) => void;
const DRAWN = {
  hills: drawHills,
  ocean: drawOcean,
  mountains: drawMountains,
  space: drawSpace,
  earth: drawEarth,
} satisfies Record<string, Renderer>;
type DrawnName = keyof typeof DRAWN;

// ---------- what a choice draws: the one parse of a scene src ----------
export type SceneSpec =
  | { draw: 'drawn'; name: DrawnName }
  | { draw: 'colour'; colour: RGB }
  | { draw: 'picture'; media: Media };
const SCENE = 'scene:';
/** Scenes asked for that there are none of, each noted once. */
const unknown = new Set<string>();
export function sceneOf(m: Media): SceneSpec {
  if (!m.src.startsWith(SCENE)) return { draw: 'picture', media: m };
  const rest = m.src.slice(SCENE.length);
  if (rest.startsWith('colour:')) return { draw: 'colour', colour: rgb(rest.slice('colour:'.length)) };
  if (Object.hasOwn(DRAWN, rest)) return { draw: 'drawn', name: rest as DrawnName };
  if (!unknown.has(rest)) {
    unknown.add(rest);
    noteError('draw a scene', new Error(`There is no scene called ${rest}: Hills is shown in its place`));
  }
  return { draw: 'drawn', name: 'hills' };
}
/** A picture's src: an app-drawn scene has none to load. */
export const isDrawn = (m: Media): boolean => m.src.startsWith(SCENE);
/** The scene before any image: the catalog's own Darkness. A practice that wants a scene says so. */
export const DEFAULT_SCENE = 'image:darkness';

// ---------- what every scene is told each frame ----------
export interface Signals {
  /** the practice: 0 at the start, 1 at the end (0 throughout when it has no end) */
  progress: number;
  /** seconds into the practice: what moves at its own pace however long it lasts (the stars' drift) */
  at: number;
  /** the play's own number, drawn each time it starts: what a scene composes by chance (Space's sky) */
  seed: number;
  /** where on the circle of the sun and the moon it is (0..1): Day plays 0 to ½, Night ½ to 1 */
  circle: number;
  /** the moon's phase (0 new, ½ full) */
  moon: number;
  /** ms of each strike's arrival still resonating (the scene draws them; it never schedules them) */
  strikes: readonly number[];
  /** the sound's level, 0..1, eased */
  level: number;
  /**
   * the breath being guided (src/physio): expansion 0 empty .. 1 full, already scaled by how present
   * breathing is (0 when it is off, easing in and out); holding while it rests between phases;
   * presence, how present breathing is (0..1), for a picture's breathing overlay
   */
  breath: { expansion: number; holding: boolean; presence: number };
  /** the words showing (for a scene that reflects them): their text, box on the canvas, opacity */
  words: { text: string; box: { x: number; y: number; w: number; h: number } | null; opacity: number };
  /** the environment: now, size, reduced motion */
  now: number;
  W: number;
  H: number;
  still: boolean;
}
/** Signals with nothing happening: no breath, no words (a still picture of a scene). */
export const QUIET: Signals = {
  progress: 0,
  at: 0,
  seed: 0,
  circle: 0.2,
  moon: 0.5,
  strikes: [],
  level: 0,
  breath: { expansion: 0, holding: false, presence: 0 },
  words: { text: '', box: null, opacity: 0 },
  now: 0,
  W: 0,
  H: 0,
  still: true,
};

// ---------- a picture, cover-fitted ----------
// A picture's file is a still image or a video (decided by the file: media.ts). A video loops,
// silent, and is drawn each frame like any picture, so it crossfades.
type Picture = HTMLImageElement | HTMLVideoElement;
const pictures = new Map<string, Picture | 'loading' | 'failed'>();
/**
 * When each picture was last asked for (ms), by its src. A video no longer on stage is paused; a
 * picture not drawn for a long while is let go, with its file's URL, and loads again if it returns.
 */
const drawn = new Map<string, number>();
const IDLE_MS = 2000;
const DROP_MS = 60_000;
let watch: ReturnType<typeof setInterval> | null = null;
function pauseIdle(): void {
  const now = performance.now();
  for (const [src, t] of drawn) {
    const idle = now - t;
    if (idle <= IDLE_MS) continue;
    const pic = pictures.get(src);
    // one still loading is left to finish: it is judged once it has
    if (pic === 'loading') continue;
    if (pic instanceof HTMLVideoElement && !pic.paused) pic.pause();
    if (idle <= DROP_MS) continue;
    drawn.delete(src);
    if (pic instanceof HTMLVideoElement) {
      pic.removeAttribute('src');
      pic.load();
    }
    // a picture that failed stays known as failed (it is not fetched again), but holds no URL
    if (pic !== 'failed') pictures.delete(src);
    release(src);
  }
  if (!drawn.size && watch !== null) {
    clearInterval(watch);
    watch = null;
  }
}
function pictureOf(m: Media): Picture | null {
  const hit = pictures.get(m.src);
  if (hit === 'failed') return null;
  drawn.set(m.src, performance.now());
  watch ??= setInterval(pauseIdle, IDLE_MS);
  if (hit && typeof hit !== 'string') return hit;
  if (hit) return null;
  pictures.set(m.src, 'loading');
  // a picture that fails is said once, then left out (it is not fetched again)
  const failed = (err: unknown): void => {
    pictures.set(m.src, 'failed');
    fail(['show', m.name], err);
  };
  void mediaSource(m).then(({ url, video }) => {
    // a picture from elsewhere is asked for as its thumbnail was (media.ts), which must read its pixels
    const elsewhere = /^https?:/.test(url);
    if (video) {
      const v = document.createElement('video');
      v.muted = true;
      v.loop = true;
      v.playsInline = true;
      v.preload = 'auto';
      if (elsewhere) v.crossOrigin = 'anonymous';
      v.onloadeddata = () => pictures.set(m.src, v);
      v.onerror = () => failed(v.error ?? new Error('the video could not be read'));
      v.src = url;
      return;
    }
    const img = new Image();
    if (elsewhere) img.crossOrigin = 'anonymous';
    img.onload = () => pictures.set(m.src, img);
    img.onerror = () => failed(new Error('the picture could not be read'));
    img.src = url;
  }, failed);
  return null;
}
/** Where a w×h picture goes to cover a W×H canvas: scaled to fill, centred, the overflow cropped. */
export function cover(w: number, h: number, W: number, H: number): { x: number; y: number; w: number; h: number } {
  const k = Math.max(W / w, H / h);
  return { x: (W - w * k) / 2, y: (H - h * k) / 2, w: w * k, h: h * k };
}
function drawPicture(g: CanvasRenderingContext2D, m: Media, s: Signals): void {
  const pic = pictureOf(m);
  if (!pic) return;
  const video = pic instanceof HTMLVideoElement;
  if (video) {
    // reduced motion: the video is its first frame, still
    if (s.still) pic.pause();
    // quiet: a play refused now (paused while it began) is tried again on the next frame
    else if (pic.paused) void pic.play().catch(() => {});
  }
  const at = video
    ? cover(pic.videoWidth, pic.videoHeight, s.W, s.H)
    : cover(pic.naturalWidth, pic.naturalHeight, s.W, s.H);
  g.drawImage(pic, at.x, at.y, at.w, at.h);
}

/** Draw one scene at the canvas's current alpha. */
export function drawScene(g: CanvasRenderingContext2D, spec: SceneSpec, s: Signals): void {
  if (spec.draw === 'drawn') DRAWN[spec.name](g, s);
  else if (spec.draw === 'colour') {
    g.fillStyle = css(spec.colour);
    g.fillRect(0, 0, s.W, s.H);
  } else drawPicture(g, spec.media, s);
}

// ---------- the compositor ----------
/** How long scenes take: emerging from black, crossfading, dissolving at the end (seconds). */
const EMERGE = 8;
export const CROSSFADE = 8;
const DISSOLVE = 12;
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
   * Draw a frame. `ending` dissolves the stage to black.
   */
  draw(g: CanvasRenderingContext2D, s: Signals, dt: number, ending: boolean): void {
    const motion = (seconds: number): number => (s.still ? Math.min(seconds, 1.5) : seconds);
    toward(this.presence, ending ? 0 : 1, dt, motion(ending ? DISSOLVE : EMERGE));
    g.fillStyle = '#000';
    g.fillRect(0, 0, s.W, s.H);
    for (const l of this.layers) {
      if (l !== this.layers[0]) toward(l.opacity, 1, dt, motion(CROSSFADE));
      const alpha = cosEase(l.opacity.value);
      if (alpha <= 0.001) continue;
      // a scene is painted whole, then faded as one picture: drawn straight at partial alpha, each
      // shape would be see-through and the sun would show through the hills in front of it
      const into = alpha >= 0.999 ? g : this.canvasLike(g);
      drawScene(into, l.spec, s);
      // a scene the app draws breathes in its own way; a picture or a colour gets the overlay
      if (l.spec.draw !== 'drawn' && s.breath.presence > 0.001)
        drawBreathViz(into, 'light', s, s.breath.presence, null);
      if (into !== g) {
        g.save();
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.globalAlpha = alpha;
        g.drawImage(into.canvas, 0, 0);
        g.restore();
      }
    }
    g.globalAlpha = 1;
    // emerging and dissolving: black over the finished picture, so a scene on its own is painted once
    if (this.presence.value < 0.999) {
      g.fillStyle = css(rgb('#000000'), 1 - this.presence.value);
      g.fillRect(0, 0, s.W, s.H);
    }
    // a layer wholly covered by a later one is gone
    const lastFull = this.layers.map((l) => l.opacity.value >= 0.999).lastIndexOf(true);
    if (lastFull > 0) this.layers = this.layers.slice(lastFull);
  }
  private scratch: CanvasRenderingContext2D | null = null;
  /** A clear canvas the size of g's, with g's transform, to paint a scene in before fading it. */
  private canvasLike(g: CanvasRenderingContext2D): CanvasRenderingContext2D {
    const w = g.canvas.width;
    const h = g.canvas.height;
    if (!this.scratch || this.scratch.canvas.width !== w || this.scratch.canvas.height !== h) {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const x = c.getContext('2d');
      if (!x) return g;
      this.scratch = x;
    }
    const x = this.scratch;
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.globalAlpha = 1;
    x.clearRect(0, 0, w, h);
    x.setTransform(g.getTransform());
    return x;
  }
  /** 0 (black) to 1 (the scene, fully). */
  get shown(): number {
    return this.presence.value;
  }
}
