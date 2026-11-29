// Nothing changes abruptly: every visual value that moves goes toward its target through a
// critically damped spring. A new target takes over from where the value is and how fast it is
// already moving, so retargeting never jumps and never snaps back. Pure: no DOM.

import { clamp01 } from './engine/math.ts';

/** A value on its way to a target. */
export interface Eased {
  value: number;
  velocity: number;
}
export const eased = (value: number): Eased => ({ value, velocity: 0 });

/**
 * Move `e` toward `target` over `dt` seconds, settling in about `seconds` (a critically damped
 * spring: no overshoot; the velocity it has is kept). 0 seconds jumps, for reduced motion and first frames.
 */
export function toward(e: Eased, target: number, dt: number, seconds: number): number {
  if (seconds <= 0 || !Number.isFinite(dt)) {
    e.value = target;
    e.velocity = 0;
    return target;
  }
  // settles to within about 1% of the distance in `seconds`
  const w = 6.6 / seconds;
  const step = Math.min(dt, 0.1);
  const x = e.value - target;
  const k = Math.exp(-w * step);
  const temp = (e.velocity + w * x) * step;
  e.velocity = (e.velocity - w * temp) * k;
  e.value = target + (x + temp) * k;
  if (Math.abs(e.value - target) < 1e-5 && Math.abs(e.velocity) < 1e-5) {
    e.value = target;
    e.velocity = 0;
  }
  return e.value;
}

/** Smooth 0..1 with an ease in and out (cosine), for breathing and fades whose ends are known. */
export const cosEase = (k: number): number => 0.5 - 0.5 * Math.cos(Math.PI * clamp01(k));
