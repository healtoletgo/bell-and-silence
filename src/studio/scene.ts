// The scene: what the player shows behind everything. An image is the scene; each image choice is
// a picture (a file, cover-fitted) or a scene the app draws, named in its src: `scene:hills`, or
// `scene:colour:#rrggbb` (Darkness is a colour). Before the first image, the scene is the
// catalog's Rolling hills (image:hills), not a copy of it. Scenes change by crossfade, emerge
// from black at the start and dissolve to black at the end; nothing changes abruptly (ease.ts).

import type { Media } from '../score/index.ts';
import { cosEase, type Eased, eased, toward } from './ease.ts';
import { mediaUrl } from './media.ts';
import { drawEarth } from './scenes/earth.ts';
import { drawHills } from './scenes/hills.ts';
import { drawMeadow } from './scenes/meadow.ts';
import { drawMountains } from './scenes/mountains.ts';
import { drawOcean } from './scenes/ocean.ts';
import { drawSpace } from './scenes/space.ts';
import { css, type RGB, rgb } from './sky.ts';

/** The scenes the app draws, by the name a src gives them (`scene:<name>`): one renderer each. */
export type Renderer = (g: CanvasRenderingContext2D, s: Signals) => Light | null;
const DRAWN = {
  hills: drawHills,
  ocean: drawOcean,
  mountains: drawMountains,
  meadow: drawMeadow,
  space: drawSpace,
  earth: drawEarth,
} satisfies Record<string, Renderer>;
export type DrawnName = keyof typeof DRAWN;

// ---------- what a choice draws: the one parse of a scene src ----------
export type SceneSpec =
  | { draw: 'drawn'; name: DrawnName }
  | { draw: 'colour'; colour: RGB }
  | { draw: 'picture'; media: Media };
const SCENE = 'scene:';
export function sceneOf(m: Media): SceneSpec {
  if (!m.src.startsWith(SCENE)) return { draw: 'picture', media: m };
  const rest = m.src.slice(SCENE.length);
  if (rest.startsWith('colour:')) return { draw: 'colour', colour: rgb(rest.slice('colour:'.length)) };
  return { draw: 'drawn', name: rest in DRAWN ? (rest as DrawnName) : 'hills' };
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
  /**
   * the breath being guided (src/physio): expansion 0 empty .. 1 full, already scaled by how present
   * breathing is (0 when it is off, easing in and out); holding while it rests between phases
   */
  breath: { expansion: number; holding: boolean };
  /** the heart: pulse 0..1 (a soft envelope after each beat), and ms of recent beats (for ripples) */
  heart: { pulse: number; beats: readonly number[] };
  /** the words showing (for a scene that reflects them): their text, box on the canvas, opacity */
  words: { text: string; box: { x: number; y: number; w: number; h: number } | null; opacity: number };
  /** the environment: now, size, reduced motion */
  now: number;
  W: number;
  H: number;
  still: boolean;
}
/** Signals with nothing happening: no breath, no heart, no words (a still picture of a scene). */
export const QUIET: Signals = {
  progress: 0,
  strikes: [],
  level: 0,
  breath: { expansion: 0, holding: false },
  heart: { pulse: 0, beats: [] },
  words: { text: '', box: null, opacity: 0 },
  now: 0,
  W: 0,
  H: 0,
  still: true,
};
/** What a scene tells the words drawn over it: where its light is, if it has one. */
export interface Light {
  x: number;
  y: number;
  colour: RGB;
  muted: RGB;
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
  if (spec.draw === 'drawn') return DRAWN[spec.name](g, s);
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
