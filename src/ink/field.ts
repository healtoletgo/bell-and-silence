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
/** The field of some drops at (x, y), with what they carry, weighted by each one's share. */
export function fieldAt(ds: readonly Drop[], x: number, y: number): Sum {
  let F = 0;
  let weight = 0;
  let warmth = 0;
  let grey = 0;
  for (const d of ds) {
    const v = shareAt(d, x, y);
    if (!v) continue;
    F += v;
    weight += v * d.weight;
    warmth += v * d.warmth;
    grey += v * d.grey;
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
