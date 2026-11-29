// The room (spec 17.3): a procedural, wet-only impulse response.
import { gammaFromT60, rng } from './math.ts';
import type { RoomName } from './types.ts';

interface Room {
  t60: number;
  pre: number;
  early: number;
  bright: number;
}

export const ROOMS: Readonly<Record<Exclude<RoomName, 'dry'>, Room>> = {
  small: { t60: 0.7, pre: 0.006, early: 6, bright: 6000 },
  hall: { t60: 2.6, pre: 0.018, early: 9, bright: 4200 },
  temple: { t60: 6.5, pre: 0.035, early: 12, bright: 3000 },
};

/** Two channels of unit energy, or null for the dry room. */
export function roomImpulse(name: RoomName, fs: number): [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>] | null {
  if (name === 'dry') return null;
  const r = ROOMS[name];
  const n = Math.round((r.t60 * 1.1 + r.pre) * fs);
  const rnd = rng(`room/${name}`);
  const out: [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>] = [new Float32Array(n), new Float32Array(n)];
  const g = gammaFromT60(r.t60) / fs;
  const pre = Math.round(r.pre * fs);
  out.forEach((ch, c) => {
    const own = rng(`room/${name}/${c}`);
    let lp = 0;
    let lp2 = 0;
    for (let i = pre; i < n; i++) {
      // the cutoff falls with time: high frequencies die first
      const t = (i - pre) / fs;
      const fc = r.bright * Math.exp(-t / (r.t60 * 0.35)) + 400;
      const a = 1 - Math.exp((-2 * Math.PI * fc) / fs);
      const x = 0.7 * rnd.signed() + 0.3 * own.signed();
      lp += a * (x - lp);
      lp2 += a * (lp - lp2);
      const onset = Math.min(1, (i - pre) / (0.01 * fs));
      ch[i] = lp2 * Math.exp(-g * (i - pre)) * onset;
    }
    // early reflections
    const er = rng(`room/${name}/early/${c}`);
    for (let k = 0; k < r.early; k++) {
      const at = pre + Math.round(er() * r.pre * 3 * fs);
      if (at < n) ch[at] = (ch[at] ?? 0) + (er.signed() > 0 ? 1 : -1) * 0.5 * Math.exp(-k * 0.25);
    }
  });
  for (const ch of out) {
    let e = 0;
    for (const v of ch) e += v * v;
    const s = 1 / Math.sqrt(e);
    for (let i = 0; i < ch.length; i++) ch[i] = (ch[i] ?? 0) * s;
  }
  return out;
}
