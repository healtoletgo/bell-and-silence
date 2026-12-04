// What is under a point (ink and light, One space: pressing). What you press is exactly what you see: the point is tested
// against the drawn shapes, nearer first, with a few pixels' tolerance to the nearest edge.
import type { Drop, Point } from './drops.ts';
import { coverage, fieldAt } from './field.ts';

/** Is (x, y) on drawn ink, for drops already on the page? The same field and threshold the renderer draws. */
export const onInk = (ds: readonly Drop[], x: number, y: number): boolean => coverage(fieldAt(ds, x, y)) >= 0.5;

/** Which triangle (of points, three indices each in tris) holds (x, y), and its three weights there, or null. */
export function onTriangles(
  pts: readonly Point[],
  tris: readonly number[],
  x: number,
  y: number,
): { tri: number; weights: [number, number, number] } | null {
  for (let t = 0; t + 2 < tris.length; t += 3) {
    const a = pts[tris[t] ?? -1];
    const b = pts[tris[t + 1] ?? -1];
    const c = pts[tris[t + 2] ?? -1];
    if (!a || !b || !c) continue;
    const den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
    if (!den) continue;
    const u = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / den;
    const v = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / den;
    const w = 1 - u - v;
    if (u >= 0 && v >= 0 && w >= 0) return { tri: t / 3, weights: [u, v, w] };
  }
  return null;
}

export interface Target<T> {
  item: T;
  depth: number;
  /** order among things at one depth: later is drawn over earlier */
  order: number;
  under: (x: number, y: number) => boolean;
}
/** The nearest target whose drawn shape is under (x, y); failing that, the one whose edge is nearest, within tol px. */
export function pick<T>(targets: readonly Target<T>[], x: number, y: number, tol = 0): T | null {
  const near = [...targets].sort((a, b) => b.depth - a.depth || b.order - a.order);
  for (const t of near) if (t.under(x, y)) return t.item;
  for (let r = 2; r <= tol; r += 2)
    for (const t of near)
      for (let k = 0; k < 12; k++)
        if (t.under(x + r * Math.cos((k * Math.PI) / 6), y + r * Math.sin((k * Math.PI) / 6))) return t.item;
  return null;
}
