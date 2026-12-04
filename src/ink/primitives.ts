// The six primitives of ink and light (Verbs: every verb is a formula over these): change a property over a time; move
// drops; join and split mass; emit light at a drop; oscillate; and lock two phases. Each is a small pure function over
// drops, and each that moves anything takes the frame, so each has its still form. Mass is conserved by all of them.
import { type Drop, type Point, radiusOf, totalMass } from './drops.ts';
import type { Frame } from './frame.ts';
import type { Light } from './light.ts';
import type { Mover } from './movers.ts';
import { clamp01, easeIO, mix, wrap } from './time.ts';

type Props = { mass?: number; weight?: number; warmth?: number; grey?: number };
/**
 * Change a property toward a value, by k (0 none, 1 there). Not motion: the same with reduced motion. Mass changes only
 * where ink enters (lay) or leaves (soak); everywhere else it is conserved.
 */
export const change = (ds: readonly Drop[], to: Props, k: number): Drop[] =>
  ds.map((d) => ({
    ...d,
    mass: to.mass === undefined ? d.mass : mix(d.mass, to.mass, k),
    weight: to.weight === undefined ? d.weight : mix(d.weight, to.weight, k),
    warmth: to.warmth === undefined ? d.warmth : mix(d.warmth, to.warmth, k),
    grey: to.grey === undefined ? d.grey : mix(d.grey, to.grey, k),
  }));

/**
 * Move each drop to its place, by k, easing in and out; with stagger (0..1, a share of the whole time) each drop starts a
 * little after the one before. The counts must match: divide or join first. Still form: nothing travels; the drops fade
 * out where they were as they fade in where they go.
 */
export function move(
  ds: readonly Drop[],
  to: readonly Point[],
  k: number,
  f: Pick<Frame, 'still'>,
  stagger = 0,
): Drop[] {
  if (ds.length !== to.length)
    throw new RangeError(`move: ${ds.length} drops to ${to.length} places; divide or join first`);
  if (f.still) {
    const there = clamp01(k);
    const out: Drop[] = [];
    ds.forEach((d, i) => {
      const p = to[i] ?? [d.x, d.y];
      if (there < 1) out.push({ ...d, weight: d.weight * (1 - there) });
      if (there > 0) out.push({ ...d, x: p[0], y: p[1], weight: d.weight * there });
    });
    return out;
  }
  const n = ds.length;
  return ds.map((d, i) => {
    const p = to[i] ?? [d.x, d.y];
    const start = n > 1 ? (stagger * i) / (n - 1) : 0;
    const u = easeIO((k - start) / Math.max(1e-6, 1 - stagger));
    return { ...d, x: mix(d.x, p[0], u), y: mix(d.y, p[1], u) };
  });
}

/** Split a drop into n drops at its place, each a share of its mass. */
export const split = (d: Drop, n: number): Drop[] =>
  n <= 0 ? [] : Array.from({ length: n }, () => ({ ...d, mass: d.mass / n }));

/** Join drops into one, at their centre of mass, with all their mass; weight, warmth and grey are its drops', by mass. */
export function join(ds: readonly Drop[]): Drop {
  const m = totalMass(ds);
  const by = (k: (d: Drop) => number): number =>
    m > 0 ? ds.reduce((a, d) => a + k(d) * d.mass, 0) / m : ds.reduce((a, d) => a + k(d), 0) / Math.max(1, ds.length);
  return {
    x: by((d) => d.x),
    y: by((d) => d.y),
    mass: m,
    weight: by((d) => d.weight),
    warmth: by((d) => d.warmth),
    grey: by((d) => d.grey),
  };
}

/**
 * The light a warm drop gives: centred on it, wider and stronger as it warms and as a mover (the breath) rises. Light
 * comes out of ink that has warmed.
 */
export function emit(d: Drop, depth: number, rising = 0.5): Light {
  const r = radiusOf(d);
  return {
    x: d.x,
    y: d.y,
    depth,
    radius: r * (2.2 + (0.3 + 0.5 * rising) * d.warmth * 2),
    strength: d.warmth * (0.75 + 0.25 * rising),
    sign: 1,
  };
}

/** Oscillate about 1 by a share, following a mover. Still form: held at its middle. */
export const oscillate = (m: Mover, t: number, share: number, f: Pick<Frame, 'still'>): number =>
  f.still ? 1 : 1 + share * (2 * m(t) - 1);

/** Lock two phases (radians): a drawn toward b by k, the short way round. */
export const lock = (a: number, b: number, k: number): number => a + wrap(b - a) * clamp01(k);
