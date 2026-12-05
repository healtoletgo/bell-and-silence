// The motion audit, run inside explorer.html (evaluated by audit.mjs). The page's own frame loop is stopped and its clock is replaced,
// so each route is stepped at a fixed 60 frames a second, exactly as the page steps it, and measured frame by frame.
// AUDIT(jobs) -> one row per job. A job: { kind: 'route', from, to, flex }, { kind: 'pose', pose, flex } (a pose held, breathing),
// { kind: 'pose', pose, flex, depth, timing } (Breath depth and timing; natural and 4, 0, 5.5, 0.5 when not given), { kind: 'live' } (the pose the same with Breath and sway on and off) or { kind: 'flex', pose, from, to } (a change of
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
  // the extrapolated centre of mass (Hof 2005): the CoM plus its velocity over the body's sway frequency, w0 = sqrt(g / its height)
  const xcomOf = (cm, v) => add(cm, mul(v, 1 / Math.sqrt(9.81 / Math.max(0.05, cm[1]))));
  // the world turn of the parts whose onsets the lead compares (the pelvis, the trunk at the chest, the head, each upper arm and
  // thigh), and each foot's height and middle
  const LEADS = ['pelvis', 'trunk', 'head', 'arms', 'arms', 'legs', 'legs'];
  const partQ = () => [pose.root.q, WQ[BI.spine01], WQ[BI.head], WQ[BI['upperarm01.L']], WQ[BI['upperarm01.R']], WQ[BI['upperleg01.L']], WQ[BI['upperleg01.R']]].map((q) => q.slice());
  const feet = () => ['L', 'R'].map((S) => { const f = WP[BI['foot.' + S]], t = WP[BI['toe3-1.' + S]]; return { y: Math.min(f[1], t[1]), m: lerp3(f, t, 0.4) }; });
  // the skin that touches the floor (the floor rule's sample, within 2 cm), and the lowest skin
  const TMP = [0, 0, 0];
  const contacts = () => { const F = floorSample(); updateDQ(); const P = restNow(F.v), pts = []; let low = 1e9;
    for (let i = 0; i < F.v.length; i++) { let y = 1e9; for (let k = 0; k < 4; k++) { const b = F.bb[i * 4 + k]; if (b >= 0) y = Math.min(y, WP[b][1] - F.dd[i * 4 + k]); }
      if (y > 0.03) { if (y + F.soft[i] < low) low = y + F.soft[i]; continue; } // (well clear of the floor: not a contact, and no lower than this)
      skinVert(F.v[i], TMP, 0, null, P); const h = TMP[1] + floorSoft(F, i, P); if (h < low) low = h; if (TMP[1] < 0.02) pts.push([TMP[0], TMP[2]]); } // (the low: below the floor past what flesh allows; the thigh's flesh may flatten on it)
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
  const ROOT_PATH = 10;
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
    // the move from its onset to its offset (activity above 15% of its peak), and where in it the peak falls (0-1)
    const j0 = act.findIndex((a) => a > 0.15 * peak), j1 = n - 1 - [...act].reverse().findIndex((a) => a > 0.15 * peak);
    R.peakAt = +((act.indexOf(Math.max(...act)) - j0) / Math.max(1, j1 - j0)).toFixed(2); R._on = [j0, j1];
    R.onset = +(j0 / 60).toFixed(2); // the time from the tap to the move's onset (the same 15% rule), s: a tap never waits
    // the lead: each part's onset (15% of its largest world turn, 8 degrees or more) against the trunk's, s (negative: before it), in
    // a route's first phase (to its end on the plan's clock, and the lags' span after it)
    if (F[0].g) { const FF = R._w1 ? F.slice(0, Math.max(10, Math.round(R._w1 * 60))) : F, on = F[0].g.map((_, m) => { const a = FF.map((f) => qang(qmul(qconj(F[0].g[m]), f.g[m])) / DEG), mx = Math.max(...a); return mx < 8 ? null : a.findIndex((x) => x > 0.15 * mx); });
      const first = (g) => { const v = on.filter((x, m) => LEADS[m] === g && x != null); return v.length ? Math.min(...v) : null; };
      R.lead = first('trunk') == null ? null : Object.fromEntries(['head', 'arms', 'pelvis', 'legs'].map((g) => [g, first(g) == null ? null : +((first(g) - first('trunk')) / 60).toFixed(2)])); }
    R.loadAtLift = loadOf(F);
    let b = 0, on = false; for (let i = 0; i < n; i++) { if (!on && act[i] > 0.25 * peak) { b++; on = true; } else if (on && act[i] < 0.2 * peak) on = false; } R.bursts = b; // segments above a quarter of the peak (one ends below a fifth: activity hovering at a quarter is one move, not several)
    const joins = F.map((f, i) => (f.join ? i : -1)).filter((i) => i > i0 + 3 && i < i1 - 3); R.joinAct = joins.length ? +Math.min(...joins.map((i) => act[i] / peak)).toFixed(2) : 1;
    R.sparc = +sparc(rms(all).slice(i0, i1 + 1)).toFixed(2);
    // energy above 3 Hz: of the joints that move (10 degrees of path or more), all together; and of the root's travel
    const path = all.map((k) => sp.reduce((a, s) => a + s[k] / 60, 0));
    let hi = 0, tot = 0; for (const k of all) if (path[k] > 10) { const [h, t] = powerAbove(F.map((f) => f.w[k]), 3); hi += h; tot += t; }
    R.hf = tot ? +(hi / tot).toFixed(3) : 0; const [rh, rt] = powerAbove(F.map((f) => f.v), 3), rPath = F.reduce((a, f) => a + len(f.v) / 60, 0); R.hfRoot = rPath > ROOT_PATH ? +(rh / rt).toFixed(3) : 0; // (of a root that travels: as a joint counts from 10 degrees of path, the root counts from ROOT_PATH mm; a pose held in place sways a few mm, and a ratio of that is noise)
    // the limbs' path over their net turn
    const net = (k) => qang(qmul(qconj(F[0].q[k]), F[n - 1].q[k])) / DEG, limbs = all.filter(isLimb), lp = limbs.reduce((a, k) => a + path[k], 0), ln = limbs.reduce((a, k) => a + net(k), 0);
    R.pathNet = +(lp / Math.max(ln, 20)).toFixed(2);
    // the spine's share of the trunk's turn on a fold (the pelvis tilting 60 degrees or more, not turning about the vertical): its five
    // joints' path against the pelvis's
    const up = (q) => qrot(q, [0, 1, 0]), rootNet = Math.acos(clamp(dot(up(F[0].q[nj - 1]), up(F[n - 1].q[nj - 1])), -1, 1)) / DEG, spP = all.filter(isSpine).reduce((a, k) => a + path[k], 0);
    R.spineShare = rootNet >= 60 ? +(spP / (spP + path[nj - 1])).toFixed(2) : null;
    R.repMm = +Math.max(...F.map((f) => f.rep[0])).toFixed(1); R.repDeg = +Math.max(...F.map((f) => f.rep[1])).toFixed(2);
    R._act = act.slice(i0, i1 + 1); R._span = [i0, i1];
  }
  // the weight shift before the first foot lifts (3 cm) from a stance on both feet: the CoM's and the xcom's share of the way from where
  // the CoM began to the standing foot's middle, the CoM's speed (cm/s), and the time from the shift's onset (10% of its share at the lift)
  function loadOf(F) {
    if (!F[0].ft || F[0].cm[1] < 0.7 || Math.abs(F[0].ft[0].y - F[0].ft[1].y) > 0.03) return null;
    const iL = F.findIndex((f) => f.ft.some((x, s) => x.y > F[0].ft[s].y + 0.03)); if (iL < 1) return null;
    const S = F[iL].ft[0].y - F[0].ft[0].y > F[iL].ft[1].y - F[0].ft[1].y ? 0 : 1, c0 = F[0].cm, m = F[iL].ft[1 - S].m, d = [m[0] - c0[0], m[2] - c0[2]], d2 = d[0] * d[0] + d[1] * d[1]; if (d2 < 1e-4) return null;
    const v = (i) => mul(sub(F[i].cm, F[i - 1].cm), 60), share = (p) => ((p[0] - c0[0]) * d[0] + (p[2] - c0[2]) * d[1]) / d2;
    const sL = share(F[iL].cm), on = F.findIndex((f) => share(f.cm) >= 0.1 * sL), vL = v(iL);
    return { com: +sL.toFixed(2), xcom: +share(xcomOf(F[iL].cm, vL)).toFixed(2), speed: +(Math.hypot(vL[0], vL[2]) * 100).toFixed(0), onset: +((iL - Math.max(0, on)) / 60).toFixed(2), way: +(Math.sqrt(d2) * 100).toFixed(0) };
  }
  const leadStr = (l) => (l ? Object.entries(l).map(([g, v]) => g[0] + (v == null ? '-' : (v > 0 ? '+' : '') + v)).join(' ') : '-');
  const loadStr = (l) => (l ? `com ${l.com} xcom ${l.xcom} ${l.speed}cm/s ${l.onset}s of ${l.way}cm` : '-');
  // a reference trajectory (a recorded move retargeted to this skeleton: { fps, frames: [{ root: { p, q }, q: { bone: quaternion } }] },
  // the joints' own rotations as pose.q holds them) as the frames flow() reads, at 60 a second; bones it lacks stay still
  function refFrames(ref) {
    const fr = ref.frames, n = Math.max(2, Math.round(((fr.length - 1) / ref.fps) * 60) + 1), at = (k) => (k * ref.fps) / 60;
    const nlerp = (a, b, u) => { const d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1, q = a.map((x, i) => x * (1 - u) + b[i] * d * u), l = Math.hypot(...q); return q.map((x) => x / l); };
    const sample = (k) => { const x = at(k), i = Math.min(fr.length - 2, Math.floor(x)), u = x - i, A = fr[i], B = fr[i + 1];
      const q = TI.map((j) => { const nm = BONES[j].name; return A.q[nm] && B.q[nm] ? nlerp(A.q[nm], B.q[nm], u) : pose.q[j].slice(); }); q.push(nlerp(A.root.q, B.root.q, u));
      return { q, p: lerp3(A.root.p, B.root.p, u), has: TI.map((j) => !!A.q[BONES[j].name]).concat([true]) }; };
    const S = [], save = clonePose(pose); for (let k = 0; k < n; k++) S.push(sample(k));
    for (const s of S) { pose = restPose(); pose.root = { p: s.p.slice(), q: s.q[TI.length].slice() }; TI.forEach((j, m) => { if (s.has[m]) pose.q[j] = s.q[m].slice(); }); fk(); s.g = partQ(); s.cm = com(); s.ft = feet(); }
    pose = save; fk();
    return S.map((s, k) => ({ g: s.g, cm: s.cm, ft: s.ft, q: s.q, has: s.has, w: k ? s.q.map((q, j) => mul(logv(qmul(qconj(S[k - 1].q[j]), q)), 60 / DEG)) : s.q.map(() => [0, 0, 0]), v: k ? mul(sub(s.p, S[k - 1].p), 60000) : [0, 0, 0], join: false, rep: [0, 0] })).slice(1);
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
    const keys = ['bursts', 'joinAct', 'peakMean', 'peakAt', 'sparc', 'hf', 'pathNet', 'spineShare'];
    R.ref = { time: [+((R._on[1] - R._on[0]) / 60).toFixed(2), +((G._on[1] - G._on[0]) / 60).toFixed(2)], ...Object.fromEntries(keys.map((k) => [k, [R[k], G[k]]])), lead: [leadStr(R.lead), leadStr(G.lead)], loadAtLift: [loadStr(R.loadAtLift), loadStr(G.loadAtLift)],
      profileR: +(sab / Math.sqrt(saa * sbb || 1)).toFixed(2), poseDeg: +(d / Math.max(1, nd)).toFixed(1),
      profile: [a, b].map((x) => { const m = Math.max(...x) || 1; return res(x, 12).map((v) => Math.round((9 * v) / m)).join(''); }) }; // (each activity profile in 12 even steps, 0-9 of its peak)
    // the gate a shaped move meets against its recording: its time within 25% of the recording's, the spine taking at least 0.3 of
    // the trunk's turn, the activity profile correlating at least 0.5, and peak over mean no more than 10% above the recording's own.
    // (Not a fixed 1.8: a trained teacher's own moves between dog and standing score 2.2 to 2.6, several submovements in one move,
    // so the bound is set by the recording, with room for a small difference)
    const t = R.ref.time, g = [];
    if (Math.abs(t[0] / t[1] - 1) > 0.25) g.push('time'); if (R.spineShare != null && R.spineShare < 0.3) g.push('spineShare');
    if (R.ref.profileR < 0.5) g.push('profileR'); if (R.peakMean > 1.1 * G.peakMean) g.push('peakMean');
    // the timing design's gates: the peak's place within 0.15; the head's and the arms' leads within 0.25 s and on the recording's side
    // of the trunk; the weight shift (the xcom 0.75 of the way or more at the lift; the CoM's share, speed and onset within 30%)
    if (Math.abs(R.peakAt - G.peakAt) > 0.15) g.push('peakAt');
    for (const k of ['head', 'arms']) { const a = R.lead?.[k], b = G.lead?.[k]; if (a == null || b == null) continue; if (Math.abs(a - b) > 0.25 || (Math.abs(b) > 0.1 && Math.sign(a) !== Math.sign(b))) g.push('lead.' + k); }
    const A = R.loadAtLift, B = G.loadAtLift; if (A && B) { if (A.xcom < 0.75) g.push('xcom'); for (const k of ['com', 'speed', 'onset']) if (Math.abs(A[k] / B[k] - 1) > 0.3) g.push('load.' + k); }
    R.ref.gate = g.length ? 'fails ' + g.join(' ') : 'passes';
  }

  function measure(run, label) {
    const R = { label, frames: 0, time: 0, maxVel: 0, velAt: '', maxJerk: 0, jerkAt: '', pops: 0, popAt: '', slip: 0, slipAt: '', floor: 0, pen: 0, penAt: '', penBase: 0,
      limit: 0, limitAt: '', footX: 0, footXAt: '', handX: 0, handXAt: '', flip: 0, flipAt: '', still: 0, stillAt: 0, balance: 0, balanceT: 0, balanceAt: 0, rootJerk: 0, end: 0 };
    let prevCm = null, prevQ = null, prevW = [], prevP = [], prevN = {}, stillT = 0, offT = 0, inT = 0, offAt = '', t = 0, lastK = 0; const stills = [], FL = [];
    const frame = (t, C) => {
      fk(); R.frames++; const cm = com(), cv = prevCm ? mul(sub(cm, prevCm), 60) : [0, 0, 0]; prevCm = cm;
      const Q = TI.map((i) => pose.q[i].slice()); Q.push(pose.root.q.slice());
      if (prevQ) {
        const W = Q.map((q, k) => mul(logv(qmul(qconj(prevQ[k]), q)), 60)); // angular velocity, rad/s
        let moving = false;
        W.forEach((w, k) => { const v = len(w) / DEG, nm = k < TI.length ? BONES[TI[k]].name : 'root turn'; if (v > R.maxVel) { R.maxVel = v; R.velAt = nm + ' @' + t.toFixed(2); } if (v > 5) moving = true;
          if (v / 60 > 6) { R.pops++; if (!R.popAt) R.popAt = nm + ' @' + t.toFixed(2); }
          if (prevW.length === 2) { const j = len(add(sub(w, mul(prevW[1][k], 2)), prevW[0][k])) * 3600 / DEG; if (j > R.maxJerk) { R.maxJerk = j; R.jerkAt = nm + ' @' + t.toFixed(2); } } });
        prevW.push(W); if (prevW.length > 2) prevW.shift();
        const p = pose.root.p.slice(); prevP.push(p); if (prevP.length > 4) prevP.shift();
        const k = route ? route.k : lastK; FL.push({ w: W.map((w) => mul(w, 1 / DEG)), v: mul(sub(p, prevP[prevP.length - 2] || p), 60000), q: Q, join: k !== lastK, rep: repairOf(), g: partQ(), cm, ft: feet() }); lastK = k;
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
      const xc = xcomOf(cm, cv), o = outside([xc[0], xc[2]], hull(pts)) * 1000; // (the xcom: in a held pose the CoM; in a step, where it is going)
      if (o > 40) { if (!offT) offAt = (C ? C.ph.to + '#' + (route ? route.k : 'end') : 'hold') + ' ' + pts.length + 'pts'; offT += 1 / 60 + inT; inT = 0; if (offT > R.balanceT) { R.balanceT = offT; R.balanceAt = +t.toFixed(2); R.balPh = offAt; } } else if (offT && (inT += 1 / 60) >= 0.1) { offT = 0; inT = 0; } // (back inside for under 0.1 s does not end the stretch)
      R.balance = Math.max(R.balance, o);
      return pd;
    };
    // first the pose held still, then the run
    const base0 = frame(0, null), x0 = { foot: crossDeep('foot')[0], hand: crossDeep('hand')[0] }; run.start(); R.way = route?.plan?.way?.[0]; if (route?.plan?.times) R._w1 = route.plan.times[0][1] + route.plan.span; overLimit(true); R.limit = 0; R.limitAt = '';
    let C = route?.cur;
    for (t = 0; route && t < 40; ) { t += DT / 1000; fake = t * 1000; repairReset(); routeStep(fake); C = route?.cur || C; frame(t, route ? route.cur : C); }
    flow(R, FL); if (run.ref && R._act) refCompare(R, FL, run.ref); delete R._act; delete R._span; delete R._on; delete R._w1;
    R.time = t; for (const [s0, d] of stills) if (s0 > 0.2 && s0 + d < t - 0.35 && d > R.still) { R.still = +d.toFixed(2); R.stillAt = +s0.toFixed(2); } // a pause within the run (not at its ends)
    R.end = capDeep()[0] * 1000; R.penBase = Math.max(base0 * 1000, R.end);
    R.penExcess = Math.max(0, R.pen - R.penBase);
    for (const part of ['foot', 'hand']) R[part + 'Through'] = Math.max(0, R[part + 'X'] - Math.max(x0[part], crossDeep(part)[0]) * 1000); // a foot (a hand) through a leg, past how it rests at either end
    return R;
  }
  const ROWS0 = { fingers: state.fingers, toes: state.toes, eyes: state.eyes, mouth: state.mouth };
  function hold(key, flex) { route = null; state.flex = flex; Object.assign(state, ROWS0); if (POSES[key].rows) Object.assign(state, POSES[key].rows); state.poseName = key; pose = clonePose(built(key).pose); pose.root.p[0] = 0; pose.root.p[2] = 0; fk(); }
  window.BAL = () => { const { pts } = contacts(), H = hull(pts), cm = com(); return { n: pts.length, out: +(outside([cm[0], cm[2]], H) * 1000).toFixed(0), com: [cm[0], cm[2]].map((x) => +x.toFixed(2)), hull: H.map((p) => p.map((x) => +x.toFixed(2))) }; }; // (for a trace)
  // ---- the living figure (live, in the page). A held pose ({ kind: 'pose', pose, flex, depth, timing }) is stepped for 60 s of page
  // clock (32 s away from the defaults) at 20 frames a second, the rate an idle page draws, and measured on what is built: the breath
  // rows at live's weights, as the graphics card adds them, for the skin and for the bones. Every rate is per second, so it means the
  // same at 20 and at 60 frames a second. Natural's bands come from the recordings: in MOYO's still spans a practitioner's lower chest
  // moves 2-5 mm front to back (quartiles 2.0-4.8 mm), less on the floor; the survey's chest 1-11 mm; the shoulders are not locked to
  // the breath. Subtle's are a tenth of a full breath; Exaggerated's are recalled figures for a deep breath (the sternum 1-2 cm, the
  // lower chest 5-7 cm wider round, the belly 3-4 cm out in a deliberate belly breath), not yet re-read. In every run: no part moves
  // more than a third of its whole amount in a frame at 20 a second (fill: the shortest In or Out, 0.5 s, peaks under that); in a hold the breath does not move (hold); no moving bone point within 1 cm
  // of the skin comes more than 0.5 mm nearer it (boneThin), and none passes out through it (boneOut).
  // ({ kind: 'live' }: the motion is live's to draw, never to change: the same run with Breath and sway on and off, drawn each frame,
  // must give the same pose.q, root and contacts.)
  const BREATH_BAND = { natural: { sternum: [2, 10], sternumLying: [1, 10], belly: [4, 20], ribs: [1, 5], shoulder: [0, 1] },
    subtle: { sternum: [0.3, 2], sternumLying: [0.2, 2], belly: [0.5, 3], ribs: [0.1, 1.5], shoulder: [0, 0.5] },
    exaggerated: { sternum: [10, 25], sternumLying: [6, 25], belly: [20, 40], ribs: [6, 14], shoulder: [0, 2] },
    all: { fill: [0, 6.7], hold: [0, 1e-6], boneThin: [-Infinity, 0.5], boneOut: [0, 0], dotPx: [0, 0.5] } };
  const brPts = () => { // the lower sternum and the upper belly (the parts' points across), the lower ribs' widest move, the shoulders' skin (over the collarbones' outer ends, not the chest below)
    const F = BREATH.f, R = BREATH.row, cl = [BI['clavicle.L'], BI['clavicle.R']], sh = []; let rib = -1, rm = 0;
    for (let v = 0; v < BODY.NBODY; v++) { const r = R[v]; if (!(r >= 0)) continue; if (Math.abs(F[r * 36 + 6]) > rm) { rm = Math.abs(F[r * 36 + 6]); rib = v; }
      let wc = 0; for (let k = 0; k < 4; k++) if (cl.includes(BODY.skin_i[v * 4 + k])) wc += BODY.skin_w[v * 4 + k] / 255; if (wc > 0.3 && Math.abs(POS[v * 3]) > 0.155 && POS[v * 3 + 1] > REST[cl[0]][1] - 0.01) sh.push(v); }
    return { sternum: BREATH.across[0][0], belly: BREATH.across[2][0], rib, sh };
  };
  const brMove = (v, w) => { const r = BREATH.row[v]; if (!(r >= 0)) return [0, 0, 0]; const F = BREATH.f, o = r * 36, m = [0, 0, 0]; for (let k = 0; k < 6; k++) for (let a = 0; a < 3; a++) m[a] += w[k] * F[o + 3 * k + a] * 1000; return m; };
  /** the moving bones against the skin, in rest space (the breath is added there, and both turn with their points): each moving bone
      point's signed distance out past its nearest skin point, along that point's normal, still and with the breath at weights w; thin:
      the most a point within 1 cm comes nearer (mm); out: how many pass out through the skin */
  const boneSkin = (w) => {
    const S = SKEL; if (S.state !== 'ready' || !S.br) return { thin: NaN, out: NaN };
    const K = 0.01, key = (x, y, z) => Math.floor(x / K + 500) * 1e6 + Math.floor(y / K + 500) * 1e3 + Math.floor(z / K + 500), cell = new Map();
    for (let v = 0; v < BODY.NBODY; v++) { const k = key(POS[v * 3], POS[v * 3 + 1], POS[v * 3 + 2]); (cell.get(k) || cell.set(k, []).get(k)).push(v); }
    const F = BREATH.fAll; let thin = -Infinity, out = 0;
    for (let v = 0; v < S.NV; v++) { const r = S.br[v]; if (!(r >= 0)) continue;
      const p = [S.pos[v * 3], S.pos[v * 3 + 1], S.pos[v * 3 + 2]], db = [0, 0, 0]; for (let k = 0; k < 6; k++) for (let a = 0; a < 3; a++) db[a] += w[k] * F[r * 36 + 3 * k + a];
      let best = Infinity, s = -1;
      for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) for (let c = -2; c <= 2; c++) { const J = cell.get(key(p[0] + a * K, p[1] + b * K, p[2] + c * K)); if (J) for (const j of J) { const q = (p[0] - POS[j * 3]) ** 2 + (p[1] - POS[j * 3 + 1]) ** 2 + (p[2] - POS[j * 3 + 2]) ** 2; if (q < best) { best = q; s = j; } } }
      if (s < 0) continue; const ds = brMove(s, w).map((x) => x / 1000), n = [NRM[s * 3], NRM[s * 3 + 1], NRM[s * 3 + 2]];
      const sd0 = (p[0] - POS[s * 3]) * n[0] + (p[1] - POS[s * 3 + 1]) * n[1] + (p[2] - POS[s * 3 + 2]) * n[2], sd1 = sd0 + (db[0] - ds[0]) * n[0] + (db[1] - ds[1]) * n[1] + (db[2] - ds[2]) * n[2];
      if (sd0 > -0.01) thin = Math.max(thin, (sd1 - sd0) * 1000); if (sd1 > 0 && sd0 <= 0) out++; }
    return { thin: +thin.toFixed(2), out };
  };
  /** the cloth the breath moves, with the breath at weights w (scaled, as BREATH.w), as the graphics card draws it: its least clearance
      (mm) off other skin, as the page's push-out measures it (a skin point of the trunk or limbs nearer the cloth point than its own
      skin point, and not within 1 cm of that at rest, along its normal), least0 the same still; kept: the least, breathing, of the
      points that were 1 mm or more clear still; deepen: the most the breath deepens a contact the pose already has (a point under
      1 mm still). Infinity: no other skin that near. */
  window.CLOTH_CLEAR_AT = (w) => {
    fk(); updateDQ(); applyCorrectives(); CLOTH.poseKey = ''; CLOTH.settle = true; clothPose();
    const B = BODY, NV = B.NBODY, src = POSC || POS, srcN = POSC ? NRMC : NRM, K = 0.01, key = (x, y, z) => Math.floor(x / K + 500) * 1e6 + Math.floor(y / K + 500) * 1e3 + Math.floor(z / K + 500);
    const hp = new Set(['head', 'neck'].map((nm) => B.H.parts.indexOf(nm) + 1)), skinOK = (v) => !hp.has(B.part[v]) && !(B.H.parts[B.part[v] - 1] || '').startsWith('finger') && !BONES[B.skin_i[v * 4]].name.startsWith('toe');
    const { N, V } = CLOTH, C0 = new Float32Array(N * 3); clothPosed(C0, new Float32Array(N * 4));
    const at = (wt) => {
      const S = new Float32Array(NV * 3), SN = new Float32Array(NV * 3), n = [0, 0, 0], cell = new Map(), c = new Float64Array(N).fill(Infinity);
      for (let v = 0; v < NV; v++) { const d = [0, 0, 0]; skinVert(v, S, v * 3, n, src, srcN); breathAdd(v, d, wt); for (let a = 0; a < 3; a++) { S[v * 3 + a] += d[a]; SN[v * 3 + a] = n[a]; }
        if (skinOK(v)) { const k = key(S[v * 3], S[v * 3 + 1], S[v * 3 + 2]); (cell.get(k) || cell.set(k, []).get(k)).push(v); } }
      for (let i = 0; i < N; i++) { const own = V[i]; if (!(BREATH.row[own] >= 0)) continue; const d = [0, 0, 0]; breathAdd(own, d, wt);
        const x = C0[i * 3] + d[0], y = C0[i * 3 + 1] + d[1], z = C0[i * 3 + 2] + d[2]; let best = (x - S[own * 3]) ** 2 + (y - S[own * 3 + 1]) ** 2 + (z - S[own * 3 + 2]) ** 2, bk = -1;
        for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) { const J = cell.get(key(x + a * K, y + b * K, z + c * K)); if (J) for (const j of J) {
          const q = (x - S[j * 3]) ** 2 + (y - S[j * 3 + 1]) ** 2 + (z - S[j * 3 + 2]) ** 2; if (q >= best) continue;
          if ((POS[j * 3] - POS[own * 3]) ** 2 + (POS[j * 3 + 1] - POS[own * 3 + 1]) ** 2 + (POS[j * 3 + 2] - POS[own * 3 + 2]) ** 2 < 0.0001) continue; best = q; bk = j; } }
        if (bk >= 0) c[i] = ((x - S[bk * 3]) * SN[bk * 3] + (y - S[bk * 3 + 1]) * SN[bk * 3 + 1] + (z - S[bk * 3 + 2]) * SN[bk * 3 + 2]) * 1000; }
      return c; };
    const c1 = at(w), c0 = at([0, 0]), r = (x) => (x === Infinity ? x : +x.toFixed(2)); let least = Infinity, least0 = Infinity, kept = Infinity, deepen = 0;
    for (let i = 0; i < N; i++) { least = Math.min(least, c1[i]); least0 = Math.min(least0, c0[i]); if (c0[i] >= 1) { if (c1[i] < kept) { kept = c1[i]; window.KEPT_AT = V[i]; } } else if (c0[i] - c1[i] > deepen) { deepen = c0[i] - c1[i]; window.DEEP_AT = V[i]; } }
    return { least: r(least), least0: r(least0), kept: r(kept), deepen: r(deepen) };
  };
  /** the place dots on the trunk (chest, belly) against the skin as drawn (the depth buffer), each seen face on: how far apart, in px */
  const dotDepth = () => {
    const keep = { ...state.layers }, v0 = { yaw: view.yaw, pitch: view.pitch, zoom: view.zoom, focus: view.focus, free: view.free }; state.layers.skin = true; state.layers.clothes = false; state.layers.bones = false;
    const { gl } = GL, px = new Uint8Array(4); let worst = 0;
    for (const id of ['chest', 'belly']) {
      const w0 = ptWorld(PT[PTI[id]]), n = w0.n; view.yaw = -Math.atan2(n[0], n[2]); view.pitch = Math.atan2(n[1], Math.hypot(n[0], n[2])); view.focus = null; view.free = w0.p; view.zoom = 3;
      const T = fitTarget(); Object.assign(view, { s: T.s, cx: T.cx, cy: T.cy, cz: T.cz, fit: T }); render();
      const w = ptWorld(PT[PTI[id]]), s = project(w.p), R = view.rs, H = CV.gl.height; // (render drew the breath now; the place is where it is now)
      gl.bindFramebuffer(gl.FRAMEBUFFER, GL.fbo); gl.readBuffer(gl.COLOR_ATTACHMENT0); gl.readPixels(Math.round(s[0] * R - 0.5), Math.round(H - s[1] * R - 0.5), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      const zg = ((px[2] * 256 + px[3]) / 65535 - 0.5) * 2 * ZHALF, zc = toView(w.p)[2]; worst = Math.max(worst, Math.abs(zg - zc) * view.s);
    }
    Object.assign(state.layers, keep); Object.assign(view, v0);
    return +worst.toFixed(2);
  };
  function holdLive(j) {
    const t0 = Date.now(), depth = j.depth ?? 0, timing = j.timing || [4, 0, 5.5, 0.5], secs = j.depth == null && !j.timing ? 60 : 32;
    fake = 0; LIVE.seed = 0.5; LIVE.c = {}; state.breath = true; state.body.breathdepth = depth; state.breathTiming = timing.slice(); hold(j.pose, j.flex);
    const name = depth < -0.5 ? 'subtle' : depth > 0.5 ? 'exaggerated' : 'natural', P = brPts();
    const R = { label: `${j.pose} held, breathing` + (name !== 'natural' || j.timing ? ` (${name}${j.timing ? ', ' + timing.join(' / ') + ' s' : ''})` : ''), sternum: [1e9, -1e9], belly: [1e9, -1e9], ribs: [1e9, -1e9], shoulder: 0, fill: 0, hold: 0 };
    let prev = null, peak = -1, peakT = 0; const top = [0, 0, 0], step = [0, 0, 0];
    for (let k = 0; k <= secs * 20; k++) { const t = k * 0.05; fake = t * 1000; const m = live(pose, t).morph, a = BREATH_PARTS.map((n) => m[n]), ph = LIVE.c.ph; liveMorph(m); const ws = BREATH.w;
      for (const [key, v, f] of [['sternum', P.sternum, (d) => d[2]], ['belly', P.belly, (d) => d[2]], ['ribs', P.rib, (d) => Math.abs(d[0])]]) { const x = f(brMove(v, ws)); R[key][0] = Math.min(R[key][0], x); R[key][1] = Math.max(R[key][1], x); }
      for (const v of P.sh) R.shoulder = Math.max(R.shoulder, Math.hypot(...brMove(v, ws)));
      a.forEach((x, i) => { top[i] = Math.max(top[i], x); });
      if (prev) { a.forEach((x, i) => { step[i] = Math.max(step[i], Math.abs(x - prev.a[i]) / 0.05); }); if ((ph === 1 || ph === 3) && prev.ph === ph) R.hold = Math.max(R.hold, ...a.map((x, i) => Math.abs(x - prev.a[i]))); }
      prev = { a, ph }; if (a[0] > peak) { peak = a[0]; peakT = t; } }
    for (const key of ['sternum', 'belly', 'ribs']) R[key] = +(R[key][1] - R[key][0]).toFixed(2);
    R.fill = +Math.max(...step.map((x, i) => x / Math.max(top[i], 1e-9))).toFixed(3); // (each part's fastest change a second, over the most it reaches)
    R.shoulder = +R.shoulder.toFixed(2); R.hold = +R.hold.toFixed(9);
    fake = peakT * 1000; LIVE.c = {}; liveMorph(live(pose, peakT).morph); const ws = BREATH.w.slice(); // (the clock starts again: live at the peak)
    { const c = CLOTH_CLEAR_AT(ws); R.clear = c.least; R.clear0 = c.least0; R.kept = c.kept; R.deepen = c.deepen; } R.dotPx = dotDepth();
    { const b = boneSkin(ws); R.boneThin = b.thin; R.boneOut = b.out; }
    const lying = Math.abs(qrot(qmul(pose.root.q, pose.q[0]), [0, 1, 0])[1]) < 0.5, Bd = BREATH_BAND[name], B = { ...BREATH_BAND.all, ...Bd, sternum: lying ? Bd.sternumLying : Bd.sternum, kept: [CLOTH_CLEAR * 1000 - 0.5, Infinity], deepen: [0, 0.5] }; // (where the pose already has a contact, still, the breath may deepen it by no more than the same 0.5 mm)
    R.over = ['sternum', 'belly', 'ribs', 'shoulder', 'fill', 'hold', 'kept', 'deepen', 'dotPx', 'boneThin', 'boneOut'].filter((k) => !(R[k] >= B[k][0] && R[k] <= B[k][1]));
    state.body.breathdepth = 0; state.breathTiming = [4, 0, 5.5, 0.5]; LIVE.c = {};
    R.time = (Date.now() - t0) / 1000; return R;
  }
  function liveSame() {
    const t0 = Date.now(), run = (on) => {
      fake = 0; LIVE.seed = 0.5; let h = 2166136261; const f = new Float32Array(1), u = new Uint32Array(f.buffer);
      const mix = (a) => { for (const x of a) { f[0] = x; h = Math.imul(h ^ u[0], 16777619); } }, snap = () => { for (const q of pose.q) mix(q); mix(pose.root.p); mix(pose.root.q); for (const p of contacts().pts) mix(p); };
      state.breath = on; hold('standing', 'typical'); selectPose('dog');
      for (let t = 0; route && t < 40; ) { t += DT / 1000; fake = t * 1000; routeStep(fake); render(); snap(); }
      hold('standing', 'typical'); for (let k = 0; k < 400; k++) { fake += 50; render(); snap(); }
      return h >>> 0; };
    const a = run(true), b = run(false); state.breath = true;
    return { label: 'Breath and sway on and off: standing → dog, then Standing held 20 s', same: a === b, time: (Date.now() - t0) / 1000 };
  }
  window.BALANCE = { com, xcomOf, contacts, hull, outside }; // (for tracing one run's balance: TRACE with these)
  window.AUDIT = (jobs) => jobs.map((j) => {
    fake = 0;
    const m0 = HOLD_MISS.length;
    if (j.kind === 'pose') return Object.assign(holdLive(j), j);
    if (j.kind === 'live') return Object.assign(liveSame(), j);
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
