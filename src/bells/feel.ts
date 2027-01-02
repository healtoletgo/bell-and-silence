// How a bell feels through a phone's motor: worked out from the bell's own strike and decay, in this
// one place; both phones play what comes of it. DESIGN.md, "Vibration".

import { atUnitForce, compile, type Patch } from '../engine/index.ts';

export interface Feel {
  /** [seconds after the strike, strength 0..1], at most POINTS, in time order: the summed decay */
  points: [number, number][];
  /** 0 a round, soft onset .. 1 a crisp tick: the mallet's contact time and where the pitch energy lies */
  sharp: number;
  /** what an Android motor plays of it, the phone's and the watch's alike (the iPhone plays the points): a
   *  strength 0..255 every STEP_MS */
  wave: number[];
  /** for a motor with no strengths: one pulse, ms, longer for a harder strike */
  pulse: number;
}

export const POINTS = 16;
/** Below this a motor renders nothing worth feeling: the tail is cut there (to be tuned on phones). */
export const FLOOR = 0.06;
/** No strike begins weaker than this, however soft or turned down. */
const LEAST = 0.2;
/** No strike is felt longer than this, seconds (to be tuned on phones). */
export const CAP_S = 6;
/** The rate the bell is compiled at to be measured: any fixed one does. */
const RATE = 48000;
/** The step of a waveform, ms (Felt.java and the watch's Sound.kt read the same). */
export const STEP_MS = 20;
/** A round strike swells in over at most this long, ms; a crisp one begins at its strength. */
const SWELL_MS = 60;

const unit = (x: number): number => Math.min(1, Math.max(0, x));
/** Where x lies from a to b on a scale of ratios, 0..1. */
const between = (x: number, a: number, b: number): number => unit(Math.log(x / a) / Math.log(b / a));

/** `strength`, 0 to 1, is how far Vibration is turned up: it weakens the strike, as a softer one is weaker, never under what a motor
 *  renders. Throws what compile throws for a bell that cannot be made, and for one with nothing to hear. */
export function feelOf(patch: Patch, strength = 1): Feel {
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
  const turned = LEAST + (1 - LEAST) * unit(strength);
  const force = Math.min(1, Math.max(LEAST, turned * 10 ** ((patch.mallet?.strengthDb ?? 0) / 40)));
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
  const sharp = Math.round(((pitch + hard) / 2) * 1000) / 1000;
  return { points, sharp, ...waveOf(points, sharp) };
}

/** The points as a motor's waveform: straight from each to the next, sampled every STEP_MS. */
export function waveOf(points: Feel['points'], sharp: number): Pick<Feel, 'wave' | 'pulse'> {
  const last = points.at(-1) ?? [0, 0];
  const n = Math.max(1, Math.ceil((last[0] * 1000) / STEP_MS));
  const swell = SWELL_MS * (1 - unit(sharp));
  let k = 0;
  const wave = Array.from({ length: n }, (_, i) => {
    const ms = (i + 0.5) * STEP_MS;
    while (k < points.length - 2 && (points[k + 1]?.[0] ?? 0) < ms / 1000) k++;
    const a = points[k] ?? last;
    const b = points[k + 1] ?? last;
    const f = b[0] > a[0] ? unit((ms / 1000 - a[0]) / (b[0] - a[0])) : 0;
    return Math.round(255 * (a[1] + (b[1] - a[1]) * f) * (ms < swell ? ms / swell : 1));
  });
  return { wave, pulse: Math.round(30 + 50 * (points[0]?.[1] ?? 0)) };
}
