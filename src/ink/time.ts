// Timing (ink and light, Grammar: timing): ease for a verb with a known length, spring for motion driven by an input.
// A spring overshoots only on a picture of a physical thing, never on an indicator.
import { clamp01 } from '../engine/math.ts';

export { clamp01 };
/** 0 at a, 1 at b, easing in and out between. */
export const smooth = (a: number, b: number, x: number): number => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** Arriving: cubic out, 1 − (1 − t)³. */
export const ease = (t: number): number => 1 - (1 - clamp01(t)) ** 3;
/** Travelling: cubic in and out. */
export const easeIO = (t: number): number => {
  const u = clamp01(t);
  return u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2;
};
/** A swell's shape: cosine, 0 to 1 and back over one period. */
export const cosEase = (t: number): number => 0.5 - 0.5 * Math.cos(Math.PI * clamp01(t));
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
export const TAU = Math.PI * 2;
/** An angle in −π..π. */
export const wrap = (a: number): number => ((((a + Math.PI) % TAU) + TAU) % TAU) - Math.PI;

/**
 * A spring's answer to a step, x in settling units (1 = settled). A picture's spring overshoots a little and comes back;
 * an indicator's is critically damped, so it never shows a value past its truth.
 */
export function spring(x: number, o: { indicator?: boolean } = {}): number {
  if (x <= 0) return 0;
  if (o.indicator) return 1 - Math.exp(-6 * x) * (1 + 6 * x);
  return 1 - Math.exp(-6 * x) * (Math.cos(9.5 * x) + 0.63 * Math.sin(9.5 * x));
}
