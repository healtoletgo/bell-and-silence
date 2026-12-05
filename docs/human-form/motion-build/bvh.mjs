// A recorded move (BVH) as a reference for the audit (--ref): read, its joints placed frame by frame, and retargeted onto this skeleton by
// the page (RETARGET in audit-page.js: each bone turned so it points as the recorded segment does; twist is not carried).
//   node bvh.mjs in.bvh out.json [from=s] [to=s] [fps=30]      (prints the joints it found and the clip's length)
//   node bvh.mjs joints.json out.json                            (joints already placed, as smplx.py writes them)
// Reads CMU-style and SFU-style skeletons (Hips, Spine, Spine1, Neck/Neck1, Head, Left/Right Shoulder, Arm, ForeArm, Hand, UpLeg,
// Leg, Foot, ToeBase). Recorded data is for local measuring only: the output is not to be committed or published.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { open } from './audit.mjs';

/** the hierarchy and the frames: joints [{ name, parent, off, ch: ['Xposition', ...], end: offset of its end site or null }] */
export function parseBVH(text) {
  const tok = text.split(/\s+/).filter(Boolean); let i = 0; const J = [], stack = [];
  for (; tok[i] !== 'MOTION'; i++) {
    const t = tok[i];
    if (t === 'ROOT' || t === 'JOINT') { J.push({ name: tok[++i], parent: stack.length ? stack[stack.length - 1] : -1, off: [0, 0, 0], ch: [], end: null }); }
    else if (t === 'End') { i++; /* Site */ const j = stack[stack.length - 1]; while (tok[i] !== 'OFFSET') i++; J[j].end = [+tok[i + 1], +tok[i + 2], +tok[i + 3]]; i += 3; while (tok[i] !== '}') i++; }
    else if (t === '{') stack.push(J.length - 1);
    else if (t === '}') stack.pop();
    else if (t === 'OFFSET') { J[J.length - 1].off = [+tok[i + 1], +tok[i + 2], +tok[i + 3]]; i += 3; }
    else if (t === 'CHANNELS') { const n = +tok[++i]; J[J.length - 1].ch = tok.slice(i + 1, i + 1 + n); i += n; }
  }
  i++; const nF = +tok[i + 1]; i += 2; const dt = +tok[i + 2]; i += 3;
  const nC = J.reduce((a, j) => a + j.ch.length, 0), F = [];
  for (let f = 0; f < nF; f++) { F.push(tok.slice(i, i + nC).map(Number)); i += nC; }
  return { J, F, dt };
}
const qmul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const qrot = (q, v) => { const p = qmul(qmul(q, [v[0], v[1], v[2], 0]), [-q[0], -q[1], -q[2], q[3]]); return [p[0], p[1], p[2]]; };
const qax = (ax, deg) => { const h = (deg * Math.PI) / 360, s = Math.sin(h); return [ax === 'X' ? s : 0, ax === 'Y' ? s : 0, ax === 'Z' ? s : 0, Math.cos(h)]; };
/** every joint's world place (and each end site's, as name + '_end') in one frame */
export function placeFrame(B, row) {
  const P = {}, W = []; let c = 0;
  for (let j = 0; j < B.J.length; j++) {
    const J = B.J[j]; let pos = J.off.slice(), q = [0, 0, 0, 1];
    for (const ch of J.ch) { const v = row[c++]; if (ch.endsWith('position')) pos['XYZ'.indexOf(ch[0])] += v - (J.parent < 0 ? J.off['XYZ'.indexOf(ch[0])] : 0); else q = qmul(q, qax(ch[0], v)); }
    if (J.parent < 0) { W[j] = { p: pos, q }; }
    else { const P0 = W[J.parent], p = qrot(P0.q, J.off); W[j] = { p: [P0.p[0] + p[0], P0.p[1] + p[1], P0.p[2] + p[2]], q: qmul(P0.q, q) }; }
    P[J.name] = W[j].p;
    if (J.end) { const e = qrot(W[j].q, J.end); P[J.name + '_end'] = [W[j].p[0] + e[0], W[j].p[1] + e[1], W[j].p[2] + e[2]]; }
  }
  return P;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [inp, out, ...kv] = process.argv.slice(2), opt = Object.fromEntries(kv.map((s) => s.split('=')).map(([k, v]) => [k, +v]));
  if (inp.endsWith('.json')) { // joints already placed (smplx.py): { fps, frames: [{ joint: [x, y, z] }] }
    const R = JSON.parse(readFileSync(inp, 'utf8')), T = await open(1);
    try { const ref = await T.tabs[0].ev(`RETARGET(${JSON.stringify(R)})`); writeFileSync(out, JSON.stringify(ref)); console.log(`${R.frames.length} frames at ${R.fps} fps -> ${out} (scale ${ref.scale.toFixed(3)})`); } finally { T.close(); }
    process.exit(0); }
  const B = parseBVH(readFileSync(inp, 'utf8')), fps = opt.fps || 30, step = Math.max(1, Math.round(1 / (fps * B.dt))), f0 = Math.round((opt.from || 0) / B.dt), f1 = Math.min(B.F.length - 1, opt.to != null ? Math.round(opt.to / B.dt) : B.F.length - 1);
  const frames = []; for (let f = f0; f <= f1; f += step) frames.push(placeFrame(B, B.F[f]));
  const T = await open(1), t = T.tabs[0];
  try {
    const ref = await t.ev(`RETARGET(${JSON.stringify({ fps: 1 / (step * B.dt), frames })})`);
    writeFileSync(out, JSON.stringify(ref));
    console.log(`${inp.split('/').pop()}: ${B.J.length} joints, ${(B.F.length * B.dt).toFixed(1)} s; ${frames.length} frames from ${(f0 * B.dt).toFixed(1)} to ${(f1 * B.dt).toFixed(1)} s at ${ref.fps.toFixed(1)} fps -> ${out} (scale ${ref.scale.toFixed(4)} m a unit)`);
  } finally { T.close(); }
}
