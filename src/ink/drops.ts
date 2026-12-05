// Every ink thing is drops (ink and light, Every ink thing is drops). A drop is a place in its thing's frame, a mass, a
// weight, a warmth and a grey; it has no colour and no depth of its own (both are its thing's). A stroke is drops along a
// path; a given outline is drops whose places are data.

export type Point = readonly [number, number];
export interface Drop {
  x: number;
  y: number;
  /** its area: a drop of mass q is √q across, as a radius */
  mass: number;
  /** how solid: faint while expected (toward 0), full when known (1) */
  weight: number;
  /** from the material's ink (0) to its brightest drop (1), and the light it gives */
  warmth: number;
  /** how far it has gone to the muted colour */
  grey: number;
}
export interface DropOptions {
  weight?: number;
  warmth?: number;
  grey?: number;
}

export const drop = (x: number, y: number, mass: number, o: DropOptions = {}): Drop => ({
  x,
  y,
  mass: Math.max(0, mass),
  weight: o.weight ?? 1,
  warmth: o.warmth ?? 0,
  grey: o.grey ?? 0,
});

export const radiusOf = (d: Drop): number => Math.sqrt(d.mass);
export const totalMass = (ds: readonly Drop[]): number => ds.reduce((a, d) => a + d.mass, 0);

/** The length of a path. */
export function lengthOf(path: readonly Point[]): number {
  let l = 0;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1];
    const b = path[i];
    if (a && b) l += Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  return l;
}

/** The place s (0..1 of the length) along a path, and the direction it runs there. */
export function pointAlong(path: readonly Point[], s: number): { p: Point; dir: Point } {
  const total = lengthOf(path);
  let want = Math.min(1, Math.max(0, s)) * total;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1];
    const b = path[i];
    if (!a || !b) continue;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (want <= l || i === path.length - 1) {
      const u = l > 0 ? Math.min(1, want / l) : 0;
      return {
        p: [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u],
        dir: l > 0 ? [(b[0] - a[0]) / l, (b[1] - a[1]) / l] : [1, 0],
      };
    }
    want -= l;
  }
  const only = path[0] ?? [0, 0];
  return { p: only, dir: [1, 0] };
}

/** n places spaced evenly along paths (a closed path repeats its first place), the first half a step in. */
export function spaced(paths: readonly (readonly Point[])[], n: number): Point[] {
  const segs: [Point, Point, number][] = [];
  let total = 0;
  for (const pl of paths)
    for (let i = 1; i < pl.length; i++) {
      const a = pl[i - 1];
      const b = pl[i];
      if (!a || !b) continue;
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      segs.push([a, b, l]);
      total += l;
    }
  const out: Point[] = [];
  if (n <= 0 || total <= 0) return out;
  const step = total / n;
  let at = step / 2;
  let acc = 0;
  for (const [a, b, l] of segs) {
    while (at <= acc + l && out.length < n) {
      const u = (at - acc) / l;
      out.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]);
      at += step;
    }
    acc += l;
  }
  const last = out[out.length - 1] ?? segs[0]?.[0] ?? [0, 0];
  while (out.length < n) out.push(last);
  return out;
}

/**
 * stroke(path, profile): drops along a path, each drop's radius what the profile says there (in the path's units, as s
 * goes 0..1), close enough to run together into a row about 3.8 times as wide as the profile. A leaf and a petal are
 * profiles. The renderer draws such a close run as its strip (field.ts), the same field.
 */
/** The least spacing of a stroke's drops (px): below a texel, closer drops add only cost. */
const FINE = 0.9;
export function stroke(path: readonly Point[], profile: (s: number) => number, o: DropOptions = {}): Drop[] {
  const total = lengthOf(path);
  const out: Drop[] = [];
  if (total <= 0) return out;
  // one walk along the path: the segment a place falls in only moves forward (what pointAlong finds for each place)
  let seg = 1;
  let before = 0; // the length of the path before segment seg
  let at = 0;
  for (let guard = 0; guard < 4096 && at <= total; guard++) {
    const s = at / total;
    const r = Math.max(0.05, profile(s));
    const want = Math.min(1, Math.max(0, s)) * total;
    let p: Point = path[0] ?? [0, 0];
    for (; seg < path.length; seg++) {
      const a = path[seg - 1] as Point;
      const b = path[seg] as Point;
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (want - before <= l || seg === path.length - 1) {
        const u = l > 0 ? Math.min(1, (want - before) / l) : 0;
        p = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
        break;
      }
      before += l;
    }
    // drops 0.35 radii apart; where the stroke is finer than a pixel (radius under 1), up to FINE px apart, each heavier by
    // as much: the mass per length (what the field of a line is) is the same, with far fewer drops, and they still join
    // (field.ts, NEAR). Wider strokes are as they were: each drop as wide as the profile.
    const step = Math.max(0.35 * r, r < 1 ? Math.min(FINE, total / 2) : 0, total / 4000);
    out.push(drop(p[0], p[1], r * r * (step / (0.35 * r)), o));
    at += step;
  }
  return out;
}

/** A given outline: drops at places the data gives (a hill's ridge, a body's skin), each of the given mass. */
export const given = (places: readonly Point[], mass: number | ((i: number) => number), o: DropOptions = {}): Drop[] =>
  places.map((p, i) => drop(p[0], p[1], typeof mass === 'function' ? mass(i) : mass, o));
