// The shoulder's gates: the arm swept through four planes on the drawn skin (with the shoulder's correctives) and the placed bones.
// For each frame: the arm's elevation in the chest's frame, the shoulder blade's upward rotation and the inferior angle's travel,
// the humeral head against the glenoid, how far the girdle's bones come through the skin, and the shoulder's skin (volume, stretch,
// folded triangles, the deltoid's depth over the head). Prints the frames and one line per gate; exits 1 if any gate fails.
// usage: [PAGE=page.html] node girdle.mjs [chrome path]     (headless Chrome, muted; reads explorer.html beside this folder, or PAGE
// under it as audit.mjs does; under 30 s)
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const [chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'] = process.argv.slice(2);
const page = 'file://' + join(dirname(fileURLToPath(import.meta.url)), '..', process.env.PAGE || 'explorer.html');
const t0 = Date.now();
// the correctives' states file (the build's), and the page's POSES table, whose hash the seat's states were harvested under
const HERE = dirname(fileURLToPath(import.meta.url)), STATES = JSON.parse(readFileSync(join(HERE, '..', 'body-build', 'corrective-states.json'), 'utf8'));
const POSES_NOW = createHash('sha256').update(readFileSync(join(HERE, '..', process.env.PAGE || 'explorer.html'), 'utf8').match(/\nconst POSES = \{[\s\S]*?\n\};/)[0]).digest('hex').slice(0, 16);

const EXPR = `(async () => { const STATES = ${JSON.stringify(STATES)};
  for (let i = 0; i < 400 && !(typeof ready !== 'undefined' && ready); i++) await new Promise((r) => setTimeout(r, 50));
  await loadSkeleton(); if (corrDirty) buildCorrectives(); // (the correctives for this body: read from body.bin)
  const S = 'L', up = BI['upperarm01.' + S], sp = BI.spine01, NB_ = BODY.NBODY;
  const apply = () => { fk(); updateDQ(); corrKey = ''; applyCorrectives(); };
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
  const headL = qrot(qconj(WQ[up]), sub(head.c, WP[up])), hj = BONES[up].parent; // the head's centre in the arm's frame, carried by the arm (the bind pose's girdle may have turned)
  const girdleBones = [...scap, ...clav, ...hum.filter((v) => B0[v * 3 + 1] > top - 0.12)]; // the blade, the collarbone and the arm bone's upper part
  const glen = scap.filter((v) => len(sub(at(B0, v), head.c)) < head.r + 0.012);
  const ribs = SKEL.list.filter((b) => b.name.startsWith('rib') && b.side === S).flatMap((b) => { const a = []; for (let v = b.v[0]; v < b.v[0] + b.v[1]; v++) a.push(v); return a; });
  const mx = scap.map((v) => B0[v * 3]).sort((a, b) => a - b), medial = scap.filter((v) => B0[v * 3] <= mx[Math.floor(mx.length * 0.15)]); // the blade's medial border (its innermost 15%)
  const tub = hum.filter((v) => B0[v * 3 + 1] > top - 0.06); // the humerus's head and tubercles
  const inf = scap.reduce((a, v) => (B0[v * 3 + 1] < B0[a * 3 + 1] ? v : a), scap[0]);
  // the shoulder's skin: within 16 cm of the shoulder joint, on its side
  const reg = []; for (let v = 0; v < NB_; v++) if (POS[v * 3] > 0.04 && len(sub(at(POS, v), REST[up])) < 0.16) reg.push(v);
  const inR = new Set(reg), tris = []; for (let t = 0; t < BODY.NBT; t++) { const a = BODY.tri[t * 3], b = BODY.tri[t * 3 + 1], c = BODY.tri[t * 3 + 2]; if (inR.has(a) && inR.has(b) && inR.has(c)) tris.push([a, b, c]); }
  const edges = []; for (const [a, b, c] of tris) edges.push([a, b], [b, c], [c, a]);
  const e0 = edges.map(([a, b]) => len(sub(at(POS, a), at(POS, b))));
  const vol = (X) => { let s = 0; const T = BODY.tri; for (let t = 0; t < BODY.NBT; t++) s += dot(at(X, T[t * 3]), cross(at(X, T[t * 3 + 1]), at(X, T[t * 3 + 2]))); return s / 6; }; // the body's volume (both arms move: half the change is one shoulder's)
  // bones through the skin: the page's own test (skinSide: the skin's winding number about each bone point, and its distance to the skin)
  const sideOf = (X, P, vs) => skinSide(X, Float32Array.from(vs.flatMap((v) => at(P, v))));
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
  // the anatomical rhythm (Inman): glenohumeral elevation is the arm bone's turn in the blade's own frame; the blade's upward rotation
  // is its turn on the chest about the axis square to its own plane (the plane's normal, from the blade's bones, carried by the blade)
  const Pb = bonesNow(), sc0 = scap.reduce((s, v) => add(s, thor(at(Pb, v))), [0, 0, 0]).map((x) => x / scap.length);
  const Cv = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]; for (const v of scap) { const d = sub(thor(at(Pb, v)), sc0); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) Cv[i][j] += d[i] * d[j]; }
  let bn = [0, 0, 1]; { const inv = (M) => { const [a, b, c] = M, d = dot(a, cross(b, c)); return [cross(b, c), cross(c, a), cross(a, b)].map((r) => r.map((x) => x / d)); }, Mi = inv(Cv.map((r, i) => r.map((x, j) => x + (i === j ? 1e-9 : 0)))); // the smallest axis: power steps on the inverse
    for (let k = 0; k < 40; k++) bn = nrm([dot(Mi[0], bn), dot(Mi[1], bn), dot(Mi[2], bn)]); if (bn[2] < 0) bn = mul(bn, -1); }
  const sq0 = qmul(qconj(WQ[sp]), WQ[hj]), armIn = (q) => nrm(qrot(qconj(q), sub(tipOf(up), WP[up]))), gh0 = armIn(WQ[hj]);
  const upRot = () => { const d = qmul(qmul(qconj(WQ[sp]), WQ[hj]), qconj(sq0)); return 2 * Math.atan2(dot([d[0], d[1], d[2]], bn), d[3]) / DEG; };
  const ray = (X, H, dir) => { let best = 1e9; for (const [a, b, c] of tris) { // the first of the shoulder's skin triangles the ray meets (Moller and Trumbore)
    const A = at(X, a), e1 = sub(at(X, b), A), e2 = sub(at(X, c), A), pv = cross(dir, e2), det = dot(e1, pv); if (Math.abs(det) < 1e-12) continue;
    const tv = sub(H, A), u = dot(tv, pv) / det; if (u < 0 || u > 1) continue; const qv = cross(tv, e1), w = dot(dir, qv) / det; if (w < 0 || u + w > 1) continue;
    const t = dot(e2, qv) / det; if (t > 0 && t < best) best = t; } return best; };
  const deltR = ray(X0, worldOf(up, headL), qrot(WQ[up], [1, 0, 0]));
  const rows = [];
  for (const [pl, Es] of sweeps) for (const E of Es) {
    aim(planes[pl](E * DEG)); const P = bonesNow(), { X, N } = skinNow();
    const Ew = Math.acos(clamp(-thor(add(WP[sp], nrm(sub(tipOf(up), WP[up]))))[1] / len(thor(add(WP[sp], nrm(sub(tipOf(up), WP[up]))))), -1, 1)) / DEG;
    const I = thor(at(P, inf)), G = thor(glen.reduce((s, v) => add(s, at(P, v)), [0, 0, 0]).map((x) => x / glen.length)), H = worldOf(up, headL);
    const st = edges.map(([a, b], k) => len(sub(at(X, a), at(X, b))) / e0[k]).sort((a, b) => a - b);
    let flips = 0; for (const [a, b, c] of tris) { const nn = cross(sub(at(X, b), at(X, a)), sub(at(X, c), at(X, a))), avg = add(add(at(N, a), at(N, b)), at(N, c)); if (dot(nn, avg) < 0) flips++; }
    let out = 0; for (const d of sideOf(X, P, girdleBones)) out = Math.max(out, d);
    const md = medial.map((v) => { const p = at(P, v); let b = 1e9; for (const w of ribs) b = Math.min(b, len(sub(p, at(P, w)))); return b; }).sort((a, b) => a - b);
    let tubOut = -1e9; for (const d of sideOf(X, P, tub)) tubOut = Math.max(tubOut, d);
    const ghA = Math.acos(clamp(dot(armIn(WQ[hj]), gh0), -1, 1)) / DEG, stA = upRot();
    // the IK's reach, at a frame the arm's limits allow (the sweeps aim past them: across the chest and at the top), held to those
    // limits as the presets' IK is (the handles' soft limits ease the last of the range, so they stop short of its edge by design)
    const inLim = (() => { const pz = clonePose(pose); return limitJoint(up, false, pz) < 0.5 * DEG && limitJoint(BI['lowerarm01.' + S], false, pz) < 0.5 * DEG; })();
    const want = WP[BI['wrist.' + S]].slice(), q0 = pose.q.map((q) => q.slice()); limbIK('arm.' + S, want, null, false); const reachErr = len(sub(WP[BI['wrist.' + S]], want)); pose.q = q0; fk();
    rows.push({ ghA, stA, inLim, md: +(md[Math.floor(md.length / 2)] * 1000).toFixed(1), tub: +(-tubOut * 1000).toFixed(1), ik: +(reachErr * 1000).toFixed(1), pl, E, Ew: +Ew.toFixed(1), st: +((rot0 - Math.atan2(G[0] - I[0], G[1] - I[1])) / DEG).toFixed(1), infX: +((I[0] - I0[0]) * 1000).toFixed(0), infY: +((I[1] - I0[1]) * 1000).toFixed(0),
      hg: +(len(sub(H, qrot(WQ[sp], G).map((x, i) => x + WP[sp][i]))) * 1000).toFixed(1), out: +(out * 1000).toFixed(1),
      dV: +((vol(X) - V0) / 2 * 1000).toFixed(2), p99: +st[Math.floor(st.length * 0.99)].toFixed(2), flips, delt: +(ray(X, H, qrot(WQ[up], [1, 0, 0])) / deltR).toFixed(2) });
  }
  // the correctives' states (body.bin, solved by the build's port of the rig) against the page's own state function: each stored
  // state's arm direction, set as the arm's turn in its parent, must give the stored S and H
  let stateErr = 0; for (const c of BODY.H.correctives || []) { const u = BI[c.joint], L0 = sub(TAIL[u], REST[u]), sx = c.joint.endsWith('.L') ? 1 : -1;
    const Z = CORR[BODY.H.correctives.indexOf(c)], poses = STATES[c.joint].poses; // (the seat's: its stored poses, the pelvis's and the thigh's turns, at rest otherwise)
    c.points.forEach((p, n) => { const Pz = clonePose(pose); if (poses) { for (let i = 0; i < NB; i++) Pz.q[i] = LN[i]; Pz.q[u] = poses[n].slice(0, 4); Pz.root.q = poses[n].slice(4, 8); if (poses[n].length > 8) Pz.q[BI.spine05] = poses[n].slice(8, 12); /* (a seat state: the hip's, the pelvis's and the lower back's rotations) */ const sv = pose; pose = Pz; fk(); pose = sv; }
      else Pz.q[u] = qfromto(nrm(L0), [p[0] * sx, p[1], p[2]]); const q = correctiveState(Z, Z.side[0], Pz); for (let k = 0; k < p.length; k++) stateErr = Math.max(stateErr, Math.abs(q[k] - p[k])); }); fk(); }
  const tissue = (BODY.H.correctives || []).filter((c) => c.contact).map((c) => c.contact.range[0] - SEAT_TISSUE);
  pose = keep; apply();
  return { tissue, stateErr, nStates: (BODY.H.correctives || []).reduce((a, c) => a + c.points.length, 0), rows, head: { r: +(head.r * 1000).toFixed(1), offPivot: +(len(headL) * 1000).toFixed(1) } };
})()`;

const sleep = (m) => new Promise((r) => setTimeout(r, m));
let port = 0; // a free port (a port another Chrome holds would give that Chrome's page)
for (let i = 0; i < 50 && !port; i++) { const p = 20000 + Math.floor(Math.random() * 9000); try { await fetch(`http://127.0.0.1:${p}/json`); } catch { port = p; } }
const dir = mkdtempSync(join(tmpdir(), 'gird-'));
const ch = spawn(chrome, ['--headless=new', '--mute-audio', `--remote-debugging-port=${port}`, `--user-data-dir=${dir}`, '--allow-file-access-from-files', page + '#handles=0&layers=skin,bones'], { stdio: 'ignore' });
process.on('exit', () => ch.kill('SIGKILL')); // (also when this check fails on the way)
let t;
for (let i = 0; i < 60 && !t; i++) { try { t = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((x) => x.type === 'page' && x.url.startsWith(page)); } catch {} if (!t) await sleep(200); }
const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => ws.addEventListener('open', r));
const res = await new Promise((r) => { ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (d.id === 1) r(d.result); }); ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: EXPR, returnByValue: true, awaitPromise: true } })); });
ws.close(); ch.kill('SIGKILL');
if (!res.result || res.exceptionDetails) { console.log('failed', JSON.stringify(res.exceptionDetails || res).slice(0, 400)); process.exit(2); }
const { rows, head, stateErr, nStates, tissue } = res.result.value;
console.log('plane     target  elev  GH  ST  blade  inf.x  inf.y  head-glen  bone-out  dVol L  stretch99  folds  deltoid  blade-ribs  tubercle  IK');
for (const r of rows) console.log(`${r.pl.padEnd(9)} ${String(r.E).padStart(5)}° ${r.Ew.toFixed(0).padStart(5)}° ${r.ghA.toFixed(0).padStart(3)} ${r.stA.toFixed(0).padStart(3)} ${r.st.toFixed(0).padStart(5)}° ${String(r.infX).padStart(5)} ${String(r.infY).padStart(6)} ${r.hg.toFixed(1).padStart(8)} mm ${r.out.toFixed(1).padStart(6)} mm ${r.dV.toFixed(2).padStart(6)} ${r.p99.toFixed(2).padStart(8)} ${String(r.flips).padStart(6)} ${r.delt.toFixed(2).padStart(7)} ${r.md.toFixed(1).padStart(8)} mm ${r.tub.toFixed(1).padStart(7)} mm ${r.ik.toFixed(1).padStart(5)} mm${r.inLim ? '' : ' (past limits)'}`);
// the gates (see BONES.md, "The shoulder's gates")
const hg = rows.map((r) => r.hg), side = rows.filter((r) => r.pl !== 'across' && r.Ew >= 60);
const ratio = []; for (let k = 1; k < rows.length; k++) { const a = rows[k - 1], b = rows[k]; if (a.pl === b.pl && b.pl !== 'across' && a.Ew >= 60) ratio.push((b.ghA - a.ghA) / Math.max(Math.abs(b.stA - a.stA), 0.1)); }
const top = rows.filter((r) => r.pl === 'side').reduce((a, r) => (r.Ew > a.Ew ? r : a));
const hang = rows.filter((r) => r.E === 0 && r.pl !== 'across');
const gates = [
  ['the seat\'s states harvested under the page\'s POSES now (their stamp)', STATES['upperleg01.L']?.stamp + ' / ' + POSES_NOW, '', STATES['upperleg01.L']?.stamp === POSES_NOW, 'equal'],
  ['the seat\'s contact.range[0] against the page\'s SEAT_TISSUE', tissue.length ? Math.max(...tissue.map(Math.abs)) : 'none', 'm', tissue.length > 0 && tissue.every((x) => Math.abs(x) < 1e-9), '0, and a seat set'],
  [`the correctives' ${nStates} stored states against the page's state function (largest difference)`, stateErr.toExponential(1), '', nStates > 0 && stateErr <= 1e-3, '<= 0.001, and some stored'],
  ['one shoulder centre: humeral head to the rig pivot', head.offPivot, 'mm', head.offPivot <= 5, '<= 5'],
  ['humeral head stays in the glenoid (range over all frames)', Math.max(...hg) - Math.min(...hg), 'mm', Math.max(...hg) - Math.min(...hg) <= 6, '<= 6'],
  ['scapulohumeral rhythm, glenohumeral (arm in the blade) : blade upward rotation (on the chest), each step from the arm at 60° up', `${Math.min(...ratio).toFixed(2)} to ${Math.max(...ratio).toFixed(2)}`, ':1', ratio.every((x) => x >= 1.7 && x <= 2.3), '1.7 to 2.3'],
  ['blade upward rotation at the top of the side sweep', top.st, '°', top.st >= 45, '>= 45'],
  ['inferior angle: out / up at the top of the side sweep', `${top.infX} / ${top.infY}`, 'mm', top.infX >= 70 && top.infY <= 25, 'out >= 70, up <= 25'],
  ['girdle bones through the skin (worst frame)', Math.max(...rows.map((r) => r.out)), 'mm', Math.max(...rows.map((r) => r.out)) <= 1.5, '<= 1.5'],
  ['one shoulder\'s volume change (worst frame)', Math.max(...rows.map((r) => Math.abs(r.dV))), 'L', rows.every((r) => Math.abs(r.dV) <= 0.15), '<= 0.15, about 5% of the arm and shoulder'],
  ['skin stretch, 99th percentile (worst frame)', Math.max(...rows.map((r) => r.p99)), 'x', rows.every((r) => r.p99 <= 1.8), '<= 1.8'],
  ['folded triangles (worst frame)', Math.max(...rows.map((r) => r.flips)), '', rows.every((r) => r.flips === 0), '0'],
  ["blade's medial border off the rib cage (median, worst frames)", `${Math.min(...rows.map((r) => r.md))} to ${Math.max(...rows.map((r) => r.md))}`, 'mm', rows.every((r) => r.md >= 2 && r.md <= 15), '2 to 15'],
  ['greater tubercle under the skin, arm hanging', Math.min(...hang.map((r) => r.tub)), 'mm', hang.every((r) => r.tub >= 8), '>= 8'],
  ["arm IK reaches each frame's wrist, where the arm's limits allow it", `${Math.max(...rows.filter((r) => r.inLim).map((r) => r.ik))} (${rows.filter((r) => r.inLim).length} of ${rows.length} frames)`, 'mm', rows.filter((r) => r.inLim).every((r) => r.ik <= 2), '<= 2'],
  ['deltoid depth over the head, of its depth hanging (worst frame)', Math.min(...rows.map((r) => r.delt)), 'x', rows.every((r) => r.delt >= 0.7), '>= 0.7'],
];
let bad = 0;
for (const [name, v, unit, ok, want] of gates) { bad += !ok; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${typeof v === 'number' ? v.toFixed(1) : v} ${unit} (want ${want})`); }
const s = (Date.now() - t0) / 1000;
console.log(`${bad ? bad + ' gate(s) fail' : 'every gate passes'}; ${s.toFixed(1)} s${s > 30 ? ' (over the 30 s budget)' : ''}`);
process.exit(bad ? 1 : 0);
