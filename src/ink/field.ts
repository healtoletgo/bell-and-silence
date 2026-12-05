// The field (ink and light, Medium 1): every drop adds q / d² at each point, and a point is ink where the sum passes one,
// softly from LO to HI. So drops near each other bridge and run together like mercury. The shader runs these same sums;
// hit testing reads them here, so what is pressed is what is drawn.
import type { Drop } from './drops.ts';
import { smooth } from './time.ts';

/** The soft edge: ink begins at LO and is full at HI. */
export const LO = 0.8;
export const HI = 1.25;
/** A drop's field is cut at CUT radii and lowered to meet zero there, so each drop touches only its own neighbourhood. */
export const CUT = 8;
/** Kept off zero at a drop's centre (px²): the field is finite everywhere. */
export const SOFT2 = 0.25;
/** The most one drop adds at a point (the shader stores the field in half floats). */
export const PEAK = 64;

/** One drop's share of the field at (x, y). */
export function shareAt(d: Pick<Drop, 'x' | 'y' | 'mass'>, x: number, y: number): number {
  if (d.mass <= 0) return 0;
  const dx = x - d.x;
  const dy = y - d.y;
  const v = Math.min(PEAK, d.mass / (dx * dx + dy * dy + SOFT2)) - 1 / (CUT * CUT);
  return Math.max(0, v);
}

export interface Sum {
  /** the field */
  F: number;
  /** weight, warmth and grey, each weighted by the field */
  weight: number;
  warmth: number;
  grey: number;
}
/**
 * Drops as strips, kept under a key (a thing, or the drops' own array) while its drops do not change: a sum over every
 * drop's place, mass, values and thing, cheap beside finding the strips, says whether they have. Hits ask many points of
 * the same drops; a scene's frame asks again of drops that have not moved.
 */
const kept = new WeakMap<object, { n: number; sig: number; st: ReturnType<typeof strips> }>();
export function keptStrips<D extends StripDrop>(key: object, ds: readonly D[]): ReturnType<typeof strips> {
  let sig = 0;
  for (let i = 0; i < ds.length; i++) {
    const d = ds[i] as D;
    sig +=
      (i + 1) *
      (d.x * 1.31 + d.y * 1.73 + d.mass * 2.11 + d.weight + d.warmth * 3.7 + d.grey * 5.3 + (d.of ?? 0) * 7.1);
  }
  const k = kept.get(key);
  if (k && k.n === ds.length && k.sig === sig) return k.st;
  const st = strips(ds);
  kept.set(key, { n: ds.length, sig, st });
  return st;
}

/**
 * The field of some drops at (x, y), with what they carry, weighted by each one's share. A close run of drops is summed
 * as its strip (the mesh path), so this is what the renderer draws, on either path.
 */
export function fieldAt(ds: readonly Drop[], x: number, y: number): Sum {
  let F = 0;
  let weight = 0;
  let warmth = 0;
  let grey = 0;
  const { pieces, lone } = keptStrips(ds, ds);
  for (const k of lone) {
    const d = ds[k];
    if (!d) continue;
    const v = shareAt(d, x, y);
    if (!v) continue;
    F += v;
    weight += v * d.weight;
    warmth += v * d.warmth;
    grey += v * d.grey;
  }
  for (const p of pieces) {
    const { v, s } = pieceAt(p, x, y);
    if (!v) continue;
    const a = ds[p.i];
    const b = ds[p.j];
    if (!a || !b) continue;
    F += v;
    weight += v * (a.weight + (b.weight - a.weight) * s);
    warmth += v * (a.warmth + (b.warmth - a.warmth) * s);
    grey += v * (a.grey + (b.grey - a.grey) * s);
  }
  return F > 0
    ? { F, weight: weight / F, warmth: warmth / F, grey: grey / F }
    : { F: 0, weight: 0, warmth: 0, grey: 0 };
}

/** How much ink covers a point: the soft edge times how solid the ink there is. */
export const coverage = (s: Sum): number => smooth(LO, HI, s.F) * Math.min(1, s.weight);

/** Thickness: 0 at the edge (the field at 1), toward 1 deep inside. Light shows through thin ink by it. */
export const thickness = (F: number): number => (F <= 1 ? 0 : (F - 1) / (F + 1));

/** The height of ink's surface, for which way it faces a light: 0 at the edge, a dome over a drop (1 − 1/√F). */
export const height = (F: number): number => (F <= 1 ? 0 : 1 - 1 / Math.sqrt(F));

// ---------------------------------------------------------------- strips (the mesh path, docs/ink/core.html, section 10)
// A run of drops, each close behind the last, is drawn as a strip: the continuous line of ink those drops lay, which is
// what their sum tends to as they come closer. Each piece between two drops holds half of each (the run's ends hold
// the other halves), so a strip weighs what its drops weigh; its field at a point is the drops' kernel integrated along
// the piece, a closed form, so it is exact at every pixel and never interpolated across a triangle.

/** Two drops are a piece of one strip when their centres are no farther apart than this share of the smaller radius. */
export const JOIN = 0.6;
/** Drops closer than this (px) always join: no finer than the finest texel (one CSS px). */
export const NEAR = 1;
/** ... and the larger radius is no more than this many times the smaller (a gentle taper). */
export const TAPER = 1.4;

/**
 * One piece of a strip: a straight stretch from a to b, its mass per unit length and its drops per unit length at each
 * end (each linear between), and the two drops it runs between (i to j), whose other values (colour, weight, warmth) it carries
 * linearly. A run's ends are half a drop's spacing more, each a piece with i = j.
 */
export interface Piece {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  ma: number;
  mb: number;
  na: number;
  nb: number;
  i: number;
  j: number;
}

/**
 * What a strip is made of: drops, and on the page the thing each came from (a run never crosses from one thing to
 * another, so the renderer, which draws a thing with the parts grown from it, splits as hits on one thing do).
 */
export type StripDrop = Pick<Drop, 'x' | 'y' | 'mass' | 'weight' | 'warmth' | 'grey'> & { of?: number };

/** Whether drop b follows drop a closely enough to be the next piece of its strip. */
function joins(a: StripDrop, b: StripDrop): boolean {
  if (a.of !== b.of) return false;
  const ra = Math.sqrt(a.mass);
  const rb = Math.sqrt(b.mass);
  const lo = Math.min(ra, rb);
  const L = Math.hypot(b.x - a.x, b.y - a.y);
  // two drops closer than NEAR join whatever their size: no texel can see between them (a fine stroke's drops)
  return lo > 0 && L > 1e-4 && (L <= JOIN * lo || L <= NEAR) && Math.max(ra, rb) <= TAPER * lo;
}

/** How far a drop may lie off its piece's line, as a share of its radius, and how far its values may stray from linear. */
export const STRAIGHT = 0.015;
export const LINEAR = 0.015;
/** The most gaps between drops one piece spans: long enough that pieces overlap about 2.5 deep (a drop's field reaches 8 radii), short
 * enough that finding them stays linear in the drops. */
export const LONGEST = 32;

/**
 * Drops as strips and lone drops. Each run of two or more drops that join is pieces, as long as the run stays straight
 * and its mass per length and its other values (given by values) stay linear along them, with half a piece at each end.
 */
export function strips<D extends StripDrop>(ds: readonly D[]): { pieces: Piece[]; lone: number[] } {
  const pieces: Piece[] = [];
  const lone: number[] = [];
  const N = ds.length;
  const at = (k: number): D => ds[k] as D;
  // each drop's gap to the next (0 where the next does not join it), and its values, once
  const gap = new Float64Array(N);
  for (let k = 0; k + 1 < N; k++)
    if (joins(at(k), at(k + 1))) gap[k] = Math.hypot(at(k + 1).x - at(k).x, at(k + 1).y - at(k).y);
  // what a strip carries linearly between its drops: the drop's own values (its colour on the page follows from them)
  const val = (k: number): readonly number[] => [at(k).weight, at(k).warmth, at(k).grey];
  // a drop's spacing within its run: the mean of its gaps (an end drop has one); its mass and drops per length from it
  const spacing = (k: number): number => {
    const l = k > 0 ? (gap[k - 1] ?? 0) : 0;
    const r = gap[k] ?? 0;
    return l && r ? (l + r) / 2 : l || r;
  };
  const mpl = (k: number): number => at(k).mass / spacing(k);
  const npl = (k: number): number => 1 / spacing(k);
  // whether drops k..m lie on one straight piece, their mass, drops and values per length linear along it
  const fits = (k: number, m: number): boolean => {
    const a = at(k);
    const b = at(m);
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len <= 0) return false;
    const ux = (b.x - a.x) / len;
    const uy = (b.y - a.y) / len;
    const ma = mpl(k);
    const mb = mpl(m);
    const na = npl(k);
    const nb = npl(m);
    const va = val(k);
    const vb = val(m);
    let along = 0;
    for (let q = k + 1; q < m; q++) {
      const d = at(q);
      along += gap[q - 1] ?? 0;
      const s = along / len;
      if (Math.abs((d.x - a.x) * -uy + (d.y - a.y) * ux) > STRAIGHT * Math.sqrt(d.mass)) return false;
      const want = ma + (mb - ma) * s;
      if (Math.abs(mpl(q) - want) > LINEAR * want) return false;
      const nw = na + (nb - na) * s;
      if (Math.abs(npl(q) - nw) > LINEAR * nw) return false;
      const v = val(q);
      for (let c = 0; c < v.length; c++) {
        const w = (va[c] ?? 0) + ((vb[c] ?? 0) - (va[c] ?? 0)) * s;
        if (Math.abs((v[c] ?? 0) - w) > LINEAR * Math.max(1, Math.abs(w))) return false;
      }
    }
    return Math.abs(along + (gap[m - 1] ?? 0) - len) <= STRAIGHT * len;
  };
  // an end of a run: an end drop's spacing is its one gap; its run goes on half that beyond it, at its own mass and drops
  // per length, so the run holds all of the end drop's mass
  const cap = (e: number, o: number): void => {
    const d = at(e);
    const L = spacing(e);
    const m = d.mass / L;
    const ux = (d.x - at(o).x) / L;
    const uy = (d.y - at(o).y) / L;
    pieces.push({
      ax: d.x,
      ay: d.y,
      bx: d.x + (ux * L) / 2,
      by: d.y + (uy * L) / 2,
      ma: m,
      mb: m,
      na: 1 / L,
      nb: 1 / L,
      i: e,
      j: e,
    });
  };
  let i = 0;
  while (i < N) {
    let j = i;
    while (j + 1 < N && gap[j]) j++;
    if (j === i) {
      lone.push(i);
      i++;
      continue;
    }
    cap(i, i + 1);
    let k = i;
    while (k < j) {
      // a piece from k that fits: LONGEST gaps, or half that, and so on (not always the longest that would fit, which
      // costs pieces, never exactness)
      let m = Math.min(j, k + LONGEST);
      while (m > k + 1 && !fits(k, m)) m = k + ((m - k) >> 1);
      const a = at(k);
      const b = at(m);
      pieces.push({ ax: a.x, ay: a.y, bx: b.x, by: b.y, ma: mpl(k), mb: mpl(m), na: npl(k), nb: npl(m), i: k, j: m });
      k = m;
    }
    cap(j, j - 1);
    i = j + 1;
  }
  return { pieces, lone };
}

/**
 * A piece's share of the field at (x, y), and how far along it (0..1) the point's foot is: the drops' kernel
 * q / (d² + SOFT2) − 1 / CUT², integrated along the piece where it is positive, its mass per length linear from a to b.
 */
export function pieceAt(p: Piece, x: number, y: number): { v: number; s: number } {
  const dx = p.bx - p.ax;
  const dy = p.by - p.ay;
  const L = Math.hypot(dx, dy);
  if (L <= 0) return { v: 0, s: 0 };
  const ux = dx / L;
  const uy = dy / L;
  const t = (x - p.ax) * ux + (y - p.ay) * uy; // along, from a
  const rho2 = ((x - p.ax) * -uy + (y - p.ay) * ux) ** 2 + SOFT2;
  const r = Math.sqrt(rho2);
  const s = Math.min(1, Math.max(0, t / L));
  // the cut: a drop of mass q reaches CUT² q − SOFT2 (squared) from its centre; here, the mass at the foot
  const nf = p.na + (p.nb - p.na) * s;
  const qf = (p.ma + (p.mb - p.ma) * s) / nf;
  const X2 = CUT * CUT * qf - rho2;
  if (X2 <= 0) return { v: 0, s };
  const X = Math.sqrt(X2);
  const lo = Math.max(-t, -X); // the piece runs from -t to L - t about the foot
  const hi = Math.min(L - t, X);
  if (hi <= lo) return { v: 0, s };
  const alpha = p.ma + ((p.mb - p.ma) * t) / L; // mass per length at the foot, and its slope
  const beta = (p.mb - p.ma) / L;
  const nu = p.na + ((p.nb - p.na) * t) / L; // drops per length at the foot, and its slope
  const nup = (p.nb - p.na) / L;
  const v =
    (alpha / r) * (Math.atan(hi / r) - Math.atan(lo / r)) +
    (beta / 2) * Math.log((rho2 + hi * hi) / (rho2 + lo * lo)) -
    (nu * (hi - lo) + (nup * (hi * hi - lo * lo)) / 2) / (CUT * CUT);
  return { v: Math.max(0, v), s };
}
