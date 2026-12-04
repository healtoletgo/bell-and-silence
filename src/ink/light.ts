// How a light falls on nearer ink (ink and light, Medium 4 and 5), as pure functions; the shader in gl.ts runs the same.
// The side toward a light is lighter, the side away darker, the edge dark; a light behind thin ink shows through it by its
// thickness, tinted, and nothing behind is seen through. Nearer ink takes light from what is behind it: a soft shadow.
// All of these are less light, never shade (shade is a light's negative sign, meaning unreachable). Every answer is
// continuous in the light's place: there is no switch between lit from the front and from behind.
import { clamp01, mix, smooth } from './time.ts';

/** A colour with channels 0..1. */
export type Rgb01 = readonly [number, number, number];
/** Lightness (luma) weights; the shader uses the same. */
export const LUMA = [0.3, 0.59, 0.11] as const;
/** How light a colour is, 0..1. */
export const lightness = (c: Rgb01): number => LUMA[0] * c[0] + LUMA[1] * c[1] + LUMA[2] * c[2];

/**
 * The outline (docs/ink/core.html, section 12): a thing too close to the ground in lightness is outlined in ink, the
 * contrast colour. At its edge (thin ink, thickness t) its colour is mixed toward the ink, by as much as its colour
 * (after warmth and grey, before light) fails to contrast with the ground: nothing when their lightness differs by
 * OUTLINE_RANGE or more, up to OUTLINE at the very edge when they match. It is ink, not light, so it is drawn after the
 * light (the dark edge included) and by Night it is a light line. Continuous in both colours.
 */
export const OUTLINE = 0.5;
export const OUTLINE_RANGE = 0.35;
export const outline = (colour: Rgb01, ground: Rgb01, t: number): number =>
  OUTLINE * (1 - smooth(0, OUTLINE_RANGE, Math.abs(lightness(colour) - lightness(ground)))) * (1 - smooth(0, 0.35, t));

/** A colour's tint: the same hue at full value, a quarter of the way to white. A glow keeps its thing's hue by it. */
export function tint(c: Rgb01): Rgb01 {
  const m = Math.max(c[0], c[1], c[2], 1e-3);
  return [mix(c[0] / m, 1, 0.25), mix(c[1] / m, 1, 0.25), mix(c[2] / m, 1, 0.25)];
}

export interface Light {
  x: number;
  y: number;
  depth: number;
  /** it fades to nothing here */
  radius: number;
  /** a share of the material's strength */
  strength: number;
  /** −1 for shade: unreachable */
  sign: number;
}

/**
 * A light's fade with distance, as a share of its radius: (1 − u)^1.5, about 60% of it at 0.3 and nothing at 1, where
 * it arrives flat, so a light shows no edge and not even a crease (gl.ts's shaders use the same curve).
 */
export function falloff(u: number): number {
  if (u >= 1) return 0;
  return (1 - Math.max(0, u)) ** 1.5;
}

/** Pixels of the picture per unit of depth, for the light's direction toward ink. */
export const DEPTH_PX = 240;

/** The unit direction from ink at (x, y, depth) toward a light. z > 0: the light is nearer than the ink (in front). */
export function toward(l: Light, x: number, y: number, depth: number): [number, number, number] {
  const dx = l.x - x;
  const dy = l.y - y;
  const dz = (l.depth - depth) * DEPTH_PX;
  const n = Math.hypot(dx, dy, dz) || 1;
  return [dx / n, dy / n, dz / n];
}

export const FACING = 0.32;
export const EDGE = 0.34;
export const THROUGH = 0.85;
export const AGAINST = 0.3;

/**
 * Ink lit by one light. n: the ink's surface direction (from its field's slope; z toward the viewer); L: toward the light;
 * a: the light's strength here (its falloff times its strength); t: thickness. Returns how much the ink's own colour is
 * kept (1 unlit; above 1 on the lit side, below on the side away and at the edge) and how much of the light's colour
 * shows through it.
 */
export function inkLit(
  n: readonly [number, number, number],
  L: readonly [number, number, number],
  a: number,
  t: number,
) {
  const facing = n[0] * L[0] + n[1] * L[1] + n[2] * L[2];
  const edge = 1 - EDGE * (1 - smooth(0, 0.35, t));
  const behind = smooth(0, 0.6, -L[2]);
  const thin = (1 - t) ** 2 * smooth(0, 0.12, t);
  // measured against a face turned to the viewer, so flat ink keeps its own colour and only its slopes take or lose light;
  // thick ink is darker against a light behind it, thin ink lets light through
  const keep = (1 + FACING * a * (facing - L[2])) * edge * (1 - AGAINST * a * behind * t);
  return { keep, through: clamp01(THROUGH * a * behind * thin) };
}

/** How steep ink's surface is drawn: its height is 1 − 1/√F (a dome over a drop), its slope scaled by this. */
export const SLOPE = 26;
/** The surface direction of ink from the slope of its height (gx, gy per px), so a drop reads as a bead. */
export function normalOf(gx: number, gy: number, k = SLOPE): [number, number, number] {
  const x = -gx * k;
  const y = -gy * k;
  const n = Math.hypot(x, y, 1);
  return [x / n, y / n, 1 / n];
}

/** How far nearer ink's shadow falls from it, in px, for a light whose direction is L and a gap of depth between them. */
export const shadowShift = (L: readonly [number, number, number], gap: number): [number, number] => {
  const h = Math.max(0.25, Math.abs(L[2]));
  const k = Math.min(28, (5 + 3 * gap) / h);
  return [-L[0] * k, -L[1] * k];
};
/**
 * The gap a shadow falls across is ink's depth above what lies behind it. The page's ground lies this far behind the
 * farthest ink of a scene, so ink that is lifted casts its shadow farther.
 */
export const GROUND_GAP = 3;
/**
 * The ambient shadow (docs/ink/core.html, section 11), the ordinary elevation shadow: lifted ink always shadows the
 * ground just beneath it, whether or not a light is in front. Its strength, its offset down the page (px) and its blur
 * (ink-buffer texels between taps) all grow with the lift, up to a lift of 1. A key light in front moves it away from
 * that light, blended by the key's strength, so the shadow is continuous as a light comes within reach; a lift counts as
 * LIFT_DEPTH units of depth in how far a key's shadow falls.
 */
export const AMBIENT_SHADOW = 0.34;
export const LIFT_DEPTH = 4;
export function ambientShadow(lift: number): { strength: number; offset: number; blur: number } {
  const k = clamp01(lift);
  return { strength: AMBIENT_SHADOW * k, offset: 2 + 9 * k, blur: 2.5 + 3.5 * k };
}
/** The shadow: less light on what is behind, by nearer ink's coverage there, never darker than its share. */
export const SHADOW = 0.16;
