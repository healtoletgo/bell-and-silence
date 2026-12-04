// Things, parts and places (ink and light, section 6). A place is measured on a thing, in the thing's own frame, so it
// moves, bends and grows with it: on a drop by angle and share of its radius; on a stroke by how far along and how far
// across; on a given outline by its own box, or by data (a triangle of a body's skin and three weights in it).
// A thing's frame sits at a place on its whole's; following wholes up always ends at the scene.
import { type Drop, type Point, radiusOf } from './drops.ts';

export type Place =
  | { drop: number; angle: number; share: number }
  | { along: number; across: number }
  | { box: readonly [number, number] }
  | { tri: number; weights: readonly [number, number, number] };

/** A thing's frame on the page: where its origin is, and how much it is scaled (its whole's, its lift, the zoom). */
export interface Xf {
  x: number;
  y: number;
  s: number;
}
export const PAGE: Xf = { x: 0, y: 0, s: 1 };
export const inFrame = (f: Xf, p: Point): Point => [f.x + p[0] * f.s, f.y + p[1] * f.s];
/** A part's frame: at a point of its whole's frame, scaled by its own lift. */
export const partFrame = (whole: Xf, at: Point, lift = 1): Xf => {
  const [x, y] = inFrame(whole, at);
  return { x, y, s: whole.s * lift };
};

/** The box round some drops, edges included: [x0, y0, x1, y1]. */
export function boxOf(ds: readonly Drop[]): [number, number, number, number] {
  let x0 = Number.POSITIVE_INFINITY;
  let y0 = Number.POSITIVE_INFINITY;
  let x1 = Number.NEGATIVE_INFINITY;
  let y1 = Number.NEGATIVE_INFINITY;
  for (const d of ds) {
    const r = radiusOf(d);
    x0 = Math.min(x0, d.x - r);
    y0 = Math.min(y0, d.y - r);
    x1 = Math.max(x1, d.x + r);
    y1 = Math.max(y1, d.y + r);
  }
  return x0 <= x1 ? [x0, y0, x1, y1] : [0, 0, 0, 0];
}

/**
 * Where a place is, in its thing's own frame. A stroke's places are measured on its drops, which lie in order along its
 * path; a triangle's corners are three of the thing's drops (tris lists them, three to a triangle).
 */
export function measure(ds: readonly Drop[], place: Place, tris: readonly number[] = []): Point {
  if ('drop' in place) {
    const d = ds[place.drop];
    if (!d) return [0, 0];
    const r = radiusOf(d) * place.share;
    return [d.x + Math.cos(place.angle) * r, d.y + Math.sin(place.angle) * r];
  }
  if ('box' in place) {
    const [x0, y0, x1, y1] = boxOf(ds);
    return [x0 + (x1 - x0) * place.box[0], y0 + (y1 - y0) * place.box[1]];
  }
  if ('tri' in place) {
    const a = ds[tris[place.tri * 3] ?? -1];
    const b = ds[tris[place.tri * 3 + 1] ?? -1];
    const c = ds[tris[place.tri * 3 + 2] ?? -1];
    if (!a || !b || !c) return [0, 0];
    const [u, v, w] = place.weights;
    return [a.x * u + b.x * v + c.x * w, a.y * u + b.y * v + c.y * w];
  }
  return onStroke(ds, place.along, place.across);
}

/** A place on a stroke: how far along its drops (0..1 of its length) and how far across (−1..1 of its width there). */
function onStroke(ds: readonly Drop[], along: number, across: number): Point {
  const first = ds[0];
  if (!first) return [0, 0];
  if (ds.length === 1) return [first.x, first.y + radiusOf(first) * across];
  let total = 0;
  for (let i = 1; i < ds.length; i++) {
    const a = ds[i - 1];
    const b = ds[i];
    if (a && b) total += Math.hypot(b.x - a.x, b.y - a.y);
  }
  let want = Math.min(1, Math.max(0, along)) * total;
  for (let i = 1; i < ds.length; i++) {
    const a = ds[i - 1];
    const b = ds[i];
    if (!a || !b) continue;
    const l = Math.hypot(b.x - a.x, b.y - a.y);
    if (want <= l || i === ds.length - 1) {
      const u = l > 0 ? Math.min(1, want / l) : 0;
      const r = radiusOf(a) + (radiusOf(b) - radiusOf(a)) * u;
      const nx = l > 0 ? -(b.y - a.y) / l : 0;
      const ny = l > 0 ? (b.x - a.x) / l : 1;
      return [a.x + (b.x - a.x) * u + nx * r * across, a.y + (b.y - a.y) * u + ny * r * across];
    }
    want -= l;
  }
  return [first.x, first.y];
}
