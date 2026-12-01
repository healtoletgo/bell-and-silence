// A bell's sound as the watch plays it, made the same way on the phone (native.ts, for your own
// bells) and at build time (scripts/watch-bells.ts, for the built-in ones, which go inside the watch
// app): keyed by its patch at unit force, mono at RATE, its tail trimmed below −60 dB, 20 s at most, 16-bit WAV.
import { atUnitForce, encodeWav, type Patch } from './engine/index.ts';
import { hash } from './score/time.ts';

/** The watch's rate: light enough to send, high enough for a bell. */
export const WATCH_RATE = 22050;

/** A bell's sound, as a short key: the same sound, the same key, on the phone and at build time.
 *  Its numbers are taken to 9 digits, since the engines' Math.exp and the like may differ in the
 *  last place; its force is not in it (a soft strike is the same sound, quieter: the watch applies
 *  the force as a gain). */
export const watchKey = (p: Patch): string =>
  hash(
    JSON.stringify(atUnitForce(p), (_k, v: unknown) => (typeof v === 'number' ? Number(v.toPrecision(9)) : v)),
  ).toString(36);

/** A rendered bell (left, and right if stereo, at `rate`) as the watch's WAV bytes. */
export function watchWav(L: ArrayLike<number>, R: ArrayLike<number> | null, rate: number): Uint8Array {
  const step = rate / WATCH_RATE;
  const n = Math.min(Math.floor(L.length / step), WATCH_RATE * 20);
  const out = new Float32Array(n);
  let peak = 0;
  for (let i = 0; i < n; i++) {
    // a box filter over the samples each output sample stands for (enough against aliasing for a bell)
    const a = Math.floor(i * step);
    const b = Math.max(a + 1, Math.floor((i + 1) * step));
    let sum = 0;
    for (let j = a; j < b; j++) sum += (L[j] ?? 0) + (R?.[j] ?? L[j] ?? 0);
    const v = sum / (2 * (b - a));
    out[i] = v;
    peak = Math.max(peak, Math.abs(v));
  }
  let end = n;
  while (end > 0 && Math.abs(out[end - 1] ?? 0) < peak * 0.001) end--;
  return new Uint8Array(
    encodeWav([out.subarray(0, Math.min(n, end + Math.floor(WATCH_RATE * 0.05)))], WATCH_RATE, 16).buffer,
  );
}
