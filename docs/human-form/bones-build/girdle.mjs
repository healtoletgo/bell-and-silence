// The shoulder's gates: the arm swept through four planes on the drawn skin (with the shoulder's correctives) and the placed bones.
// For each frame: the arm's elevation in the chest's frame, the shoulder blade's upward rotation and the inferior angle's travel,
// the humeral head against the glenoid, how far the girdle's bones come through the skin, and the shoulder's skin (volume, stretch,
// folded triangles, the deltoid's depth over the head). Prints the frames and one line per gate; exits 1 if any gate fails.
// usage: node girdle.mjs [chrome path]     (headless Chrome, muted; reads explorer.html beside this folder; under 30 s)
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const [chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'] = process.argv.slice(2);
const page = 'file://' + join(dirname(fileURLToPath(import.meta.url)), '..', 'explorer.html');
const t0 = Date.now();

const EXPR = `(async () => {
  for (let i = 0; i < 400 && !(typeof ready !== 'undefined' && ready); i++) await new Promise((r) => setTimeout(r, 50));
  await loadSkeleton(); if (shcDirty) buildShoulderCorr();
  const S = 'L', up = BI['upperarm01.' + S], sp = BI.spine01, NB_ = BODY.NBODY;
  const apply = () => { fk(); updateDQ(); shcW = ''; shoulderApply(); };
  const bonesNow = () => { const P = new Float32Array(SKEL.NV * 3); for (let v = 0; v < SKEL.NV; v++) { const j = SKEL.joint[v], w = worldOf(j, sub([SKEL.pos[v * 3], SKEL.pos[v * 3 + 1], SKEL.pos[v * 3 + 2]], REST[j])); P.set(w, v * 3); } return P; };
  const skinNow = () => { const X = new Float32Array(NB_ * 3), N = new Float32Array(NB_ * 3), n = [0, 0, 0]; for (let v = 0; v < NB_; v++) { skinVert(v, X, v * 3, n, POSC || POS, NRMC || NRM); N.set(n, v * 3); } return { X, N }; };
  const ids = (id) => { const b = SKEL.list[SKEL.I[id]], a = []; for (let v = b.v[0]; v < b.v[0] + b.v[1]; v++) a.push(v); return a; };
  const at = (P, v) => [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]];
  const sphere = (pts) => { const A = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], Bv = [0, 0, 0, 0];
    for (const p of pts) { const r = [2 * p[0], 2 * p[1], 2 * p[2], 1], y = dot(p, p); for (let i = 0; i < 4; i++) { Bv[i] += r[i] * y; for (let j = 0; j < 4; j++) A[i][j] += r[i] * r[j]; } }
    for (let i = 0; i < 4; i++) { let m = i; for (let k = i + 1; k < 4; k++) if (Math.abs(A[k][i]) > Math.abs(A[m][i])) m = k; [A[i], A[m]] = [A[m], A[i]]; [Bv[i], Bv[m]] = [Bv[m], Bv[i]]; for (let k = i + 1; k < 4; k++) { const f = A[k][i] / A[i][i]; for (let j = i; j < 4; j++) A[k][j] -= f * A[i][j]; Bv[k] -= f * Bv[i]; } }
    const x = [0, 0, 0, 0]; for (let i = 3; i >= 0; i--) { let s = Bv[i]; for (let j = i + 1; j < 4; j++) s -= A[i][j] * x[j]; x[i] = s / A[i][i]; }
    return { c: [x[0], x[1], x[2]], r: Math.sqrt(x[3] + x[0] * x[0] + x[1] * x[1] + x[2] * x[2]) }; };

  // landmarks, in the bind pose
  const keep = pose; pose = restPose(); apply();
  const B0 = bonesNow(), hum = ids('humerus.' + S), scap = ids('scapula.' + S), clav = ids('clavicle.' + S);
  const top = Math.max(...hum.map((v) => B0[v * 3 + 1]));
  const head = sphere(hum.map((v) => at(B0, v)).filter((p) => p[1] > top - 0.035 && p[0] < REST[up][0] + 0.02));
  const headL = sub(head.c, REST[up]), hj = BONES[up].parent; // the head's centre, carried by the arm
  const girdleBones = [...scap, ...clav, ...hum.filter((v) => B0[v * 3 + 1] > top - 0.12)]; // the blade, the collarbone and the arm bone's upper part
  const glen = scap.filter((v) => len(sub(at(B0, v), head.c)) < head.r + 0.012);
  const inf = scap.reduce((a, v) => (B0[v * 3 + 1] < B0[a * 3 + 1] ? v : a), scap[0]);
  // the shoulder's skin: within 16 cm of the shoulder joint, on its side
  const reg = []; for (let v = 0; v < NB_; v++) if (POS[v * 3] > 0.04 && len(sub(at(POS, v), REST[up])) < 0.16) reg.push(v);
  const inR = new Set(reg), tris = []; for (let t = 0; t < BODY.NBT; t++) { const a = BODY.tri[t * 3], b = BODY.tri[t * 3 + 1], c = BODY.tri[t * 3 + 2]; if (inR.has(a) && inR.has(b) && inR.has(c)) tris.push([a, b, c]); }
  const edges = []; for (const [a, b, c] of tris) edges.push([a, b], [b, c], [c, a]);
  const e0 = edges.map(([a, b]) => len(sub(at(POS, a), at(POS, b))));
  const vol = (X) => { let s = 0; const T = BODY.tri; for (let t = 0; t < BODY.NBT; t++) s += dot(at(X, T[t * 3]), cross(at(X, T[t * 3 + 1]), at(X, T[t * 3 + 2]))); return s / 6; }; // the body's volume (both arms move: half the change is one shoulder's)
  // the outer skin near the girdle, for bones through it (nearest skin point and its normal)
  const wide = []; for (let v = 0; v < NB_; v++) if (len(sub(at(POS, v), REST[up])) < 0.3) wide.push(v);
  const near = (X, N, p) => { let bd = 1e9, bv = -1; for (const v of wide) { const d = (X[v * 3] - p[0]) ** 2 + (X[v * 3 + 1] - p[1]) ** 2 + (X[v * 3 + 2] - p[2]) ** 2; if (d < bd) { bd = d; bv = v; } } return dot(sub(p, at(X, bv)), at(N, bv)); };
  const thor = (p) => qrot(qconj(WQ[sp]), sub(p, WP[sp]));
  // aim the arm (both, mirrored) at a direction in the chest's frame, through whatever the girdle does: a few fixed-point steps
  const aim = (D) => { for (const s of ['L', 'R']) { const u = BI['upperarm01.' + s]; pose.q[u] = LN[u]; }
    for (let it = 0; it < 6; it++) { fk(); for (const s of ['L', 'R']) { const u = BI['upperarm01.' + s], sx = s === 'L' ? 1 : -1, Dw = qrot(WQ[sp], [D[0] * sx, D[1], D[2]]);
      const cur = nrm(sub(tipOf(u), WP[u])), par = WQ[BONES[u].parent]; pose.q[u] = qnorm(qmul(qmul(qconj(par), qmul(qfromto(cur, nrm(Dw)), par)), pose.q[u])); } }
    apply(); };
  const planes = { side: (e) => [Math.sin(e), -Math.cos(e), 0], forward: (e) => [0, -Math.cos(e), Math.sin(e)], scaption: (e) => [Math.sin(e) * 0.5, -Math.cos(e), Math.sin(e) * 0.866],
    across: (e) => { const h = e; return [-Math.sin(h), 0, Math.cos(h)]; } };
  const sweeps = [['side', [0, 30, 60, 90, 120, 150, 170]], ['forward', [0, 60, 120, 170]], ['scaption', [0, 90, 170]], ['across', [0, 20, 40, 60]]];
  pose = buildPose('standing').pose; for (const s of ['L', 'R']) for (const b of ['upperarm01', 'lowerarm01', 'lowerarm02', 'wrist']) pose.q[BI[b + '.' + s]] = LN[BI[b + '.' + s]];
  aim([0, -1, 0]); const X0 = skinNow().X, V0 = vol(X0);
  const I0 = thor(at(bonesNow(), inf)), G0 = (() => { const P = bonesNow(); return thor(glen.reduce((s, v) => add(s, at(P, v)), [0, 0, 0]).map((x) => x / glen.length)); })();
  const rot0 = Math.atan2(G0[0] - I0[0], G0[1] - I0[1]);
  const ray = (X, H, dir) => { let best = 1e9; for (const v of reg) { const d = sub(at(X, v), H), t = dot(d, dir); if (t > 0 && len(sub(d, mul(dir, t))) < 0.008 && t < best) best = t; } return best; };
  const deltR = ray(X0, worldOf(up, headL), qrot(WQ[up], [1, 0, 0]));
  const rows = [];
  for (const [pl, Es] of sweeps) for (const E of Es) {
    aim(planes[pl](E * DEG)); const P = bonesNow(), { X, N } = skinNow();
    const Ew = Math.acos(clamp(-thor(add(WP[sp], nrm(sub(tipOf(up), WP[up]))))[1] / len(thor(add(WP[sp], nrm(sub(tipOf(up), WP[up]))))), -1, 1)) / DEG;
    const I = thor(at(P, inf)), G = thor(glen.reduce((s, v) => add(s, at(P, v)), [0, 0, 0]).map((x) => x / glen.length)), H = worldOf(up, headL);
    const st = edges.map(([a, b], k) => len(sub(at(X, a), at(X, b))) / e0[k]).sort((a, b) => a - b);
    let flips = 0; for (const [a, b, c] of tris) { const nn = cross(sub(at(X, b), at(X, a)), sub(at(X, c), at(X, a))), avg = add(add(at(N, a), at(N, b)), at(N, c)); if (dot(nn, avg) < 0) flips++; }
    let out = 0; for (const v of girdleBones) out = Math.max(out, near(X, N, at(P, v)));
    rows.push({ pl, E, Ew: +Ew.toFixed(1), st: +((rot0 - Math.atan2(G[0] - I[0], G[1] - I[1])) / DEG).toFixed(1), infX: +((I[0] - I0[0]) * 1000).toFixed(0), infY: +((I[1] - I0[1]) * 1000).toFixed(0),
      hg: +(len(sub(H, qrot(WQ[sp], G).map((x, i) => x + WP[sp][i]))) * 1000).toFixed(1), out: +(out * 1000).toFixed(1),
      dV: +((vol(X) - V0) / 2 * 1000).toFixed(2), p99: +st[Math.floor(st.length * 0.99)].toFixed(2), flips, delt: +(ray(X, H, qrot(WQ[up], [1, 0, 0])) / deltR).toFixed(2) });
  }
  pose = keep; apply();
  return { rows, head: { r: +(head.r * 1000).toFixed(1), offPivot: +(len(headL) * 1000).toFixed(1) } };
})()`;

const sleep = (m) => new Promise((r) => setTimeout(r, m));
const port = 9600 + Math.floor(Math.random() * 300), dir = mkdtempSync(join(tmpdir(), 'gird-'));
const ch = spawn(chrome, ['--headless=new', '--mute-audio', `--remote-debugging-port=${port}`, `--user-data-dir=${dir}`, '--allow-file-access-from-files', page + '#handles=0&layers=skin,bones'], { stdio: 'ignore' });
let t;
for (let i = 0; i < 60 && !t; i++) { try { t = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((x) => x.type === 'page' && x.url.includes('explorer')); } catch {} if (!t) await sleep(200); }
const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => ws.addEventListener('open', r));
const res = await new Promise((r) => { ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (d.id === 1) r(d.result); }); ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: EXPR, returnByValue: true, awaitPromise: true } })); });
ws.close(); ch.kill();
if (!res.result || res.exceptionDetails) { console.log('failed', JSON.stringify(res.exceptionDetails || res).slice(0, 400)); process.exit(2); }
const { rows, head } = res.result.value;
console.log('plane     target  elev  blade  inf.x  inf.y  head-glen  bone-out  dVol L  stretch99  folds  deltoid');
for (const r of rows) console.log(`${r.pl.padEnd(9)} ${String(r.E).padStart(5)}° ${r.Ew.toFixed(0).padStart(5)}° ${r.st.toFixed(0).padStart(5)}° ${String(r.infX).padStart(5)} ${String(r.infY).padStart(6)} ${r.hg.toFixed(1).padStart(8)} mm ${r.out.toFixed(1).padStart(6)} mm ${r.dV.toFixed(2).padStart(6)} ${r.p99.toFixed(2).padStart(8)} ${String(r.flips).padStart(6)} ${r.delt.toFixed(2).padStart(7)}`);
// the gates (see BONES.md, "The shoulder's gates")
const hg = rows.map((r) => r.hg), side = rows.filter((r) => r.pl !== 'across' && r.Ew >= 60);
const ratio = side.map((r) => (r.Ew - r.st) / Math.max(r.st, 0.1)), top = rows.filter((r) => r.pl === 'side').reduce((a, r) => (r.Ew > a.Ew ? r : a));
const gates = [
  ['one shoulder centre: humeral head to the rig pivot', head.offPivot, 'mm', head.offPivot <= 5, '<= 5'],
  ['humeral head stays in the glenoid (range over all frames)', Math.max(...hg) - Math.min(...hg), 'mm', Math.max(...hg) - Math.min(...hg) <= 6, '<= 6'],
  ['scapulohumeral rhythm, glenohumeral : blade, arm 60° and up', Math.max(...ratio), ':1 worst', ratio.every((x) => x >= 1.7 && x <= 2.3), '1.7 to 2.3'],
  ['blade upward rotation at the top of the side sweep', top.st, '°', top.st >= 45, '>= 45'],
  ['inferior angle: out / up at the top of the side sweep', `${top.infX} / ${top.infY}`, 'mm', top.infX >= 70 && top.infY <= 25, 'out >= 70, up <= 25'],
  ['girdle bones through the skin (worst frame)', Math.max(...rows.map((r) => r.out)), 'mm', Math.max(...rows.map((r) => r.out)) <= 1.5, '<= 1.5'],
  ['one shoulder\'s volume change (worst frame)', Math.max(...rows.map((r) => Math.abs(r.dV))), 'L', rows.every((r) => Math.abs(r.dV) <= 0.15), '<= 0.15, about 5% of the arm and shoulder'],
  ['skin stretch, 99th percentile (worst frame)', Math.max(...rows.map((r) => r.p99)), 'x', rows.every((r) => r.p99 <= 1.8), '<= 1.8'],
  ['folded triangles (worst frame)', Math.max(...rows.map((r) => r.flips)), '', rows.every((r) => r.flips === 0), '0'],
  ['deltoid depth over the head, of its depth hanging (worst frame)', Math.min(...rows.map((r) => r.delt)), 'x', rows.every((r) => r.delt >= 0.7), '>= 0.7'],
];
let bad = 0;
for (const [name, v, unit, ok, want] of gates) { bad += !ok; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${typeof v === 'number' ? v.toFixed(1) : v} ${unit} (want ${want})`); }
const s = (Date.now() - t0) / 1000;
console.log(`${bad ? bad + ' gate(s) fail' : 'every gate passes'}; ${s.toFixed(1)} s${s > 30 ? ' (over the 30 s budget)' : ''}`);
process.exit(bad ? 1 : 0);
