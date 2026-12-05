// Clearance of the head's bones under the skin, as the page builds them: every face slider at both ends, every face, Head depth,
// and the sex and age ends. For each point of a bone that follows the head, the nearest outer skin point of the head and its normal
// give a signed distance (+ outside the skin); a case fails if any point is more than 1.5 mm outside (the fit's own margin).
// usage: node clearance.mjs [chrome path]     (headless Chrome; reads explorer.html beside this folder)
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const [chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'] = process.argv.slice(2);
const page = 'file://' + join(dirname(fileURLToPath(import.meta.url)), '..', 'explorer.html');
const LIMIT = 1.5; // mm
const EXPR = `(async () => {
  for (let i = 0; i < 400 && !(ready && SKEL.state === 'ready'); i++) await new Promise((r) => setTimeout(r, 50));
  const B = BODY, sk = [];
  // the head's outer skin: a point whose outward normal ray leaves the head without crossing it again (not the inside of the mouth,
  // the nose or the eyelids); found once, on the default face
  const T = B.tri, tri = [];
  const all = []; // with the eyes and teeth too, which close the skin's openings
  for (let t = 0; t < T.length; t += 3) if (POS[T[t] * 3 + 1] > 1.3) { all.push(T[t], T[t + 1], T[t + 2]); if (T[t] < B.NBODY && T[t + 1] < B.NBODY && T[t + 2] < B.NBODY) tri.push(T[t], T[t + 1], T[t + 2]); }
  const hits = (o, d, self, tri) => { for (let t = 0; t < tri.length; t += 3) { const a = tri[t], b = tri[t + 1], c = tri[t + 2]; if (a === self || b === self || c === self) continue;
      const A = [POS[a * 3], POS[a * 3 + 1], POS[a * 3 + 2]], e1 = [POS[b * 3] - A[0], POS[b * 3 + 1] - A[1], POS[b * 3 + 2] - A[2]], e2 = [POS[c * 3] - A[0], POS[c * 3 + 1] - A[1], POS[c * 3 + 2] - A[2]];
      const p = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]], det = e1[0] * p[0] + e1[1] * p[1] + e1[2] * p[2]; if (Math.abs(det) < 1e-12) continue;
      const s = [o[0] - A[0], o[1] - A[1], o[2] - A[2]], u = (s[0] * p[0] + s[1] * p[1] + s[2] * p[2]) / det; if (u < 0 || u > 1) continue;
      const q = [s[1] * e1[2] - s[2] * e1[1], s[2] * e1[0] - s[0] * e1[2], s[0] * e1[1] - s[1] * e1[0]], w = (d[0] * q[0] + d[1] * q[1] + d[2] * q[2]) / det; if (w < 0 || u + w > 1) continue;
      if ((e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) / det > 1e-4) return true; } return false; };
  for (let v = 0; v < B.NBODY; v++) if (POS[v * 3 + 1] > 1.36) { const n = [NRM[v * 3], NRM[v * 3 + 1], NRM[v * 3 + 2]]; if (!hits([POS[v * 3] + n[0] * 1e-4, POS[v * 3 + 1] + n[1] * 1e-4, POS[v * 3 + 2] + n[2] * 1e-4], n, v, tri)) sk.push(v); }
  const meas = () => {
    SKEL.ver = -1; skelPlace(); const P = SKEL.pos; let w = 0, wi = -1, wb = '', n = 0;
    for (const b of SKEL.list) for (let v = b.v[0]; v < b.v[0] + b.v[1]; v++) { if (!SKEL.fol[v]) continue;
      const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2]; let bd = 1e9, bs = 0;
      for (const s of sk) { const dx = x - POS[s * 3], dy = y - POS[s * 3 + 1], dz = z - POS[s * 3 + 2], d = dx * dx + dy * dy + dz * dz; if (d < bd) { bd = d; bs = s; } }
      const sd = (x - POS[bs * 3]) * NRM[bs * 3] + (y - POS[bs * 3 + 1]) * NRM[bs * 3 + 1] + (z - POS[bs * 3 + 2]) * NRM[bs * 3 + 2];
      if (sd <= 0.0015 && sd <= w) continue;
      // past the skin by the nearest point's normal: out only if a ray that way leaves the head (not where an eye or the mouth's
      // opening lies between the bone and the nearest skin)
      if (hits([x, y, z], [NRM[bs * 3], NRM[bs * 3 + 1], NRM[bs * 3 + 2]], -1, all)) continue;
      if (sd > 0.0015) n++; if (sd > w) { w = sd; wi = v; wb = b.id; } }
    return [+(w * 1000).toFixed(2), [wb + " at " + [...P.slice(wi * 3, wi * 3 + 3)].map((x) => x.toFixed(3)), n]]; };
  const def = {}; for (const p of PARAMS) def[p.k] = state.body[p.k];
  const cases = [['default', {}]];
  for (const p of PARAMS) if (p.face || p.k === 'headdepth') for (const x of [p.min, p.max]) cases.push([p.k + '=' + x, { [p.k]: x }]);
  for (const k of ['sex', 'age']) { const p = PARAMS.find((q) => q.k === k); for (const x of [p.min, p.max]) cases.push([k + '=' + x, { [k]: x }]); }
  const out = {};
  for (const f of Object.keys(FACES)) for (const [n, o] of f === '1' || f === '6' ? cases : [['', {}]]) {
    for (const k in def) state.body[k] = def[k]; Object.assign(state.body, o);
    state.face = f; faceAmt = hasFace(f) ? 1 : 0; if (hasFace(f)) faceBlend = FACES[f].w.slice(); applyMorph();
    out['face=' + f + (n ? '&' + n : '')] = meas();
  }
  return out;
})()`;
const sleep = (m) => new Promise((r) => setTimeout(r, m));
let port = 0; // a free port (a port another Chrome holds would give that Chrome's page)
for (let i = 0; i < 50 && !port; i++) { const p = 20000 + Math.floor(Math.random() * 9000); try { await fetch(`http://127.0.0.1:${p}/json`); } catch { port = p; } }
const dir = mkdtempSync(join(tmpdir(), 'clr-'));
const ch = spawn(chrome, ['--headless=new', '--mute-audio', `--remote-debugging-port=${port}`, `--user-data-dir=${dir}`, '--allow-file-access-from-files', page + '#handles=0&layers=skin,bones'], { stdio: 'ignore' });
let t;
for (let i = 0; i < 60 && !t; i++) { try { t = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((x) => x.type === 'page' && x.url.includes('explorer')); } catch {} if (!t) await sleep(200); }
await sleep(1500);
const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => ws.addEventListener('open', r));
const res = await new Promise((r) => { ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (d.id === 1) r(d.result); }); ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: EXPR, returnByValue: true, awaitPromise: true } })); });
ws.close(); ch.kill('SIGKILL');
if (!res.result || res.exceptionDetails) { console.log('failed', JSON.stringify(res.exceptionDetails || res).slice(0, 400)); process.exit(2); }
let bad = 0;
for (const [n, [mm, [bone, cnt]]] of Object.entries(res.result.value)) { const over = mm > LIMIT; bad += over; console.log(`${over ? 'OVER' : 'ok  '} ${mm.toFixed(2)} mm  ${n}  (worst: ${bone}; ${cnt} points more than ${LIMIT} mm out)`); }
console.log(bad ? `${bad} case(s) with a bone more than ${LIMIT} mm outside the skin` : `no bone more than ${LIMIT} mm outside the skin in any case`);
process.exit(bad ? 1 : 0);
