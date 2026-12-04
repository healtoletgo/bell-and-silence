// Movers (ink and light, Principles: every change of ink mirrors a mover). A mover is a function from a time (ms) to a
// number from 0 to 1. The clock itself is the scene's input; these are readings of it.
import { clamp01, cosEase } from './time.ts';

export type Mover = (t: number) => number;

/** A phase of the clock: 0 to 1 over every period. */
export const cycle =
  (periodMs: number): Mover =>
  (t) =>
    (((t / periodMs) % 1) + 1) % 1;

/** A step of the app's state as a mover: 0 before `from`, 1 after `to`. */
export const span =
  (from: number, to: number): Mover =>
  (t) =>
    to <= from ? (t >= to ? 1 : 0) : clamp01((t - from) / (to - from));

/** The latest strike's envelope: 1 as it is struck, fading to 0 over its length (strength (1 − t)^1.5). */
export const bell =
  (strikes: readonly number[], lengthMs: number): Mover =>
  (t) => {
    let last = Number.NEGATIVE_INFINITY;
    for (const s of strikes) if (s <= t && s > last) last = s;
    const u = (t - last) / lengthMs;
    return u >= 1 || !Number.isFinite(u) ? 0 : (1 - u) ** 1.5;
  };

export interface Pace {
  inMs: number;
  outMs: number;
  /** held full, after the in-breath */
  holdMs?: number;
}
export interface Breath {
  /** 0 empty to 1 full: the same reading as the app's Signals.breath.expansion */
  expansion: Mover;
  /** 0 to 1 through one whole breath */
  phase: Mover;
  /** 0 to 1 through this breath's in-breath (1 once it is over) */
  inhale: Mover;
  /** 0 to 1 through this breath's out-breath (0 until it begins) */
  exhale: Mover;
  /** a reading, not a mover: whole breaths begun before t (the first breath is 0) */
  count: (t: number) => number;
  periodMs: number;
}

/** A paced breath from time 0: in, held, out, and again. */
export function breath(pace: Pace): Breath {
  const hold = pace.holdMs ?? 0;
  const P = pace.inMs + hold + pace.outMs;
  const within = (t: number): number => ((t % P) + P) % P;
  const inhale: Mover = (t) => clamp01(within(t) / pace.inMs);
  const exhale: Mover = (t) => clamp01((within(t) - pace.inMs - hold) / pace.outMs);
  return {
    expansion: (t) => cosEase(inhale(t)) * (1 - cosEase(exhale(t))),
    phase: (t) => within(t) / P,
    inhale,
    exhale,
    count: (t) => Math.floor(t / P),
    periodMs: P,
  };
}
