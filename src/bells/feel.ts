// How a bell feels through a phone's motor: worked out from the bell's own strike and decay, in this
// one place; both phones play what comes of it. DESIGN.md, "Vibration".

import { atUnitForce, compile, type Patch } from '../engine/index.ts';

export interface Feel {
  /** [seconds after the strike, strength 0..1], at most POINTS, in time order: the summed decay */
  points: [number, number][];
  /** 0 a round, soft onset .. 1 a crisp tick: the mallet's contact time and where the pitch energy lies */
  sharp: number;
}

export const POINTS = 16;
/** Below this a motor renders nothing worth feeling: the tail is cut there (to be tuned on phones). */
export const FLOOR = 0.06;
/** No strike is felt longer than this, seconds (to be tuned on phones). */
export const CAP_S = 6;
/** The rate the bell is compiled at to be measured: any fixed one does. */
const RATE = 48000;

const unit = (x: number): number => Math.min(1, Math.max(0, x));
/** Where x lies from a to b on a scale of ratios, 0..1. */
const between = (x: number, a: number, b: number): number => unit(Math.log(x / a) / Math.log(b / a));

/** Throws what compile throws for a bell that cannot be made, and for one with nothing to hear. */
export function feelOf(patch: Patch): Feel {
  const plan = compile(atUnitForce(patch), RATE);
  let start = 0;
  let weighted = 0;
  for (let i = 0; i < plan.modeCount; i++) {
    const a = plan.effMag[i] ?? 0;
    start += a;
    weighted += a * (plan.freq[i] ?? 0);
  }
  if (!(start > 0) || !Number.isFinite(start)) throw new Error('the bell has no sounding mode to feel');
  // force: forte (0 dB) is full strength, and a softer strike weaker, at half the sound's slope
  const force = Math.min(1, Math.max(0.2, 10 ** ((patch.mallet?.strengthDb ?? 0) / 40)));
  const envelope = (t: number): number => {
    let sum = 0;
    for (let i = 0; i < plan.modeCount; i++) sum += (plan.effMag[i] ?? 0) * 10 ** ((-3 * t) / (plan.t60[i] ?? 1));
    return (force * sum) / start;
  };
  // where the envelope falls under the floor (it only falls), or the cap
  let end = CAP_S;
  if (envelope(CAP_S) < FLOOR) {
    let low = 0;
    for (let i = 0; i < 30; i++) {
      const mid = (low + end) / 2;
      if (envelope(mid) < FLOOR) end = mid;
      else low = mid;
    }
  }
  end = Math.max(0.05, end);
  // closer together at the onset, where it changes fastest
  const points = Array.from({ length: POINTS }, (_, k): [number, number] => {
    const t = end * (k / (POINTS - 1)) ** 1.6;
    return [Math.round(t * 1000) / 1000, Math.round(unit(envelope(t)) * 1000) / 1000];
  });
  const pitch = between(weighted / start, 200, 4000);
  // a recorded strike carries no mallet: halfway
  const hard = patch.mallet ? between(patch.mallet.contactDurationSeconds, 0.016, 0.0003) : 0.5;
  return { points, sharp: Math.round(((pitch + hard) / 2) * 1000) / 1000 };
}
