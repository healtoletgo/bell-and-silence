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

  function measure(run, label) {
    const R = { label, frames: 0, time: 0, maxVel: 0, velAt: '', maxJerk: 0, jerkAt: '', pops: 0, popAt: '', slip: 0, slipAt: '', floor: 0, pen: 0, penAt: '', penBase: 0,
      limit: 0, limitAt: '', footX: 0, footXAt: '', handX: 0, handXAt: '', flip: 0, flipAt: '', still: 0, stillAt: 0, balance: 0, balanceT: 0, balanceAt: 0, rootJerk: 0, end: 0 };
    let prevQ = null, prevW = [], prevP = [], prevN = {}, stillT = 0, offT = 0, offAt = '', t = 0; const stills = [];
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
        if (prevP.length === 4) { const j = len(add(sub(sub(prevP[3], mul(prevP[2], 3)), mul(prevP[0], 1)), mul(prevP[1], 3))) * 216000 * 1000; R.rootJerk = Math.max(R.rootJerk, j); } // mm/s^3
        if (len(sub(p, prevP[prevP.length - 2] || p)) * 60 > 0.01) moving = true;
        if (!moving) stillT += 1 / 60; else { if (stillT > 0.1) stills.push([t - stillT, stillT]); stillT = 0; }
      }
      prevQ = Q;
      for (const c of LIMBS) { const n = bendN(c); if (n && prevN[c]) { const a = Math.acos(clamp(dot(n, prevN[c]), -1, 1)) / DEG; if (a > R.flip) { R.flip = a; R.flipAt = c + ' @' + t.toFixed(2); } } if (n) prevN[c] = n; }
      const { pts, low } = contacts(); R.floor = Math.max(R.floor, -low * 1000);
      const [pd, pp] = capDeep(); if (pd * 1000 > R.pen) { R.pen = pd * 1000; R.penAt = pp + ' @' + t.toFixed(2); }
      for (const part of ['foot', 'hand']) { const [xd, xp] = crossDeep(part); if (xd * 1000 > R[part + 'X']) { R[part + 'X'] = xd * 1000; R[part + 'XAt'] = xp + ' @' + t.toFixed(2); } }
      const [lv, ln] = overLimit(); if (lv > R.limit) { R.limit = lv; R.limitAt = ln + ' @' + t.toFixed(2); }
      if (C) for (const c of LIMBS) if (C.mode[c] === 'pin') { const e = WP[CHAINS[c].end], a = C.eA[c].p, s = Math.hypot(e[0] - a[0], e[2] - a[2]) * 1000; if (s > R.slip) { R.slip = s; R.slipAt = c + ' @' + t.toFixed(2); } }
      const cm = com(), o = outside([cm[0], cm[2]], hull(pts)) * 1000;
      if (o > 40) { if (!offT) offAt = (C ? C.ph.to + '#' + (route ? route.k : 'end') : 'hold') + ' ' + pts.length + 'pts'; offT += 1 / 60; if (offT > R.balanceT) { R.balanceT = offT; R.balanceAt = +t.toFixed(2); R.balPh = offAt; } } else offT = 0;
      R.balance = Math.max(R.balance, o);
      return pd;
    };
    // first the pose held still, then the run
    const base0 = frame(0, null), x0 = { foot: crossDeep('foot')[0], hand: crossDeep('hand')[0] }; run.start(); overLimit(true); R.limit = 0; R.limitAt = '';
    let C = route?.cur;
    for (t = 0; route && t < 40; ) { t += DT / 1000; fake = t * 1000; routeStep(fake); C = route?.cur || C; frame(t, route ? route.cur : C); }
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
    if (j.kind === 'route') { hold(j.from, j.flex); const R = measure({ start: () => { selectPose(j.to); } }, `${j.from} → ${j.to} @${j.flex}`); R.path = route === null ? (planRoute(j.from, j.to) || planRoute(j.from, j.to, true) || []).map((e) => e[1]).join(' > ') : ''; R.holdMiss = HOLD_MISS.slice(m0); return Object.assign(R, j); }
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
