// The motion audit, run inside explorer.html (evaluated by audit.mjs). The page's own frame loop is stopped and its clock is replaced,
// so each route is stepped at a fixed 60 frames a second, exactly as the page steps it, and measured frame by frame.
// AUDIT(jobs) -> one row per job. A job: { kind: 'route', from, to, flex } or { kind: 'flex', pose, from, to } (a change of
// flexibility while holding a pose). Units: degrees, seconds, millimetres.
(() => {
  const DT = 1000 / 60;
  let fake = 0;
  performance.now = () => fake; // the page's clock is this one
  raf = 1; // the page never schedules its own frame (wake() sees one pending)
  const TRACK = ['root', 'spine05', 'spine04', 'spine03', 'spine02', 'spine01', 'neck01', 'neck02', 'neck03', 'head'];
  for (const S of ['L', 'R']) TRACK.push('clavicle.' + S, 'upperarm01.' + S, 'lowerarm01.' + S, 'lowerarm02.' + S, 'wrist.' + S, 'upperleg01.' + S, 'lowerleg01.' + S, 'foot.' + S);
  const TI = TRACK.map((n) => BI[n]).filter((i) => i != null);
  // segment masses (fractions of the body, after Dempster via Winter), each at its segment's middle
  const MASS = () => {
    const W = (n) => WP[BI[n]], m = (a, b) => lerp3(W(a), W(b), 0.5), out = [];
    out.push([0.142, m('root', 'spine05')], [0.139, m('spine04', 'spine03')], [0.216, m('spine02', 'spine01')], [0.081, headCenter()]);
    for (const S of ['L', 'R']) {
      out.push([0.028, m('upperarm01.' + S, 'lowerarm01.' + S)], [0.016, m('lowerarm01.' + S, 'wrist.' + S)], [0.006, W('finger3-1.' + S)]);
      out.push([0.1, m('upperleg01.' + S, 'lowerleg01.' + S)], [0.0465, m('lowerleg01.' + S, 'foot.' + S)], [0.0145, m('foot.' + S, 'toe3-1.' + S)]);
    }
    return out;
  };
  const com = () => { let s = 0, p = [0, 0, 0]; for (const [w, q] of MASS()) { s += w; p = add(p, mul(q, w)); } return mul(p, 1 / s); };
  // the skin that touches the floor (the floor rule's sample, within 2 cm), and the lowest skin
  const TMP = [0, 0, 0];
  const contacts = () => { const F = floorSample(); updateDQ(); const pts = []; let low = 1e9;
    for (let i = 0; i < F.v.length; i++) { let y = 1e9; for (let k = 0; k < 4; k++) { const b = F.bb[i * 4 + k]; if (b >= 0) y = Math.min(y, WP[b][1] - F.dd[i * 4 + k]); }
      if (y > 0.03) { if (y + F.soft[i] < low) low = y + F.soft[i]; continue; } // (well clear of the floor: not a contact, and no lower than this)
      skinVert(F.v[i], TMP, 0); const h = TMP[1] + F.soft[i]; if (h < low) low = h; if (TMP[1] < 0.02) pts.push([TMP[0], TMP[2]]); } // (the low: below the floor past what flesh allows; the thigh's flesh may flatten on it)
    return { pts, low }; };
  const hull = (P) => { if (P.length < 3) return P.slice(); const p = P.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]); const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lo = [], up = []; for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
    for (const q of p.reverse()) { while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
    return lo.slice(0, -1).concat(up.slice(0, -1)); };
  const segD = (p, a, b) => { const ab = [b[0] - a[0], b[1] - a[1]], l2 = ab[0] * ab[0] + ab[1] * ab[1], t = l2 > 0 ? clamp(((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1]) / l2) : 0; return Math.hypot(p[0] - a[0] - ab[0] * t, p[1] - a[1] - ab[1] * t); };
  const outside = (c, H) => { // how far a point lies outside a convex polygon (0 inside)
    if (!H.length) return 1; if (H.length === 1) return Math.hypot(c[0] - H[0][0], c[1] - H[0][1]); if (H.length === 2) return segD(c, H[0], H[1]);
    let inside = true, d = 1e9; for (let k = 0; k < H.length; k++) { const a = H[k], b = H[(k + 1) % H.length]; if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) < 0) inside = false; d = Math.min(d, segD(c, a, b)); }
    return inside ? 0 : d; };
  // capsules: the deepest press of one part into another, past what soft flesh allows (metres) and which pair
  const capDeep = () => { const P = CAPS.map((s) => [s.a(), s.b()]); let w = 0, wp = '';
    for (const [i, j] of CPAIRS) { const d = segDist(P[i][0], P[i][1], P[j][0], P[j][1]), allow = (CAPS[i].r + CAPS[j].r) * 0.72; if (allow - d > w) { w = allow - d; wp = CAPS[i].n + '/' + CAPS[j].n; } }
    return [w, wp]; };
  // a hand or foot passing through a leg: each foot against the other leg (thigh, shin, foot), each hand against both legs. Their
  // capsules may touch (a foot resting on a thigh) but not overlap past CROSS_ALLOW of their radii (a foot through a knee does)
  const CROSS_ALLOW = 0.85; let XP = null;
  const xpairs = () => XP || (XP = (() => { const C = Object.fromEntries(CAPS.map((s, i) => [s.n, i])), P = [];
    for (const [S, O] of [['L', 'R'], ['R', 'L']]) { for (const m of ['thigh', 'shin', 'foot']) P.push([C['foot.' + S], C[m + '.' + O]]); for (const m of ['thigh', 'shin', 'foot']) for (const X of ['L', 'R']) P.push([C['hand.' + S], C[m + '.' + X]]); }
    return P; })());
  const crossDeep = (part) => { let w = 0, wp = ''; const P = {}; const end = (i) => P[i] || (P[i] = [CAPS[i].a(), CAPS[i].b()]);
    for (const [i, j] of xpairs()) { if (!CAPS[i].n.startsWith(part)) continue; const a = end(i), b = end(j), d = segDist(a[0], a[1], b[0], b[1]), allow = (CAPS[i].r + CAPS[j].r) * CROSS_ALLOW; if (allow - d > w) { w = allow - d; wp = CAPS[i].n + '/' + CAPS[j].n; } }
    return [w, wp]; };
  const qang = (q) => 2 * Math.acos(Math.min(1, Math.abs(q[3])));
  const logv = (q) => { const s = q[3] < 0 ? -1 : 1, v = [q[0] * s, q[1] * s, q[2] * s], l = Math.hypot(...v), a = 2 * Math.atan2(l, Math.abs(q[3])); return l > 1e-9 ? mul(v, a / l) : [0, 0, 0]; };
  // the way an elbow or knee points (from the line shoulder-hand or hip-foot), in the chest's or the pelvis's frame, while it is bent by
  // 20 degrees or more: across a moment held straight it should come back pointing much the same way (not the world's plane of the
  // limb, which turns whenever the limb is moved)
  const bendN = (c) => { const C = CHAINS[c], u = sub(WP[C.lo], WP[C.up]), l = sub(WP[C.end], WP[C.lo]), s = len(cross(u, l)) / (len(u) * len(l)); if (s <= Math.sin(20 * DEG)) return null;
    const e = sub(WP[C.lo], lerp3(WP[C.up], WP[C.end], 0.5)), f = WQ[c[0] === 'a' ? BI.spine01 : BI.root]; return nrm(qrot([-f[0], -f[1], -f[2], f[3]], e)); };
  // past a joint's range, beyond how far past it was when the run began (a change of flexibility starts outside the new ranges and
  // eases back into them: that is the run's job, not a fault)
  let base = {};
  const overLimit = (first) => { let w = 0, wn = ''; for (const i of TI) { if (!AX[i]) continue; const L = limitsOf(i); if (!L) continue; const d = decompose(i, pose.q[i]);
      const vf = d.f >= 0 ? d.f - L[0] : -d.f - L[1], va = d.a >= 0 ? d.a - L[2] : -d.a - L[3], vt = d.t >= 0 ? d.t - L[4] : -d.t - L[5], v0 = Math.max(vf, va, vt);
      if (first) base[i] = Math.max(0, v0); const v = v0 - (base[i] || 0); if (v > w) { w = v; wn = BONES[i].name; } }
    return [w / DEG, wn]; };

  // ---- the flow measures (how a trained mover's transition reads): computed from the run's frames after it ends
  // repairs: what the per-frame fixers do to the body after the motion is solved. The page logs its own, by its safety net
  // (FLOOR_LIFT); an engine without that log is measured by wrapping its fixers (the floor rules, and the joints' speed bound after clearHands)
  const RP = { mm: 0, deg: 0, pre: null };
  const IKJ_ = () => IK_JOINTS();
  const snap = () => ({ p: pose.root.p.slice(), q: IKJ_().map((i) => pose.q[i].slice()) });
  const diff = (s) => { const mm = len(sub(pose.root.p, s.p)) * 1000; let d = 0; IKJ_().forEach((i, k) => { d = Math.max(d, qang(qmul(qconj(s.q[k]), pose.q[i]))); }); return [mm, d / DEG]; };
  if (typeof FLOOR_LIFT === 'undefined') for (const name of ['floorKeep', 'keepSeat', 'floorRoot']) { const f = window[name]; if (typeof f !== 'function' || f.__w) continue;
    const g = function (...a) { const s = snap(), out = f.apply(this, a); const [mm, dg] = diff(s); RP.mm += mm; RP.deg = Math.max(RP.deg, dg); return out; }; g.__w = 1; window[name] = g; }
  if (typeof FLOOR_LIFT === 'undefined' && typeof clearHands === 'function' && !clearHands.__w) { const f = clearHands, g = function (...a) { const out = f.apply(this, a); RP.pre = snap(); return out; }; g.__w = 1; window.clearHands = g; }
  const repairOf = () => { if (typeof FLOOR_LIFT !== 'undefined') return [FLOOR_LIFT.mm, 0]; let mm = RP.mm, dg = RP.deg; if (RP.pre) { const [a, b] = diff(RP.pre); mm += a; dg = Math.max(dg, b); } return [mm, dg]; };
  const repairReset = () => { RP.mm = 0; RP.deg = 0; RP.pre = null; if (typeof FLOOR_LIFT !== 'undefined') FLOOR_LIFT.mm = 0; };
  // the power of a signal (rows of components, 60 a second) above f Hz, and its whole power (one-sided DFT, Parseval)
  const powerAbove = (X, f) => { const N = X.length; if (N < 8) return [0, 0]; const K = Math.floor((f * N) / 60); let tot = 0, low = 0;
    for (let c = 0; c < X[0].length; c++) { let s2 = 0; for (let n = 0; n < N; n++) s2 += X[n][c] * X[n][c]; tot += s2;
      for (let k = 0; k <= K; k++) { let re = 0, im = 0; const w = (2 * Math.PI * k) / N; for (let n = 0; n < N; n++) { re += X[n][c] * Math.cos(w * n); im -= X[n][c] * Math.sin(w * n); } low += ((k === 0 || 2 * k === N ? 1 : 2) * (re * re + im * im)) / N; } }
    return [Math.max(0, tot - low), tot]; };
  // SPARC (spectral arc length, Balasubramanian 2015) of a speed profile: about -1.6 for one smooth bell, lower for stops and tremor
  const sparc = (v) => { const N0 = v.length; if (N0 < 8) return 0; const N = 1 << (Math.ceil(Math.log2(N0)) + 2), fc = 10, K = Math.floor((fc * N) / 60), M = [];
    for (let k = 0; k <= K; k++) { let re = 0, im = 0; const w = (2 * Math.PI * k) / N; for (let n = 0; n < N0; n++) { re += v[n] * Math.cos(w * n); im -= v[n] * Math.sin(w * n); } M.push(Math.hypot(re, im)); }
    const m0 = Math.max(...M) || 1; for (let k = 0; k <= K; k++) M[k] /= m0; let kc = 0; for (let k = 0; k <= K; k++) if (M[k] >= 0.05) kc = k; if (kc < 1) return 0;
    let s = 0; for (let k = 1; k <= kc; k++) s -= Math.hypot(1 / kc, M[k] - M[k - 1]); return s; };
  const smooth = (a, w = 5) => a.map((_, i) => { let s = 0, n = 0; for (let k = i - (w >> 1); k <= i + (w >> 1); k++) if (k >= 0 && k < a.length) { s += a[k]; n++; } return s / n; });
  const NAME = (k) => (k < TI.length ? BONES[TI[k]].name : 'root turn');
  function flow(R, F) { // F: per frame { w: angular velocities (deg/s vectors, tracked joints then the root's turn), v: root velocity (mm/s), q, join, rep }
    const n = F.length, nj = F[0].w.length; if (n < 10) return;
    const sp = F.map((f) => f.w.map((w) => len(w)));
    const isSpine = (k) => k < TI.length && /^spine0/.test(NAME(k)), isLimb = (k) => k < TI.length && /^(upperarm01|lowerarm01|upperleg01|lowerleg01)\./.test(NAME(k));
    const rms = (ks) => sp.map((s) => Math.sqrt(ks.reduce((a, k) => a + s[k] * s[k], 0) / ks.length));
    const all = [...Array(nj).keys()], act = smooth(rms(all)), peak = Math.max(...act) || 1;
    // the moving span: from the first frame above 5% of the peak to the last
    let i0 = act.findIndex((a) => a > 0.05 * peak), i1 = n - 1 - [...act].reverse().findIndex((a) => a > 0.05 * peak); if (i0 < 0) { i0 = 0; i1 = n - 1; }
    const mean = act.slice(i0, i1 + 1).reduce((a, b) => a + b, 0) / Math.max(1, i1 - i0 + 1);
    R.peakMean = +(peak / mean).toFixed(2);
    let b = 0; for (let i = 0; i < n; i++) if (act[i] > 0.25 * peak && (i === 0 || act[i - 1] <= 0.25 * peak)) b++; R.bursts = b; // segments above a quarter of the peak
    const joins = F.map((f, i) => (f.join ? i : -1)).filter((i) => i > i0 + 3 && i < i1 - 3); R.joinAct = joins.length ? +Math.min(...joins.map((i) => act[i] / peak)).toFixed(2) : 1;
    R.sparc = +sparc(rms(all).slice(i0, i1 + 1)).toFixed(2);
    // energy above 3 Hz: of the joints that move (10 degrees of path or more), all together; and of the root's travel
    const path = all.map((k) => sp.reduce((a, s) => a + s[k] / 60, 0));
    let hi = 0, tot = 0; for (const k of all) if (path[k] > 10) { const [h, t] = powerAbove(F.map((f) => f.w[k]), 3); hi += h; tot += t; }
    R.hf = tot ? +(hi / tot).toFixed(3) : 0; const [rh, rt] = powerAbove(F.map((f) => f.v), 3); R.hfRoot = rt > 1 ? +(rh / rt).toFixed(3) : 0;
    // the limbs' path over their net turn
    const net = (k) => qang(qmul(qconj(F[0].q[k]), F[n - 1].q[k])) / DEG, limbs = all.filter(isLimb), lp = limbs.reduce((a, k) => a + path[k], 0), ln = limbs.reduce((a, k) => a + net(k), 0);
    R.pathNet = +(lp / Math.max(ln, 20)).toFixed(2);
    // the lead: the limbs' peak comes after the trunk's (s; negative when a limb leads)
    const tA = smooth(rms(all.filter((k) => isSpine(k) || k === nj - 1))), lA = smooth(rms(limbs)), am = (a) => a.indexOf(Math.max(...a));
    R.lead = +((am(lA) - am(tA)) / 60).toFixed(2);
    // the spine's share of the trunk's turn on a fold (the pelvis tilting 60 degrees or more, not turning about the vertical): its five
    // joints' path against the pelvis's
    const up = (q) => qrot(q, [0, 1, 0]), rootNet = Math.acos(clamp(dot(up(F[0].q[nj - 1]), up(F[n - 1].q[nj - 1])), -1, 1)) / DEG, spP = all.filter(isSpine).reduce((a, k) => a + path[k], 0);
    R.spineShare = rootNet >= 60 ? +(spP / (spP + path[nj - 1])).toFixed(2) : null;
    R.repMm = +Math.max(...F.map((f) => f.rep[0])).toFixed(1); R.repDeg = +Math.max(...F.map((f) => f.rep[1])).toFixed(2);
    R._act = act.slice(i0, i1 + 1); R._span = [i0, i1];
  }
  // a reference trajectory (a recorded move retargeted to this skeleton: { fps, frames: [{ root: { p, q }, q: { bone: quaternion } }] },
  // the joints' own rotations as pose.q holds them) as the frames flow() reads, at 60 a second; bones it lacks stay still
  function refFrames(ref) {
    const fr = ref.frames, n = Math.max(2, Math.round(((fr.length - 1) / ref.fps) * 60) + 1), at = (k) => (k * ref.fps) / 60;
    const nlerp = (a, b, u) => { const d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1, q = a.map((x, i) => x * (1 - u) + b[i] * d * u), l = Math.hypot(...q); return q.map((x) => x / l); };
    const sample = (k) => { const x = at(k), i = Math.min(fr.length - 2, Math.floor(x)), u = x - i, A = fr[i], B = fr[i + 1];
      const q = TI.map((j) => { const nm = BONES[j].name; return A.q[nm] && B.q[nm] ? nlerp(A.q[nm], B.q[nm], u) : pose.q[j].slice(); }); q.push(nlerp(A.root.q, B.root.q, u));
      return { q, p: lerp3(A.root.p, B.root.p, u), has: TI.map((j) => !!A.q[BONES[j].name]).concat([true]) }; };
    const S = []; for (let k = 0; k < n; k++) S.push(sample(k));
    return S.map((s, k) => ({ q: s.q, has: s.has, w: k ? s.q.map((q, j) => mul(logv(qmul(qconj(S[k - 1].q[j]), q)), 60 / DEG)) : s.q.map(() => [0, 0, 0]), v: k ? mul(sub(s.p, S[k - 1].p), 60000) : [0, 0, 0], join: false, rep: [0, 0] })).slice(1);
  }
  // how far a run is from the reference: its measures beside the reference's, the activity profile's correlation over normalised time,
  // and the mean angle between the joints' rotations at ten even points of the moving span (degrees, the joints the reference has)
  function refCompare(R, F, ref) {
    const G = {}, RF = refFrames(ref); flow(G, RF);
    const res = (a, m = 100) => Array.from({ length: m }, (_, k) => { const x = (k / (m - 1)) * (a.length - 1), i = Math.min(a.length - 2, Math.floor(x)), u = x - i; return a[i] * (1 - u) + a[i + 1] * u; });
    const a = res(R._act), b = res(G._act), ma = a.reduce((s, x) => s + x, 0) / a.length, mb = b.reduce((s, x) => s + x, 0) / b.length;
    let sab = 0, saa = 0, sbb = 0; for (let k = 0; k < a.length; k++) { sab += (a[k] - ma) * (b[k] - mb); saa += (a[k] - ma) ** 2; sbb += (b[k] - mb) ** 2; }
    let d = 0, nd = 0; for (let k = 0; k < 10; k++) { const fi = Math.round(R._span[0] + (k / 9) * (R._span[1] - R._span[0])), ri = Math.round(G._span[0] + (k / 9) * (G._span[1] - G._span[0])), f = F[Math.min(F.length - 1, fi)], r = RF[Math.min(RF.length - 1, ri)];
      f.q.forEach((q, j) => { if (r.has[j]) { d += qang(qmul(qconj(r.q[j]), q)) / DEG; nd++; } }); }
    const keys = ['bursts', 'joinAct', 'peakMean', 'sparc', 'hf', 'pathNet', 'lead', 'spineShare'];
    R.ref = { time: [+((R._span[1] - R._span[0]) / 60).toFixed(2), +((G._span[1] - G._span[0]) / 60).toFixed(2)], ...Object.fromEntries(keys.map((k) => [k, [R[k], G[k]]])),
      profileR: +(sab / Math.sqrt(saa * sbb || 1)).toFixed(2), poseDeg: +(d / Math.max(1, nd)).toFixed(1),
      profile: [a, b].map((x) => { const m = Math.max(...x) || 1; return res(x, 12).map((v) => Math.round((9 * v) / m)).join(''); }) }; // (each activity profile in 12 even steps, 0-9 of its peak)
    // the gate a shaped move meets against its recording: its time within 25% of the recording's, the spine taking at least 0.3 of
    // the trunk's turn, the activity profile correlating at least 0.5, and peak over mean no more than 10% above the recording's own.
    // (Not a fixed 1.8: a trained teacher's own moves between dog and standing score 2.2 to 2.6, several submovements in one move,
    // so the bound is set by the recording, with room for a small difference)
    const t = R.ref.time, g = [];
    if (Math.abs(t[0] / t[1] - 1) > 0.25) g.push('time'); if (R.spineShare != null && R.spineShare < 0.3) g.push('spineShare');
    if (R.ref.profileR < 0.5) g.push('profileR'); if (R.peakMean > 1.1 * G.peakMean) g.push('peakMean');
    R.ref.gate = g.length ? 'fails ' + g.join(' ') : 'passes';
  }

  function measure(run, label) {
    const R = { label, frames: 0, time: 0, maxVel: 0, velAt: '', maxJerk: 0, jerkAt: '', pops: 0, popAt: '', slip: 0, slipAt: '', floor: 0, pen: 0, penAt: '', penBase: 0,
      limit: 0, limitAt: '', footX: 0, footXAt: '', handX: 0, handXAt: '', flip: 0, flipAt: '', still: 0, stillAt: 0, balance: 0, balanceT: 0, balanceAt: 0, rootJerk: 0, end: 0 };
    let prevQ = null, prevW = [], prevP = [], prevN = {}, stillT = 0, offT = 0, offAt = '', t = 0, lastK = 0; const stills = [], FL = [];
    const frame = (t, C) => {
      fk(); R.frames++;
      const Q = TI.map((i) => pose.q[i].slice()); Q.push(pose.root.q.slice());
      if (prevQ) {
        const W = Q.map((q, k) => mul(logv(qmul(qconj(prevQ[k]), q)), 60)); // angular velocity, rad/s
        let moving = false;
        W.forEach((w, k) => { const v = len(w) / DEG, nm = k < TI.length ? BONES[TI[k]].name : 'root turn'; if (v > R.maxVel) { R.maxVel = v; R.velAt = nm + ' @' + t.toFixed(2); } if (v > 5) moving = true;
          if (v / 60 > 6) { R.pops++; if (!R.popAt) R.popAt = nm + ' @' + t.toFixed(2); }
          if (prevW.length === 2) { const j = len(add(sub(w, mul(prevW[1][k], 2)), prevW[0][k])) * 3600 / DEG; if (j > R.maxJerk) { R.maxJerk = j; R.jerkAt = nm + ' @' + t.toFixed(2); } } });
        prevW.push(W); if (prevW.length > 2) prevW.shift();
        const p = pose.root.p.slice(); prevP.push(p); if (prevP.length > 4) prevP.shift();
        const k = route ? route.k : lastK; FL.push({ w: W.map((w) => mul(w, 1 / DEG)), v: mul(sub(p, prevP[prevP.length - 2] || p), 60000), q: Q, join: k !== lastK, rep: repairOf() }); lastK = k;
        if (prevP.length === 4) { const j = len(add(sub(sub(prevP[3], mul(prevP[2], 3)), mul(prevP[0], 1)), mul(prevP[1], 3))) * 216000 * 1000; R.rootJerk = Math.max(R.rootJerk, j); } // mm/s^3
        if (len(sub(p, prevP[prevP.length - 2] || p)) * 60 > 0.01) moving = true;
        if (!moving) stillT += 1 / 60; else { if (stillT > 0.1) stills.push([t - stillT, stillT]); stillT = 0; }
      }
      prevQ = Q;
      for (const c of LIMBS) { const n = bendN(c); if (n && prevN[c] && t - prevN[c].t < 0.17) { const a = Math.acos(clamp(dot(n, prevN[c].n), -1, 1)) / DEG; if (a > R.flip) { R.flip = a; R.flipAt = c + ' @' + t.toFixed(2); } } if (n) prevN[c] = { n, t }; } // (a limb that stays near straight for a sixth of a second or more may bend again another way: that is a new bend, not a flip)
      const { pts, low } = contacts(); R.floor = Math.max(R.floor, -low * 1000);
      const [pd, pp] = capDeep(); if (pd * 1000 > R.pen) { R.pen = pd * 1000; R.penAt = pp + ' @' + t.toFixed(2); }
      for (const part of ['foot', 'hand']) { const [xd, xp] = crossDeep(part); if (xd * 1000 > R[part + 'X']) { R[part + 'X'] = xd * 1000; R[part + 'XAt'] = xp + ' @' + t.toFixed(2); } }
      const [lv, ln] = overLimit(); if (lv > R.limit) { R.limit = lv; R.limitAt = ln + ' @' + t.toFixed(2); }
      if (C) for (const c of LIMBS) { const D = route?.limbC?.[c] || C; if (D.mode[c] !== 'hold') continue; const e = WP[CHAINS[c].end], a = D.eA[c].p, s = Math.hypot(e[0] - a[0], e[2] - a[2]) * 1000; if (s > R.slip) { R.slip = s; R.slipAt = c + ' @' + t.toFixed(2); } }
      const cm = com(), o = outside([cm[0], cm[2]], hull(pts)) * 1000;
      if (o > 40) { if (!offT) offAt = (C ? C.ph.to + '#' + (route ? route.k : 'end') : 'hold') + ' ' + pts.length + 'pts'; offT += 1 / 60; if (offT > R.balanceT) { R.balanceT = offT; R.balanceAt = +t.toFixed(2); R.balPh = offAt; } } else offT = 0;
      R.balance = Math.max(R.balance, o);
      return pd;
    };
    // first the pose held still, then the run
    const base0 = frame(0, null), x0 = { foot: crossDeep('foot')[0], hand: crossDeep('hand')[0] }; run.start(); overLimit(true); R.limit = 0; R.limitAt = '';
    let C = route?.cur;
    for (t = 0; route && t < 40; ) { t += DT / 1000; fake = t * 1000; repairReset(); routeStep(fake); C = route?.cur || C; frame(t, route ? route.cur : C); }
    flow(R, FL); if (run.ref && R._act) refCompare(R, FL, run.ref); delete R._act; delete R._span;
    R.time = t; for (const [s0, d] of stills) if (s0 > 0.2 && s0 + d < t - 0.35 && d > R.still) { R.still = +d.toFixed(2); R.stillAt = +s0.toFixed(2); } // a pause within the run (not at its ends)
    R.end = capDeep()[0] * 1000; R.penBase = Math.max(base0 * 1000, R.end);
    R.penExcess = Math.max(0, R.pen - R.penBase);
    for (const part of ['foot', 'hand']) R[part + 'Through'] = Math.max(0, R[part + 'X'] - Math.max(x0[part], crossDeep(part)[0]) * 1000); // a foot (a hand) through a leg, past how it rests at either end
    return R;
  }
  const ROWS0 = { fingers: state.fingers, toes: state.toes, eyes: state.eyes, mouth: state.mouth };
  function hold(key, flex) { route = null; state.flex = flex; Object.assign(state, ROWS0); if (POSES[key].rows) Object.assign(state, POSES[key].rows); state.poseName = key; pose = clonePose(built(key).pose); pose.root.p[0] = 0; pose.root.p[2] = 0; fk(); }
  window.BAL = () => { const { pts } = contacts(), H = hull(pts), cm = com(); return { n: pts.length, out: +(outside([cm[0], cm[2]], H) * 1000).toFixed(0), com: [cm[0], cm[2]].map((x) => +x.toFixed(2)), hull: H.map((p) => p.map((x) => +x.toFixed(2))) }; }; // (for a trace)
  window.AUDIT = (jobs) => jobs.map((j) => {
    fake = 0;
    const m0 = HOLD_MISS.length;
    if (j.kind === 'route') { hold(j.from, j.flex); const R = measure({ start: () => { selectPose(j.to); }, ref: j.ref }, `${j.from} → ${j.to} @${j.flex}`); delete j.ref; R.path = route === null ? (planRoute(j.from, j.to) || planRoute(j.from, j.to, true) || []).map((e) => e[1]).join(' > ') : ''; R.holdMiss = HOLD_MISS.slice(m0); return Object.assign(R, j); }
    hold(j.pose, j.from); return Object.assign(measure({ start: () => setFlex(j.to) }, `${j.pose}: ${j.from} → ${j.to}`), j);
  });
  // one run, sampled for a strip: the pose at n even times (with the camera held)
  window.SAMPLE = (j, n, t0 = 0, t1 = 1e9) => {
    fake = 0; const poses = [];
    if (j.kind === 'route') { hold(j.from, j.flex); selectPose(j.to); } else if (j.kind === 'pose') hold(j.pose, j.flex); else { hold(j.pose, j.from); setFlex(j.to); }
    const all = [clonePose(pose)]; for (let t = 0; route && t < 40; ) { t += DT / 1000; fake = t * 1000; routeStep(fake); all.push(clonePose(pose)); }
    const a = Math.min(all.length - 1, Math.round(t0 * 60)), b = Math.min(all.length - 1, Math.round(t1 * 60));
    for (let k = 0; k < n; k++) poses.push(all[Math.round(a + (k / Math.max(1, n - 1)) * (b - a))]);
    window.SAMPLED = poses; return { frames: all.length, time: (all.length - 1) / 60, t0: a / 60, t1: b / 60 };
  };
})();
// a run frame by frame, for looking into one row: f(t) is evaluated after each frame (a string of JS over the page's globals and t)
window.TRACE = (j, f, every = 6) => {
  fake = 0; const out = []; const fn = new Function('t', 'return (' + f + ')');
  if (j.kind === 'route') { route = null; state.flex = j.flex; state.poseName = j.from; pose = clonePose(built(j.from).pose); pose.root.p[0] = 0; pose.root.p[2] = 0; fk(); out.push(['0', fn(0)]); selectPose(j.to); }
  else { route = null; state.flex = j.from; state.poseName = j.pose; pose = clonePose(built(j.pose).pose); fk(); out.push(['0', fn(0)]); setFlex(j.to); }
  let n = 0; for (let t = 0; route && t < 40; ) { t += 1 / 60; fake = t * 1000; routeStep(fake); fk(); if (++n % every === 0 || n < 4) out.push([t.toFixed(2), fn(t)]); }
  return out;
};
// a recorded move retargeted onto this skeleton (for --ref; see bvh.mjs): R = { fps, frames: [{ joint: [x, y, z] }] } in the recording's
// units, y up. Each frame: the pelvis placed and turned as the recording's hips (left-right by the hip joints, up by the spine), then
// each bone, parents first, turned so it points as the recorded segment does (the spine and neck along the recorded chain by their
// share of its length). Twist about a bone is not carried. Returns { fps, scale, frames: [{ root: { p, q }, q: { bone: quaternion } }] }.
window.RETARGET = (R) => {
  const F = R.frames, f0 = F[0], has = (n) => f0[n] != null, first = (...ns) => ns.find(has);
  const nk = first('Neck1', 'Neck'), S = (s) => (s === 'L' ? 'Left' : 'Right');
  const leg = (P, s) => len(sub(P[S(s) + 'UpLeg'], P[S(s) + 'Leg'])) + len(sub(P[S(s) + 'Leg'], P[S(s) + 'Foot']));
  const ours = len(sub(REST[BI['upperleg01.L']], REST[BI['lowerleg01.L']])) + len(sub(REST[BI['lowerleg01.L']], REST[BI['foot.L']]));
  const scale = ours / ((leg(f0, 'L') + leg(f0, 'R')) / 2);
  const mat2q = (X, Y, Z) => { const m = [[X[0], Y[0], Z[0]], [X[1], Y[1], Z[1]], [X[2], Y[2], Z[2]]], tr = m[0][0] + m[1][1] + m[2][2]; let q;
    if (tr > 0) { const s = Math.sqrt(tr + 1) * 2; q = [(m[2][1] - m[1][2]) / s, (m[0][2] - m[2][0]) / s, (m[1][0] - m[0][1]) / s, 0.25 * s]; }
    else if (m[0][0] > m[1][1] && m[0][0] > m[2][2]) { const s = Math.sqrt(1 + m[0][0] - m[1][1] - m[2][2]) * 2; q = [0.25 * s, (m[0][1] + m[1][0]) / s, (m[0][2] + m[2][0]) / s, (m[2][1] - m[1][2]) / s]; }
    else if (m[1][1] > m[2][2]) { const s = Math.sqrt(1 + m[1][1] - m[0][0] - m[2][2]) * 2; q = [(m[0][1] + m[1][0]) / s, 0.25 * s, (m[1][2] + m[2][1]) / s, (m[0][2] - m[2][0]) / s]; }
    else { const s = Math.sqrt(1 + m[2][2] - m[0][0] - m[1][1]) * 2; q = [(m[0][2] + m[2][0]) / s, (m[1][2] + m[2][1]) / s, 0.25 * s, (m[1][0] - m[0][1]) / s]; }
    return qnorm(q); };
  const frameOf = (l, r, up) => { const X = nrm(sub(l, r)), Z = nrm(cross(X, up)), Y = cross(Z, X); return [X, Y, Z]; };
  const hipMid = (P, l, r) => lerp3(P[l], P[r], 0.5);
  const oursMid = lerp3(REST[BI['upperleg01.L']], REST[BI['upperleg01.R']], 0.5), oF = frameOf(REST[BI['upperleg01.L']], REST[BI['upperleg01.R']], sub(REST[BI.neck01], oursMid)), oQ = mat2q(...oF);
  // a point a share s of the way along a chain of points, by length
  const along = (pts, s) => { const L = []; let tot = 0; for (let k = 1; k < pts.length; k++) { L.push(len(sub(pts[k], pts[k - 1]))); tot += L[k - 1]; } let d = s * tot;
    for (let k = 0; k < L.length; k++) { if (d <= L[k] || k === L.length - 1) return lerp3(pts[k], pts[k + 1], L[k] ? clamp(d / L[k]) : 0); d -= L[k]; } return pts[pts.length - 1]; };
  const chainS = (names, tail) => { const pts = names.map((n) => REST[BI[n]]).concat([tail]); const c = [0]; for (let k = 1; k < pts.length; k++) c.push(c[k - 1] + len(sub(pts[k], pts[k - 1]))); return c.map((x) => x / c[c.length - 1]); };
  const SP = ['spine05', 'spine04', 'spine03', 'spine02', 'spine01'], NK = ['neck01', 'neck02', 'neck03'], spS = chainS(SP, REST[BI.neck01]), nkS = chainS(NK, REST[BI.head]);
  // our bone -> [our point it points to, the recording's from and to]
  const AIM = [];
  for (const s of ['L', 'R']) AIM.push(['upperleg01.' + s, 'lowerleg01.' + s, S(s) + 'UpLeg', S(s) + 'Leg'], ['lowerleg01.' + s, 'foot.' + s, S(s) + 'Leg', S(s) + 'Foot'], ['foot.' + s, 'toe3-1.' + s, S(s) + 'Foot', S(s) + 'ToeBase'],
    ['upperarm01.' + s, 'lowerarm01.' + s, S(s) + 'Arm', S(s) + 'ForeArm'], ['lowerarm01.' + s, 'wrist.' + s, S(s) + 'ForeArm', S(s) + 'Hand']);
  const P0 = restPose(), out = []; let minY = 1e9;
  for (const P of F) {
    const q = {}; pose = clonePose(P0);
    const up = sub(P[nk], hipMid(P, 'LeftUpLeg', 'RightUpLeg')), tQ = mat2q(...frameOf(P.LeftUpLeg, P.RightUpLeg, up));
    pose.root.q = qmul(tQ, qconj(oQ)); const hm = mul(hipMid(P, 'LeftUpLeg', 'RightUpLeg'), scale); pose.root.p = sub(hm, qrot(pose.root.q, sub(oursMid, REST[0]))); fk();
    const aim = (bone, dir) => { const i = BI[bone]; if (i == null || !(len(dir) > 1e-6)) return; const p = BONES[i].parent, Wp = p >= 0 ? WQ[p] : pose.root.q, kid = AIM_T[bone] ?? TAIL[i];
      const c = nrm(qrot(WQ[i], sub(kid, REST[i]))), r = qfromto(c, nrm(dir)); pose.q[i] = qnorm(qmul(qconj(Wp), qmul(r, WQ[i]))); fkSub(i); q[bone] = pose.q[i].slice(); };
    const spine = [hipMid(P, 'LeftUpLeg', 'RightUpLeg'), P.Spine, P.Spine1, P.Spine2, P[nk]].filter(Boolean), neck = [P[nk], P.Head, P.Head_end].filter(Boolean);
    SP.forEach((b, k) => aim(b, sub(along(spine, spS[k + 1]), along(spine, spS[k]))));
    NK.forEach((b, k) => aim(b, sub(along(neck.slice(0, 2), nkS[k + 1]), along(neck.slice(0, 2), nkS[k]))));
    if (P.Head_end) aim('head', sub(P.Head_end, P.Head));
    for (const [b, , a, z] of AIM) if (P[a] && P[z]) aim(b, sub(P[z], P[a]));
    for (const s of ['L', 'R']) minY = Math.min(minY, ...['toe3-1.' + s, 'foot.' + s].map((n) => WP[BI[n]][1]));
    out.push({ root: { p: pose.root.p.slice(), q: pose.root.q.slice() }, q });
  }
  const lift = REST[BI['foot.L']][1] - minY; for (const f of out) f.root.p[1] += lift; // the lowest foot over the clip stands as ours does
  return { fps: R.fps, scale, frames: out };
};
const AIM_T = {}; // (filled on first use: the point each aimed bone's direction is taken to, from the rest skeleton)
(() => { for (const s of ['L', 'R']) Object.assign(AIM_T, { ['upperleg01.' + s]: 'lowerleg01.' + s, ['lowerleg01.' + s]: 'foot.' + s, ['foot.' + s]: 'toe3-1.' + s, ['upperarm01.' + s]: 'lowerarm01.' + s, ['lowerarm01.' + s]: 'wrist.' + s });
  Object.assign(AIM_T, { spine05: 'spine04', spine04: 'spine03', spine03: 'spine02', spine02: 'spine01', spine01: 'neck01', neck01: 'neck02', neck02: 'neck03', neck03: 'head' });
  for (const k in AIM_T) AIM_T[k] = REST[BI[AIM_T[k]]];
  AIM_T.head = add(REST[BI.head], [0, 0.2, 0]); })(); // the head along its own upright axis, as the recording's Head -> Head_end (its bone's tail points out through the face)
// a reference's frames as poses (for a strip): window.REFPOSES(ref, n, t0, t1)
window.REFPOSES = (ref, n, t0 = 0, t1 = 1e9) => { const T = (ref.frames.length - 1) / ref.fps, a = Math.min(T, t0), b = Math.min(T, t1), P = [];
  for (let k = 0; k < n; k++) { const f = ref.frames[Math.round(((a + (k / Math.max(1, n - 1)) * (b - a)) * ref.fps))], p = restPose(); p.root = { p: f.root.p.slice(), q: f.root.q.slice() }; for (const nm in f.q) p.q[BI[nm]] = f.q[nm].slice(); P.push(p); }
  window.SAMPLED = P; return { frames: ref.frames.length, time: T, t0: a, t1: b }; };
