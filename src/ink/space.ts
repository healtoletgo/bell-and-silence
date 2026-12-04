// One space (ink and light, Medium 3 and One space). Depth is a number on a thing, nearer larger, any real number. Nearer
// passes in front; depth only orders and fades: ink farther than the camera's focal depth fades toward the horizon and
// softens.
// The camera's one move is a zoom toward a thing: nearer things grow more than far ones, and the page is never zoomed.
import type { Point } from './drops.ts';
import { clamp01, mix } from './time.ts';

/** How depth cues grow with distance behind the focal depth, and in front of it. */
export const CUES = { fade: 0.35, softFar: 0.05, softNear: 0.18, near: 2 };

/** At depth z, with the camera's focal depth at f: how far ink has faded toward the horizon, and how soft its edge is. */
export function cue(z: number, focal = 0): { fade: number; soft: number } {
  const behind = Math.max(0, focal - z);
  const front = Math.max(0, z - focal - CUES.near);
  return { fade: 1 - Math.exp(-behind * CUES.fade), soft: behind * CUES.softFar + front * CUES.softNear };
}

/**
 * A zoom: toward a target (a place on the page, at a depth), by k from 0 (none) to 1 (the target at the centre, Z times
 * larger). Ink at the target's depth grows Z^k; nearer ink more, farther less, by how far it is in depth.
 */
export interface Zoom {
  target: Point;
  depth: number;
  centre: Point;
  Z: number;
  k: number;
}
export const NO_ZOOM: Zoom = { target: [0, 0], depth: 0, centre: [0, 0], Z: 1, k: 0 };
export const PARALLAX = 0.3;
/**
 * A lift (a depth offset δ, from interaction states) is drawn at rest a little larger, by 1 + LIFT·δ. This size is the
 * lift's own cue, not depth's: a thing placed at a greater depth is not larger at rest (docs/ink/core.html, section 11).
 */
export const LIFT = 0.08;
export const liftScale = (delta: number): number => 1 + LIFT * delta;

/** How much ink at depth z is scaled by a zoom. */
export const scaleAt = (zm: Zoom, z: number): number => zm.Z ** (zm.k * Math.exp((z - zm.depth) * PARALLAX));

/** Where a point at depth z on the unzoomed page is drawn under a zoom. */
export function project(zm: Zoom, p: Point, z: number): Point {
  if (zm.k <= 0 || zm.Z === 1) return p;
  const s = scaleAt(zm, z);
  const k = clamp01(zm.k);
  const cx = mix(zm.target[0], zm.centre[0], k);
  const cy = mix(zm.target[1], zm.centre[1], k);
  return [cx + (p[0] - zm.target[0]) * s, cy + (p[1] - zm.target[1]) * s];
}
