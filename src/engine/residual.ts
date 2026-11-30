// The strike-noise residual (spec 16): seeded, band-passed noise under an envelope.
import { gammaFromT60, rng } from './math.ts';
import type { Residual } from './types.ts';

function biquadBandpass(f0: number, q: number, fs: number) {
  const w = (2 * Math.PI * Math.min(f0, fs * 0.45)) / fs;
  const alpha = Math.sin(w) / (2 * q);
  const a0 = 1 + alpha;
  return { b0: alpha / a0, b1: 0, b2: -alpha / a0, a1: (-2 * Math.cos(w)) / a0, a2: (1 - alpha) / a0 };
}

export function renderResidual(
  res: Residual,
  fs: number,
  channels: number,
  gain: number,
  freqScale: number,
): Float32Array[] {
  const n = Math.max(1, Math.round((res.durationSeconds / freqScale) * fs));
  const out: Float32Array[] = [];
  const rnd = rng(res.seed);
  const common = new Float64Array(n);
  for (let i = 0; i < n; i++) common[i] = rnd.signed();
  const att = Math.max(1, (res.envelope.attackSeconds / freqScale) * fs);
  const dec = gammaFromT60(res.envelope.decayT60Seconds / freqScale) / fs;
  for (let ch = 0; ch < channels; ch++) {
    const own = rng(`${res.seed}/ch${ch}`);
    const bq = biquadBandpass(res.filter.frequencyHz * freqScale, res.filter.q ?? 0.7, fs);
    let x1 = 0;
    let x2 = 0;
    let y1 = 0;
    let y2 = 0;
    const y = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = 0.8 * (common[i] ?? 0) + 0.2 * own.signed();
      const v = bq.b0 * x + bq.b1 * x1 + bq.b2 * x2 - bq.a1 * y1 - bq.a2 * y2;
      x2 = x1;
      x1 = x;
      y2 = y1;
      y1 = v;
      const env = (i < att ? 0.5 - 0.5 * Math.cos((Math.PI * i) / att) : 1) * Math.exp(-dec * i);
      const fade = i > n - 64 ? (n - i) / 64 : 1;
      y[i] = v * env * fade * res.gain * gain;
    }
    out.push(y);
  }
  return out;
}
