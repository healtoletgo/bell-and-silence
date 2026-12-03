// The bell under a chime: the app's Earth bowl, tuned to D3 (the chimes are pentatonic on D), struck
// once as the phrase opens and left to ring while the chimes carry the data over it.
import { compile, renderAll } from '../engine/index.ts';
import { BUILT_IN } from '../presets.ts';

const D3 = 146.83;
const LEAD_S = 0.1; // where chime() strikes its opening

/** the chime with the bell struck under its opening; `level` is the chimes' level against the bell */
export function withBell(chime: Float32Array, rate: number, level = 0.5): Float32Array<ArrayBuffer> {
  const earth = BUILT_IN.find((p) => p.bell.name === 'Earth') ?? BUILT_IN[0];
  if (!earth) return Float32Array.from(chime);
  const pitch = earth.bell.modes.reduce((lo, m) => Math.min(lo, m.frequencyHz), Infinity);
  const tune = D3 / pitch;
  const bell = {
    ...earth.bell,
    modes: earth.bell.modes.map((m) => ({ ...m, frequencyHz: m.frequencyHz * tune })),
  };
  const [l, r] = renderAll(compile({ ...earth, bell, render: { maxSeconds: 9 } }, rate));
  const lead = Math.round(rate * LEAD_S);
  const out = new Float32Array(Math.max(chime.length, lead + (l?.length ?? 0)));
  let peak = 0;
  for (const x of chime) peak = Math.max(peak, Math.abs(x));
  for (let i = 0; i < chime.length; i++) out[i] = ((chime[i] ?? 0) / peak) * level;
  const mono = Float32Array.from(l ?? [], (x, i) => (x + (r?.[i] ?? x)) / 2);
  let bp = 0;
  for (const x of mono) bp = Math.max(bp, Math.abs(x));
  for (let i = 0; i < mono.length; i++)
    out[lead + i] = (out[lead + i] ?? 0) + ((mono[i] ?? 0) / bp) * (1 - level * 0.6);
  let all = 0;
  for (const x of out) all = Math.max(all, Math.abs(x));
  for (let i = 0; i < out.length; i++) out[i] = ((out[i] ?? 0) / all) * 0.9;
  return out;
}
