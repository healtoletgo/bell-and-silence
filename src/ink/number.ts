// One number per thing, a stream per part (ink and light, Things: streams). The random source is the app's own
// rng(number, stream), so there is one; noise is the language's shared, deterministic noise for things two devices draw alike.
import { hashString, rng } from '../engine/math.ts';

export { rng };

/** 0..1 from a whole number: the same on every device. */
export function hash01(n: number): number {
  let h = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * noise(number, channel, t, period): a value 0..1 for each whole period of time, from the number and the channel only,
 * smoothed between periods. No Math.random: two devices with one number and one clock draw the same.
 */
export function noise(number: number, channel: number | string, t: number, period: number): number {
  const ch = typeof channel === 'string' ? hashString(channel) : channel;
  const x = t / period;
  const i = Math.floor(x);
  const f = x - i;
  const k = (number * 31 + ch * 977) | 0;
  const a = hash01(k + i * 7919);
  const b = hash01(k + (i + 1) * 7919);
  return a + (b - a) * f * f * (3 - 2 * f);
}
