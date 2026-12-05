// Mirror symmetry of the body, as the page builds it: every face slider at both ends, every face, Head depth, the sex and age
// ends, and the posed skin. Each vertex is compared with its mirror (body.bin's own pair tables); exits 1 if any case is more
// than 0.5 mm from symmetric. usage: node symmetry.mjs [chrome path]     (headless Chrome; reads explorer.html beside this folder)
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const [chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'] = process.argv.slice(2);
const page = 'file://' + join(dirname(fileURLToPath(import.meta.url)), '..', 'explorer.html');
const LIMIT = 0.5; // mm
const EXPR = `(async () => {
  for (let i = 0; i < 200 && !ready; i++) await new Promise((r) => setTimeout(r, 50));
  const B = BODY, pairs = [];
  for (let r = 0; r < B.face_v.length; r++) { const v = B.face_v[r], m = B.face_v[B.face_mirror[r]]; if (v < B.NBODY && v !== m) pairs.push([v, m]); }
  for (let v = 0; v < B.NBODY; v++) if (B.mirror[v] !== v) pairs.push([v, B.mirror[v]]);
  const meas = (Q) => { let w = 0, wi = 0; for (const [v, m] of pairs) { const d = Math.hypot(Q[v * 3] + Q[m * 3], Q[v * 3 + 1] - Q[m * 3 + 1], Q[v * 3 + 2] - Q[m * 3 + 2]); if (d > w) { w = d; wi = v; } }
    return [+(w * 1000).toFixed(3), [...Q.slice(wi * 3, wi * 3 + 3)].map((x) => +x.toFixed(3))]; };
  const def = {}; for (const p of PARAMS) def[p.k] = state.body[p.k];
  const cases = [['default', {}]];
  for (const p of PARAMS) if (p.face || p.k === 'headdepth') for (const x of [p.min, p.max]) cases.push([p.k + '=' + x, { [p.k]: x }]);
  for (const k of ['sex', 'age']) { const p = PARAMS.find((q) => q.k === k); for (const x of [p.min, p.max]) cases.push([k + '=' + x, { [k]: x }]); }
  const out = {};
  for (const f of Object.keys(FACES)) for (const [n, o] of f === '1' ? cases : [['', {}]]) {
    for (const k in def) state.body[k] = def[k]; Object.assign(state.body, o);
    state.face = f; faceAmt = hasFace(f) ? 1 : 0; if (hasFace(f)) faceBlend = FACES[f].w.slice(); applyMorph();
    out['face=' + f + (n ? '&' + n : '')] = meas(POS);
  }
  for (const k in def) state.body[k] = def[k]; state.face = '1'; faceAmt = 1; faceBlend = FACES['1'].w.slice(); applyMorph();
  pose = restPose(); fk(); updateDQ(); out['posed skin, rest pose'] = meas(skinAll());
  return out;
})()`;
const sleep = (m) => new Promise((r) => setTimeout(r, m));
let port = 0; // a free port (a port another Chrome holds would give that Chrome's page)
for (let i = 0; i < 50 && !port; i++) { const p = 20000 + Math.floor(Math.random() * 9000); try { await fetch(`http://127.0.0.1:${p}/json`); } catch { port = p; } }
const dir = mkdtempSync(join(tmpdir(), 'sym-'));
const ch = spawn(chrome, ['--headless=new', '--mute-audio', `--remote-debugging-port=${port}`, `--user-data-dir=${dir}`, '--allow-file-access-from-files', page + '#handles=0'], { stdio: 'ignore' });
let t;
for (let i = 0; i < 60 && !t; i++) { try { t = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((x) => x.type === 'page' && x.url.includes('explorer')); } catch {} if (!t) await sleep(200); }
await sleep(1500);
const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => ws.addEventListener('open', r));
const res = await new Promise((r) => { ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (d.id === 1) r(d.result); }); ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: EXPR, returnByValue: true, awaitPromise: true } })); });
ws.close(); ch.kill('SIGKILL');
if (!res.result || res.exceptionDetails) { console.log('failed', JSON.stringify(res.exceptionDetails || res).slice(0, 400)); process.exit(2); }
let bad = 0;
for (const [n, [mm, at]] of Object.entries(res.result.value)) { const over = mm > LIMIT; bad += over; console.log(`${over ? 'OVER' : 'ok  '} ${mm.toFixed(3)} mm  ${n}${over ? '  at ' + at.join(', ') : ''}`); }
console.log(bad ? `${bad} case(s) over ${LIMIT} mm from mirror-symmetric` : `every case within ${LIMIT} mm of mirror-symmetric`);
process.exit(bad ? 1 : 0);
