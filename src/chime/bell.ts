// The bell under a chime: one of the app's bowls, tuned within the chimes' scale (pentatonic on D), struck
// once as the phrase opens and left to ring while the chimes carry the data over it.
import { compile, renderAll } from '../engine/index.ts';
import { BUILT_IN } from '../presets.ts';

const LEAD_S = 0.1; // where chime() strikes its opening
/** seconds after the bowl's strike that the chimes' opening comes */
const ENTER_S = 0.8;
/** the bowl (the app's medium one, which a phone's small speaker carries), and the note it is tuned to */
export const BELL = { name: 'Presence', note: 263 }; // near its own 250 Hz, where its overtones fall between the chimes' notes

/** the chime with the bell struck under its opening; `level` is the chimes' peak against the bell's */
export function withBell(
  chime: Float32Array,
  rate: number,
  level = 0.12,
  name = BELL.name,
  note = BELL.note,
): Float32Array<ArrayBuffer> {
  const bowl = BUILT_IN.find((p) => p.bell.name === name) ?? BUILT_IN[0];
  if (!bowl) return Float32Array.from(chime);
  const pitch = bowl.bell.modes.reduce((lo, m) => Math.min(lo, m.frequencyHz), Infinity);
  const tune = note / pitch;
  const bell = {
    ...bowl.bell,
    modes: bowl.bell.modes.map((m) => ({ ...m, frequencyHz: m.frequencyHz * tune })),
  };
  const [l, r] = renderAll(compile({ ...bowl, bell, render: { maxSeconds: 9 } }, rate));
  // the bowl first; the chimes enter once it rings steadily, so its strike is not heard as theirs
  const lead = Math.round(rate * LEAD_S);
  const enter = Math.round(rate * (ENTER_S - LEAD_S));
  const out = new Float32Array(Math.max(enter + chime.length, lead + (l?.length ?? 0)));
  let peak = 0;
  for (const x of chime) peak = Math.max(peak, Math.abs(x));
  for (let i = 0; i < chime.length; i++) out[enter + i] = ((chime[i] ?? 0) / peak) * level;
  const mono = Float32Array.from(l ?? [], (x, i) => (x + (r?.[i] ?? x)) / 2);
  let bp = 0;
  for (const x of mono) bp = Math.max(bp, Math.abs(x));
  for (let i = 0; i < mono.length; i++) out[lead + i] = (out[lead + i] ?? 0) + (mono[i] ?? 0) / bp;
  let all = 0;
  for (const x of out) all = Math.max(all, Math.abs(x));
  for (let i = 0; i < out.length; i++) out[i] = ((out[i] ?? 0) / all) * 0.9;
  return out;
}
