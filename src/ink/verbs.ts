// The verbs (ink and light, section 3), one line each over the six primitives, in one table. Each works on drops in a
// thing's frame; k is always a mover's value (0..1). Sentences are verbs on things in time, written by the page.
import { type Division, divideForm } from './divide.ts';
import { type Drop, type Point, radiusOf } from './drops.ts';
import type { Frame } from './frame.ts';
import { change, join, move, oscillate, split } from './primitives.ts';
import { clamp01, ease, TAU } from './time.ts';

type F = Pick<Frame, 'still'>;

/** lay: ink enters, drop after drop, as k goes 0..1 (the only way ink enters). */
export const lay = (ds: readonly Drop[], k: number): Drop[] =>
  ds.map((d, i) => change([d], { mass: 0 }, 1 - ease(k * ds.length - i))[0] ?? d);
/** confirm: what was expected becomes known (faint to full). */
export const confirm = (ds: readonly Drop[], k: number): Drop[] => change(ds, { weight: 1 }, k);
/** warm: from the material's ink toward its gold. */
export const warm = (ds: readonly Drop[], k: number): Drop[] => change(ds, { warmth: 1 }, k);
/** grey: toward the muted colour (a refusal, or what was lost). */
export const grey = (ds: readonly Drop[], k: number): Drop[] => change(ds, { grey: 1 }, k);
/** soak: ink leaves (the only way it leaves). */
export const soak = (ds: readonly Drop[], k: number): Drop[] => change(ds, { mass: 0, weight: 0 }, k);
/** settle: drops travel to another thing's places (counts matching). */
export const settle = (ds: readonly Drop[], onto: readonly Point[], k: number, f: F, stagger = 0.3): Drop[] =>
  move(ds, onto, k, f, stagger);
/** Divide one drop into explicit places, or divide a whole form into a bounded number of beads. */
export function divide(d: Drop, to: readonly Point[], k: number, f: F, stagger?: number): Drop[];
export function divide(d: readonly Drop[], options: Division): readonly Drop[];
export function divide(
  d: Drop | readonly Drop[],
  to: readonly Point[] | Division,
  k = 0,
  f: F = { still: false },
  stagger = 0.3,
): readonly Drop[] {
  if ('amount' in to) return divideForm(d as readonly Drop[], to);
  return move(split(d as Drop, to.length), to, k, f, stagger);
}
/** gather: drops travel to one place and, there, join into one drop. */
export const gather = (ds: readonly Drop[], into: Point, k: number, f: F, stagger = 0.3): Drop[] => {
  if (!ds.length) return [];
  if (k >= 1) return [{ ...join(ds), x: into[0], y: into[1] }];
  return move(
    ds,
    ds.map(() => into),
    k,
    f,
    stagger,
  );
};
/** swell: mass, and the places about a point, rise and fall as a mover's value k goes 0..1; held at its middle when still. */
export const swell = (ds: readonly Drop[], k: number, share: number, about: Point, f: F): Drop[] => {
  const s = oscillate(k, share, f);
  return ds.map((d) => ({
    ...d,
    x: about[0] + (d.x - about[0]) * s,
    y: about[1] + (d.y - about[1]) * s,
    mass: d.mass * s * s,
  }));
};
/** turn: drops go round a centre, k a share of a whole turn. Still form: they stay where they are. */
export const turn = (ds: readonly Drop[], about: Point, k: number, f: F): Drop[] => {
  if (f.still) return [...ds];
  const c = Math.cos(TAU * k);
  const s = Math.sin(TAU * k);
  return ds.map((d) => {
    const x = d.x - about[0];
    const y = d.y - about[1];
    return { ...d, x: about[0] + x * c - y * s, y: about[1] + x * s + y * c };
  });
};
/** lean: toward a reach, by k 0..1, each drop by its own share (more toward a thing's far end); held when still. */
export const lean = (ds: readonly Drop[], reach: Point, k: number, share: (d: Drop) => number, f: F): Drop[] =>
  f.still
    ? [...ds]
    : ds.map((d) => ({ ...d, x: d.x + reach[0] * clamp01(k) * share(d), y: d.y + reach[1] * clamp01(k) * share(d) }));
/**
 * bloom: light goes out from a drop and dies away, as a light thing's spec (place it at the drop): radius ∝ √k, strength
 * (1 − k)^1.5. Still: it glows and fades in place.
 */
export const bloom = (d: Drop, k: number, f: F): { radius: number; strength: number } => {
  const u = clamp01(k);
  const r = radiusOf(d);
  return { radius: f.still ? r * 3 : r * (1.2 + 3.5 * Math.sqrt(u)), strength: (1 - u) ** 1.5 };
};
