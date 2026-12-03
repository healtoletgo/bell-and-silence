// Silent offline trials: today's Listener and the grid prototype on simulated speaker-to-microphone paths.
// node sim.ts [trials] [only-condition-substring]
import { readFileSync, writeFileSync } from 'node:fs';
import { OVER_BOWL, withBell } from '/Users/svincent/projects/bellsynth/src/chime/bell.ts';
import { chime, Listener, PAYLOAD_BYTES } from '/Users/svincent/projects/bellsynth/src/chime/modem.ts';
import { GridListener, type Opts } from './grid.ts';

const RATE = 48000;
const V = OVER_BOWL;
let seed = 12345;
const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());

interface Sig { x: Float32Array; pays: string[]; bowl: number[] }
const PRE = RATE; // a second before the bowl
const BOWL_LEAD = Math.round(RATE * 0.1);
function phrase(): { y: Float32Array; pay: string } {
  const p = new Uint8Array(PAYLOAD_BYTES);
  for (let i = 0; i < p.length; i++) p[i] = Math.floor(rnd() * 256);
  return { y: withBell(chime(p, RATE, V), RATE, Number(process.env.LEVEL ?? 0.08)), pay: Buffer.from(p).toString('hex') };
}
function make(second?: { at: number; gain: number }): Sig {
  const a = phrase();
  const extra = second ? Math.round(second.at * RATE) : 0;
  const x = new Float32Array(PRE + a.y.length + extra + RATE);
  x.set(a.y, PRE);
  const pays = [a.pay];
  const bowl = [PRE + BOWL_LEAD];
  if (second) {
    const b = phrase();
    for (let i = 0; i < b.y.length; i++) x[PRE + extra + i]! += b.y[i]! * second.gain;
    pays.push(b.pay);
    bowl.push(PRE + extra + BOWL_LEAD);
  }
  return { x, pays, bowl };
}
const rms = (x: Float32Array) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);

// ---- degradations ----
function biquad(x: Float32Array, type: 'lp' | 'hp' | 'peak', f: number, q = 0.707, db = 0): Float32Array {
  const w = (2 * Math.PI * f) / RATE;
  const al = Math.sin(w) / (2 * q);
  const cw = Math.cos(w);
  let b0, b1, b2, a0, a1, a2;
  if (type === 'lp') [b0, b1, b2, a0, a1, a2] = [(1 - cw) / 2, 1 - cw, (1 - cw) / 2, 1 + al, -2 * cw, 1 - al];
  else if (type === 'hp') [b0, b1, b2, a0, a1, a2] = [(1 + cw) / 2, -(1 + cw), (1 + cw) / 2, 1 + al, -2 * cw, 1 - al];
  else {
    const A = 10 ** (db / 40);
    [b0, b1, b2, a0, a1, a2] = [1 + al * A, -2 * cw, 1 - al * A, 1 + al / A, -2 * cw, 1 - al / A];
  }
  const y = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = (b0 * x[i]! + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1; x1 = x[i]!; y2 = y1; y1 = v; y[i] = v;
  }
  return y;
}
const phone = (x: Float32Array, hp: number, lp: number) =>
  biquad(biquad(biquad(biquad(x, 'hp', hp), 'hp', hp), 'lp', lp), 'peak', 3000, 1.5, 6);
function pink(n: number): Float32Array {
  const y = new Float32Array(n);
  let b0 = 0, b1 = 0, b2 = 0;
  for (let i = 0; i < n; i++) {
    const w = gauss();
    b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913;
    y[i] = b0 + b1 + b2 + w * 0.1848;
  }
  return y;
}
function addNoise(x: Float32Array, snrDb: number, kind: 'white' | 'pink'): Float32Array {
  const nz = kind === 'pink' ? pink(x.length) : Float32Array.from({ length: x.length }, gauss);
  const k = (rms(x.subarray(PRE, PRE + 4 * RATE)) / rms(nz)) * 10 ** (-snrDb / 20);
  return x.map((v, i) => v + k * nz[i]!);
}
/** other music: piano-like notes, harmonics 1..6, ~4 onsets/s, at `db` relative to the chime's mix */
function addMusic(x: Float32Array, db: number, pentatonicD: boolean): Float32Array {
  const m = new Float32Array(x.length);
  const scale = [2, 4, 6, 9, 11]; // D E F# A B (pitch classes)
  for (let t = 0; t < x.length; t += Math.round(RATE * (0.1 + rnd() * 0.4))) {
    let midi = 60 + Math.floor(rnd() * 36);
    if (pentatonicD) while (!scale.includes(midi % 12)) midi++;
    const f = 440 * 2 ** ((midi - 69) / 12);
    const len = Math.min(x.length - t, RATE * 1.5);
    const amp = 0.3 + rnd() * 0.7;
    for (let h = 1; h <= 6; h++) {
      const fh = f * h * Math.sqrt(1 + 0.0004 * h * h);
      if (fh > RATE * 0.45) break;
      const w = (2 * Math.PI * fh) / RATE;
      const dec = 1 / (RATE * (0.6 / h));
      for (let j = 0; j < len; j++) m[t + j]! += (amp / h) * Math.exp(-j * dec) * Math.sin(w * j);
    }
  }
  const k = (rms(x.subarray(PRE, PRE + 4 * RATE)) / rms(m)) * 10 ** (db / 20);
  return x.map((v, i) => v + k * m[i]!);
}
/** a Schroeder room: four combs and two allpasses for rt60 s, wet at `wet` of dry */
function reverb(x: Float32Array, rt60: number, wet: number): Float32Array {
  const y = new Float32Array(x.length);
  for (const d of [0.0297, 0.0371, 0.0411, 0.0437]) {
    const D = Math.round(d * RATE);
    const g = 10 ** ((-3 * d) / rt60);
    const buf = new Float32Array(x.length);
    for (let i = 0; i < x.length; i++) {
      buf[i] = x[i]! + (i >= D ? g * buf[i - D]! : 0);
      y[i]! += buf[i]! / 4;
    }
  }
  let z = y;
  for (const [d, g] of [[0.005, 0.7], [0.0017, 0.7]] as const) {
    const D = Math.round(d * RATE);
    const out = new Float32Array(x.length);
    for (let i = 0; i < x.length; i++) out[i] = -g * z[i]! + (i >= D ? z[i - D]! + g * out[i - D]! : 0);
    z = out;
  }
  const k = (rms(x) / rms(z)) * wet;
  return x.map((v, i) => v + k * z[i]!);
}
const clip = (x: Float32Array, gain: number) => x.map((v) => Math.max(-1, Math.min(1, v * gain)));
function resample(x: Float32Array, r: number): Float32Array {
  const n = Math.floor(x.length / r) - 1;
  return Float32Array.from({ length: n }, (_, i) => {
    const t = i * r;
    const j = Math.floor(t);
    return x[j]! + (x[j + 1]! - x[j]!) * (t - j);
  });
}
const gain = (x: Float32Array, g: number) => x.map((v) => v * g);

type Cond = { name: string; second?: { at: number; gain: number }; start?: number; f: (x: Float32Array) => Float32Array };
const CONDS: Cond[] = [
  { name: 'clean', f: (x) => x },
  { name: 'quiet (-30 dB)', f: (x) => addNoise(gain(x, 0.03), 60, 'white') },
  { name: 'white noise, SNR 20 dB', f: (x) => addNoise(x, 20, 'white') },
  { name: 'white noise, SNR 10 dB', f: (x) => addNoise(x, 10, 'white') },
  { name: 'white noise, SNR 5 dB', f: (x) => addNoise(x, 5, 'white') },
  { name: 'white noise, SNR 0 dB', f: (x) => addNoise(x, 0, 'white') },
  { name: 'pink noise, SNR 10 dB', f: (x) => addNoise(x, 10, 'pink') },
  { name: 'pink noise, SNR 0 dB', f: (x) => addNoise(x, 0, 'pink') },
  { name: 'phone (HP 500, LP 7k)', f: (x) => addNoise(phone(x, 500, 7000), 25, 'pink') },
  { name: 'tinny phone (HP 900, LP 4.5k)', f: (x) => addNoise(phone(x, 900, 4500), 25, 'pink') },
  { name: 'clipped (+12 dB)', f: (x) => clip(x, 4) },
  { name: 'clipped hard (+24 dB)', f: (x) => clip(x, 16) },
  { name: 'room, RT60 0.5 s', f: (x) => reverb(x, 0.5, 0.7) },
  { name: 'hall, RT60 1.5 s', f: (x) => reverb(x, 1.5, 1.0) },
  { name: 'music, -10 dB', f: (x) => addMusic(x, -10, false) },
  { name: 'music, 0 dB', f: (x) => addMusic(x, 0, false) },
  { name: 'music in D pentatonic, -10 dB', f: (x) => addMusic(x, -10, true) },
  { name: 'drift 100 ppm', f: (x) => resample(x, 1.0001) },
  { name: 'drift 0.5%', f: (x) => resample(x, 1.005) },
  { name: 'drift 1%', f: (x) => resample(x, 1.01) },
  { name: 'phone + room + pink 10 dB', f: (x) => addNoise(reverb(phone(x, 500, 7000), 0.5, 0.7), 10, 'pink') },
  { name: 'second phrase 1.5 s later', second: { at: 1.5, gain: 1 }, f: (x) => x },
  { name: 'second phrase 4.5 s later', second: { at: 4.5, gain: 1 }, f: (x) => x },
  { name: 'started 0.3 s after bowl', start: 0.3, f: (x) => x },
];

type Mk = (h: (p: Uint8Array) => void) => { push(x: Float32Array): void; reads?: { at: number; readAt: number }[] };
const LISTENERS: Record<string, Mk> = {
  today: (h) => new Listener(RATE, h, V),
  grid: (h) => new GridListener(RATE, h, V),
  grid120: (h) => new GridListener(RATE, h, V, { win: 0.12 } as Opts),
  grid200: (h) => new GridListener(RATE, h, V, { win: 0.2 } as Opts),
  grid200eq: (h) => new GridListener(RATE, h, V, { win: 0.2, eq: true } as Opts),
  gridboth: (h) => new GridListener(RATE, h, V, { both: true } as Opts),
  gridboth120eq: (h) => new GridListener(RATE, h, V, { both: true, win: 0.12, eq: true } as Opts),
  gridsnr: (h) => new GridListener(RATE, h, V, { win: 0.12, snr: true } as Opts),
  gridsnreq: (h) => new GridListener(RATE, h, V, { win: 0.12, snr: true, eq: true } as Opts),
  grid120eq: (h) => new GridListener(RATE, h, V, { win: 0.12, eq: true } as Opts),
};

function hear(mk: Mk, x: Float32Array): { got: string[]; ms: number; lat: number[] } {
  const got: string[] = [];
  const l = mk((p) => got.push(Buffer.from(p).toString('hex')));
  const t = performance.now();
  for (let i = 0; i < x.length; i += 128) l.push(x.subarray(i, i + 128));
  const lat = (l.reads ?? []).map((r) => (r.readAt - r.at) / RATE);
  return { got, ms: performance.now() - t, lat };
}

const trials = Number(process.argv[2] ?? 6);
const only = process.argv[3];
const which = (process.env.L ?? 'today,grid,grid120').split(',');
const rows: Record<string, unknown>[] = [];
for (const c of CONDS) {
  if (only && !new RegExp(only).test(c.name)) continue;
  const res: Record<string, { ok: number; wrong: number; ms: number; audio: number }> = {};
  for (const w of which) res[w] = { ok: 0, wrong: 0, ms: 0, audio: 0 };
  for (let t = 0; t < trials; t++) {
    seed = 1000 * t + 7;
    const s = make(c.second);
    let x = c.f(s.x);
    if (c.start) x = x.subarray(PRE + BOWL_LEAD + Math.round(c.start * RATE));
    for (const w of which) {
      const r = hear(LISTENERS[w]!, x);
      const want = c.start ? s.pays : s.pays;
      res[w]!.ok += r.got.filter((g) => want.includes(g)).length;
      res[w]!.wrong += r.got.filter((g) => !want.includes(g)).length;
      res[w]!.ms += r.ms;
      res[w]!.audio += x.length / RATE;
    }
  }
  const need = trials * (c.second ? 2 : 1);
  const line = which.map((w) => `${w} ${res[w]!.ok}/${need}${res[w]!.wrong ? ` (${res[w]!.wrong} wrong)` : ''} ${((res[w]!.ms / 1000 / res[w]!.audio) * 100).toFixed(1)}%`).join('  |  ');
  console.log(c.name.padEnd(34), line);
  rows.push({ name: c.name, need, ...Object.fromEntries(which.map((w) => [w, res[w]])) });
}
writeFileSync(`results-${process.env.TAG ?? 'run'}.json`, JSON.stringify(rows, null, 1));
void readFileSync;
