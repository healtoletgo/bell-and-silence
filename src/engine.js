// Bellsynth engine: bells, compile, render. No DOM, no Web Audio.
// Runs in the page, in the render Worker and under node (tests).
(function (root) {
  'use strict';

  const LN1000 = Math.log(1000);
  const SCHEMA_VERSION = 1;
  const MAX_MODES = 512;

  // ---------- damping ----------
  const gammaFromT60 = (t60) => LN1000 / t60;
  const t60FromGamma = (g) => LN1000 / g;

  // ---------- complex ----------
  const cx = (re, im) => ({ re, im });
  const cxPolar = (mag, ph) => ({ re: mag * Math.cos(ph), im: mag * Math.sin(ph) });
  const cxMag = (c) => Math.hypot(c.re, c.im);
  const cxPhase = (c) => Math.atan2(c.im, c.re);
  const cxScale = (c, k) => ({ re: c.re * k, im: c.im * k });
  const cxMul = (a, b) => ({ re: a.re * b.re - a.im * b.im, im: a.re * b.im + a.im * b.re });
  const dbToLin = (db) => Math.pow(10, db / 20);
  const linToDb = (x) => 20 * Math.log10(Math.max(x, 1e-12));

  // ---------- seeded random ----------
  function hashString(str) {
    let h1 = 0xdeadbeef ^ str.length, h2 = 0x41c6ce57 ^ str.length;
    for (let i = 0; i < str.length; i++) {
      const ch = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (h1 >>> 0) ^ (h2 & 0x1fffff) * 4294967296 >>> 0;
  }
  function rng(seed) {
    let a = hashString(String(seed)) >>> 0;
    const next = () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    next.signed = () => next() * 2 - 1;
    // approximately normal, bounded to [-3, 3]
    next.normal = () => (next() + next() + next() + next() - 2) * Math.sqrt(3);
    return next;
  }

  // ---------- validation (spec 7.2) ----------
  function validateBell(bell) {
    const errors = [];
    const fin = (x) => typeof x === 'number' && Number.isFinite(x);
    if (!bell || typeof bell !== 'object') return ['bell is not an object'];
    if (bell.schemaVersion !== SCHEMA_VERSION) errors.push(`unsupported schemaVersion ${bell.schemaVersion}`);
    const sem = bell.semantics;
    if (!sem || (sem.kind !== 'impulse-response' && sem.kind !== 'strike-response')) errors.push('semantics.kind must be impulse-response or strike-response');
    if (!Number.isInteger(bell.channelCount) || bell.channelCount < 1 || bell.channelCount > 2) errors.push('channelCount must be 1 or 2');
    if (!Array.isArray(bell.modes)) errors.push('modes must be an array');
    else {
      if (bell.modes.length > MAX_MODES) errors.push(`too many modes (${bell.modes.length} > ${MAX_MODES})`);
      const ids = new Set();
      bell.modes.forEach((m, i) => {
        const at = `mode ${m && m.id || i}`;
        if (!m || typeof m.id !== 'string') errors.push(`${at}: id must be a string`);
        else if (ids.has(m.id)) errors.push(`${at}: duplicate id`); else ids.add(m.id);
        if (!fin(m.frequencyHz) || m.frequencyHz <= 0) errors.push(`${at}: frequency must be finite and > 0`);
        if (!fin(m.decayT60Seconds) || m.decayT60Seconds <= 0) errors.push(`${at}: T60 must be finite and > 0`);
        if (!Array.isArray(m.channelCoefficients) || m.channelCoefficients.length !== bell.channelCount) errors.push(`${at}: needs ${bell.channelCount} channel coefficients`);
        else m.channelCoefficients.forEach((c) => { if (!c || !fin(c.re) || !fin(c.im)) errors.push(`${at}: coefficient not finite`); });
        if (m.trajectory) errors.push(`${at}: trajectories are not supported in this version`);
      });
    }
    if (bell.residual) {
      const r = bell.residual;
      if (r.kind !== 'filtered-noise') errors.push(`unsupported residual kind ${r.kind}`);
      else if (!fin(r.durationSeconds) || r.durationSeconds <= 0 || !fin(r.gain)) errors.push('residual duration/gain invalid');
    }
    return errors;
  }

  // ---------- mallet (spec 10 StrikeDescription) ----------
  // Pulse shape is sin^p(pi t / T); p=1 half-sine, p=2 raised cosine. Sample-centred,
  // normalised so the samples sum to the mallet's linear strength.
  function malletPulse(mallet, sampleRate) {
    const strength = dbToLin(mallet.strengthDb);
    const T = mallet.contactDurationSeconds;
    const N = Math.round(T * sampleRate);
    if (!(N > 1)) return Float64Array.of(strength);
    const p = mallet.shapeExponent || 1;
    const x = new Float64Array(N);
    let sum = 0;
    for (let n = 0; n < N; n++) { x[n] = Math.pow(Math.sin(Math.PI * (n + 0.5) / N), p); sum += x[n]; }
    for (let n = 0; n < N; n++) x[n] = x[n] / sum * strength;
    return x;
  }

  // ---------- shaping: bell characteristics ----------
  // null always means "as the bell is built". pitch, ring, highsRing, brightness, shimmer and
  // shimmerDepth are absolute targets; the others are relative amounts. Baselines are measured
  // once from the bell's own modes; a target is exact while the relative amounts are null.
  // highsRing null keeps the decay shape, so it follows ring.
  const DEFAULT_SHAPING = Object.freeze({
    pitch: null,          // target strike note, Hz
    ring: null,           // target T60 of the strike note's group, s
    highsRing: null,      // target T60 two octaves above the strike note, s
    brightness: null,     // target level slope across the partials, dB per octave
    fullness: null,       // -1..0.9: weak partials pulled toward the strongest
    shimmer: null,        // target beat rate of the lowest beating group, Hz
    shimmerDepth: null,   // target beat depth of that group, 0..1
    imperfection: null,   // seeded detune per group, cents (3 sigma)
    width: null,          // stereo spread relative to the bell, 1 = as built
    clack: null,          // strike noise relative to the bell, dB (-60 = off)
    room: 'dry',          // dry | small | hall | temple
    roomAmount: 0.35,
  });

  // A bell's characteristics, measured from its modes. Never stored beside them.
  function measure(bell) {
    const mags = bell.modes.map((m) => m.channelCoefficients.reduce((a, c) => a + cxMag(c), 0) / m.channelCoefficients.length);
    const groups = [];
    for (const idx of groupsOf(bell.modes).values()) {
      const f = idx.reduce((a, i) => a + bell.modes[i].frequencyHz, 0) / idx.length;
      const t60 = idx.reduce((a, i) => a + bell.modes[i].decayT60Seconds, 0) / idx.length;
      const mag = idx.reduce((a, i) => a + mags[i], 0);
      const members = idx.map((i) => ({ f: bell.modes[i].frequencyHz, mag: mags[i] })).sort((x, y) => y.mag - x.mag);
      groups.push({ f, t60, level: linToDb(mag), members });
    }
    groups.sort((x, y) => x.f - y.f);
    const strongest = groups.reduce((a, g) => (g.level > a.level ? g : a), groups[0]);
    const anchor = bell.metadata.anchorFrequencyHz || strongest.f;
    const home = groups.reduce((a, g) => (Math.abs(Math.log(g.f / anchor)) < Math.abs(Math.log(a.f / anchor)) ? g : a), groups[0]);
    const fit = (ys) => { // least-squares slope of y against octaves above the anchor
      const xs = groups.map((g) => Math.log2(g.f / anchor));
      const mx = xs.reduce((a, x) => a + x, 0) / xs.length, my = ys.reduce((a, y) => a + y, 0) / ys.length;
      let num = 0, den = 0;
      xs.forEach((x, i) => { num += (x - mx) * (ys[i] - my); den += (x - mx) * (x - mx); });
      return den > 1e-9 ? num / den : null;
    };
    const slopeT = groups.length > 1 ? fit(groups.map((g) => Math.log2(g.t60))) : null;
    const alpha = slopeT == null ? 0 : -slopeT / 1;   // T60 ∝ (f/anchor)^-alpha
    const beating = groups.find((g) => g.members.length > 1);
    let shimmer = null, shimmerDepth = null;
    if (beating) {
      const fs = beating.members.map((m) => m.f);
      shimmer = Math.max(...fs) - Math.min(...fs);
      if (!(shimmer > 0)) shimmer = null;
      const r = beating.members[1].mag / beating.members[0].mag;
      shimmerDepth = 2 * r / (1 + r);
    }
    return {
      anchor, groupCount: groups.length,
      ring: home.t60,
      alpha,
      highsRing: slopeT == null ? null : home.t60 * Math.pow(4, -alpha),
      brightness: groups.length > 1 ? fit(groups.map((g) => g.level)) : null,
      shimmer, shimmerDepth,
    };
  }
  const depthToRatio = (d) => Math.min(1, Math.max(1e-4, d / (2 - d)));

  const DEFAULT_AUDITION = Object.freeze({ muted: [], solo: [], ablate: [] });
  // ablate words: splitting, upper, residual, room, excitation, stereo

  function groupsOf(modes) {
    const groups = new Map();
    modes.forEach((m, i) => {
      const g = m.group || (m.metadata && m.metadata.groupId) || m.id;  // compile's working modes carry .group
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g).push(i);
    });
    return groups;
  }

  // ---------- compile (spec 14.2: fixed order) ----------
  // patch = {bell, shaping, mallet}; mallet is null for strike-response bells. Returns a plan:
  // flat arrays the renderer reads. Each step reads a target and the bell's measured baseline.
  function compile(patch, sampleRate, audition = DEFAULT_AUDITION) {
    const bell = patch.bell;
    const errors = validateBell(bell);
    if (errors.length) throw new Error('Invalid bell: ' + errors.join('; '));
    const s = {};
    for (const key of Object.keys(DEFAULT_SHAPING)) s[key] = patch.shaping && patch.shaping[key] != null ? patch.shaping[key] : DEFAULT_SHAPING[key];
    const ablate = new Set(audition.ablate || []);
    const base = measure(bell);
    const seed = bell.metadata.instrumentSeed || bell.id;
    const warnings = [];

    // working copy: plain numbers only
    let modes = bell.modes.map((m) => ({
      id: m.id,
      f: m.frequencyHz,
      t60: m.decayT60Seconds,
      c: m.channelCoefficients.map((c) => ({ re: c.re, im: c.im })),
      group: (m.metadata && m.metadata.groupId) || m.id,
      origin: (m.metadata && m.metadata.origin) || 'generated',
      label: (m.metadata && m.metadata.label) || '',
    }));

    // 1. imperfection: seeded detune, one offset per group (keeps beating intact)
    if (s.imperfection) {
      const byGroup = new Map();
      for (const m of modes) {
        if (!byGroup.has(m.group)) byGroup.set(m.group, rng(seed + '/irregularity/' + m.group).normal() / 3);
        m.f *= Math.pow(2, byGroup.get(m.group) * s.imperfection / 1200);
      }
    }

    // 2. pitch: retune only; decay is a separate characteristic
    const k = s.pitch ? s.pitch / base.anchor : 1;
    const anchor = base.anchor * k;
    for (const m of modes) m.f *= k;

    // 3. shimmer: scale the offsets inside every group about its centre
    const rate = ablate.has('splitting') ? 0 : s.shimmer != null && base.shimmer > 0 ? s.shimmer / base.shimmer : 1;
    const groups = groupsOf(modes);
    for (const idx of groups.values()) {
      if (idx.length < 2) continue;
      const centre = idx.reduce((a, i) => a + modes[i].f, 0) / idx.length;
      for (const i of idx) modes[i].f = centre + (modes[i].f - centre) * rate;
    }
    if (ablate.has('splitting')) {
      // members collapse onto one frequency: keep one per group carrying the summed coefficients
      const merged = [];
      for (const idx of groups.values()) {
        const first = modes[idx[0]];
        for (const i of idx.slice(1)) first.c = first.c.map((c, ch) => ({ re: c.re + modes[i].c[ch].re, im: c.im + modes[i].c[ch].im }));
        merged.push(first);
      }
      modes = merged;
    }

    // 4. levels: fullness, then brightness, then shimmer depth (all in dB on the coefficient)
    const magDb = modes.map((m) => linToDb(m.c.reduce((a, c) => a + cxMag(c), 0) / m.c.length));
    const gainDb = modes.map(() => 0);
    if (s.fullness) {
      const top = Math.max(...magDb);
      modes.forEach((m, i) => { gainDb[i] += (top - magDb[i]) * s.fullness; });
    }
    if (s.brightness != null && base.brightness != null) {
      const tilt = s.brightness - base.brightness;
      modes.forEach((m, i) => { gainDb[i] += tilt * Math.log2(m.f / anchor); });
    }
    if (s.shimmerDepth != null && base.shimmerDepth > 0) {
      const g = linToDb(depthToRatio(s.shimmerDepth) / depthToRatio(base.shimmerDepth));
      for (const idx of groupsOf(modes).values()) {
        if (idx.length < 2) continue;
        const primary = idx.reduce((b, i) => (magDb[i] > magDb[b] ? i : b), idx[0]);
        const cap = magDb[primary] + gainDb[primary];
        for (const i of idx) if (i !== primary) gainDb[i] = Math.min(cap - magDb[i], gainDb[i] + g);
      }
    }
    modes.forEach((m, i) => { const g = dbToLin(gainDb[i]); m.c = m.c.map((c) => cxScale(c, g)); });

    // 5. ring and highs ring
    const ringK = s.ring ? s.ring / base.ring : 1;
    const ringNow = base.ring * ringK;
    let dAlpha = 0;
    if (s.highsRing && base.highsRing != null) dAlpha = Math.log(ringNow / s.highsRing) / Math.log(4) - base.alpha;
    for (const m of modes) m.t60 *= ringK * Math.pow(m.f / anchor, -dAlpha);

    // 6. mallet: impulse-response bells take the pulse; strike-response bells already carry
    // their strike, so they reproduce directly (s0 = 1) and a mallet is never applied twice.
    let pulse;
    const impulse = bell.semantics.kind === 'impulse-response';
    if (impulse && !patch.mallet) throw new Error('An impulse-response bell needs a mallet');
    if (!impulse && patch.mallet) warnings.push('This bell is a recorded strike; the mallet is ignored');
    if (impulse) {
      pulse = ablate.has('excitation')
        ? Float64Array.of(dbToLin(patch.mallet.strengthDb))
        : malletPulse(patch.mallet, sampleRate);
    } else {
      pulse = Float64Array.of(1);
    }

    // 7. stereo width (mid/side on the coefficients)
    const channels = bell.channelCount;
    if (channels === 2) {
      const w = ablate.has('stereo') ? 0 : s.width == null ? 1 : s.width;
      for (const m of modes) {
        const [L, R] = m.c;
        const mid = { re: (L.re + R.re) / 2, im: (L.im + R.im) / 2 };
        const side = { re: (L.re - R.re) / 2 * w, im: (L.im - R.im) / 2 * w };
        m.c = [{ re: mid.re + side.re, im: mid.im + side.im }, { re: mid.re - side.re, im: mid.im - side.im }];
      }
    }

    // audition: mute, solo, upper-mode ablation
    const muted = new Set(audition.muted || []);
    const solo = new Set(audition.solo || []);
    modes = modes.filter((m) => !muted.has(m.id) && (solo.size === 0 || solo.has(m.id)));
    if (ablate.has('upper')) modes = modes.filter((m) => m.f <= anchor * 2.2);

    // 8. bandwidth
    const limit = 0.475 * sampleRate;
    const dropped = modes.filter((m) => m.f >= limit);
    if (dropped.length) warnings.push(`${dropped.length} mode${dropped.length > 1 ? 's' : ''} above ${Math.round(limit)} Hz left out at ${sampleRate} Hz`);
    modes = modes.filter((m) => m.f < limit && m.t60 > 0 && Number.isFinite(m.t60));

    // 9. arrays
    const M = modes.length;
    const plan = {
      sampleRate, channels, modeCount: M,
      ids: modes.map((m) => m.id),
      groups: modes.map((m) => m.group),
      origins: modes.map((m) => m.origin),
      freq: new Float64Array(M), t60: new Float64Array(M),
      poleRe: new Float64Array(M), poleIm: new Float64Array(M), radius: new Float64Array(M),
      gain: [new Float64Array(M), new Float64Array(M), new Float64Array(M), new Float64Array(M)], // Lre, Lim, Rre, Rim
      effMag: new Float64Array(M),  // amplitude after the strike, referenced to t = 0 (mid)
      endSample: new Float64Array(M),
      pulse,
      anchor,
      residual: null,
      warnings,
      semantics: bell.semantics.kind,
    };
    let peakBound = 0;
    modes.forEach((m, i) => {
      const g = gammaFromT60(m.t60);
      const r = Math.exp(-g / sampleRate);
      const th = 2 * Math.PI * m.f / sampleRate;
      plan.freq[i] = m.f; plan.t60[i] = m.t60; plan.radius[i] = r;
      plan.poleRe[i] = r * Math.cos(th); plan.poleIm[i] = r * Math.sin(th);
      const L = m.c[0], R = m.c[channels === 2 ? 1 : 0];
      plan.gain[0][i] = L.re; plan.gain[1][i] = L.im; plan.gain[2][i] = R.re; plan.gain[3][i] = R.im;
      // effective initial state E = sum x_k p^-k, so s_n = p^n E once the pulse is over
      let er = 0, ei = 0;
      const inv = 1 / r;
      for (let n = 0; n < pulse.length; n++) {
        const mag = Math.pow(inv, n), a = -th * n;
        er += pulse[n] * mag * Math.cos(a); ei += pulse[n] * mag * Math.sin(a);
      }
      const cmag = Math.max(cxMag(L), cxMag(R));
      plan.effMag[i] = cmag * Math.hypot(er, ei);
      peakBound += plan.effMag[i];
    });

    // residual (spec 16): seeded filtered noise
    const clack = s.clack == null ? 0 : s.clack;
    if (bell.residual && !ablate.has('residual') && clack > -60) {
      const level = impulse ? dbToLin(patch.mallet.strengthDb) : 1;
      plan.residual = renderResidual(bell.residual, sampleRate, channels, dbToLin(clack) * level, 1);
    }

    // duration (spec 18): conservative per-mode bound, threshold relative to peak bound
    const thresholdDb = patch.render && patch.render.tailThresholdDb || -90;
    const perMode = peakBound * dbToLin(thresholdDb) / Math.max(1, M);
    let end = pulse.length + (plan.residual ? plan.residual[0].length : 0);
    for (let i = 0; i < M; i++) {
      const a = plan.effMag[i];
      const n = a > perMode ? pulse.length + Math.log(perMode / a) / Math.log(plan.radius[i]) : pulse.length;
      plan.endSample[i] = Math.ceil(n);
      end = Math.max(end, plan.endSample[i]);
    }
    const maxSeconds = patch.render && patch.render.maxSeconds || 180;
    const maxSamples = Math.round(maxSeconds * sampleRate);
    plan.truncated = end > maxSamples;
    if (plan.truncated) warnings.push(`Tail cut at the ${maxSeconds} s limit before reaching ${thresholdDb} dB`);
    plan.length = Math.min(end, maxSamples) + Math.round(0.02 * sampleRate);
    plan.peakBound = peakBound;
    // rms estimate at t=0 for loudness matching: sqrt(sum a^2 / 2)
    plan.rmsEstimate = Math.sqrt(plan.effMag.reduce((a, x) => a + x * x, 0) / 2);
    return plan;
  }

  function biquadBandpass(f0, q, fs) {
    const w = 2 * Math.PI * Math.min(f0, fs * 0.45) / fs, alpha = Math.sin(w) / (2 * q);
    const a0 = 1 + alpha;
    return { b0: alpha / a0, b1: 0, b2: -alpha / a0, a1: -2 * Math.cos(w) / a0, a2: (1 - alpha) / a0 };
  }
  function renderResidual(res, fs, channels, gain, freqScale) {
    const N = Math.max(1, Math.round(res.durationSeconds / freqScale * fs));
    const out = [];
    const rnd = rng(res.seed);
    const common = new Float64Array(N);
    for (let n = 0; n < N; n++) common[n] = rnd.signed();
    const att = Math.max(1, res.envelope.attackSeconds / freqScale * fs);
    const dec = gammaFromT60(res.envelope.decayT60Seconds / freqScale) / fs;
    for (let ch = 0; ch < channels; ch++) {
      const own = rng(res.seed + '/ch' + ch);
      const bq = biquadBandpass(res.filter.frequencyHz * freqScale, res.filter.q || 0.7, fs);
      let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
      const y = new Float32Array(N);
      for (let n = 0; n < N; n++) {
        const x = 0.8 * common[n] + 0.2 * own.signed();
        const v = bq.b0 * x + bq.b1 * x1 + bq.b2 * x2 - bq.a1 * y1 - bq.a2 * y2;
        x2 = x1; x1 = x; y2 = y1; y1 = v;
        const env = (n < att ? 0.5 - 0.5 * Math.cos(Math.PI * n / att) : 1) * Math.exp(-dec * n);
        const fade = n > N - 64 ? (N - n) / 64 : 1;
        y[n] = v * env * fade * res.gain * gain;
      }
      out.push(y);
    }
    return out;
  }

  // ---------- renderers ----------
  // Reference (spec 8.1): analytical, impulse at t=0 scaled by the pulse sum. Tests only.
  function renderReference(plan, length) {
    const fs = plan.sampleRate;
    const out = [new Float64Array(length), new Float64Array(length)];
    for (let i = 0; i < plan.modeCount; i++) {
      const g = gammaFromT60(plan.t60[i]), w = 2 * Math.PI * plan.freq[i];
      for (let n = 0; n < length; n++) {
        const t = n / fs, e = Math.exp(-g * t), a = w * t, c = Math.cos(a), sn = Math.sin(a);
        out[0][n] += e * (plan.gain[0][i] * c - plan.gain[1][i] * sn);
        out[1][n] += e * (plan.gain[2][i] * c - plan.gain[3][i] * sn);
      }
    }
    return out;
  }

  // Production renderer (spec 8.2-8.5): one complex state per mode shared by both channels,
  // excitation injected into the real part, y = Re(c * s). Renders block by block.
  function createRenderer(plan) {
    const M = plan.modeCount;
    const sr = new Float64Array(M), si = new Float64Array(M);
    const { poleRe, poleIm, endSample, pulse } = plan;
    const [gLr, gLi, gRr, gRi] = plan.gain;
    const P = pulse.length;
    let pos = 0;
    return {
      get position() { return pos; },
      get done() { return pos >= plan.length; },
      // fills L, R (Float32Array or Float64Array) with the next L.length samples
      next(L, R) {
        const B = Math.min(L.length, plan.length - pos);
        L.fill(0); if (R) R.fill(0);
        const end = pos + B;
        for (let i = 0; i < M; i++) {
          const stop = Math.min(end, endSample[i]);
          if (stop <= pos) continue;
          let a = sr[i], b = si[i];
          const pr = poleRe[i], pi = poleIm[i], lr = gLr[i], li = gLi[i], rr = gRr[i], ri = gRi[i];
          let n = pos;
          for (; n < stop && n < P; n++) {
            const na = a * pr - b * pi + pulse[n];
            b = a * pi + b * pr; a = na;
            L[n - pos] += lr * a - li * b;
            if (R) R[n - pos] += rr * a - ri * b;
          }
          if (R) {
            for (; n < stop; n++) {
              const na = a * pr - b * pi;
              b = a * pi + b * pr; a = na;
              L[n - pos] += lr * a - li * b;
              R[n - pos] += rr * a - ri * b;
            }
          } else {
            for (; n < stop; n++) {
              const na = a * pr - b * pi;
              b = a * pi + b * pr; a = na;
              L[n - pos] += lr * a - li * b;
            }
          }
          sr[i] = a; si[i] = b;
        }
        if (plan.residual) {
          const rl = plan.residual[0], rrz = plan.residual[1] || plan.residual[0];
          for (let n = pos; n < end && n < rl.length; n++) { L[n - pos] += rl[n]; if (R) R[n - pos] += rrz[n]; }
        }
        // final fade over the last 20 ms
        const fadeLen = Math.round(0.02 * plan.sampleRate), fadeStart = plan.length - fadeLen;
        for (let n = Math.max(pos, fadeStart); n < end; n++) {
          const g = 0.5 + 0.5 * Math.cos(Math.PI * (n - fadeStart) / fadeLen);
          L[n - pos] *= g; if (R) R[n - pos] *= g;
        }
        pos = end;
        return B;
      },
      // magnitude of the complex state: a bound on future amplitude (spec 8.7)
      stateMagnitude(i) { return Math.hypot(sr[i], si[i]); },
    };
  }

  function renderAll(plan) {
    const L = new Float32Array(plan.length), R = plan.channels === 2 ? new Float32Array(plan.length) : null;
    const r = createRenderer(plan);
    const BL = 8192;
    const bl = new Float32Array(BL), br = new Float32Array(BL);
    while (!r.done) {
      const at = r.position, n = r.next(bl, R ? br : null);
      L.set(bl.subarray(0, n), at); if (R) R.set(br.subarray(0, n), at);
    }
    return R ? [L, R] : [L];
  }

  // ---------- generation (spec 12) ----------
  // A template is written in the same characteristic words as shaping, plus the partial
  // table (the expert layer): ratios to the strike note, levels in dB, and beats.
  //   pitch        strike note, Hz
  //   partials     [ratio, levelDb, beat] per group; beat is Hz (a doublet), [offsets] or 0
  //   ring         T60 of the strike note, s
  //   highsRing    T60 two octaves up, s
  //   shimmerDepth how deep each group beats, 0..1 (second member against the first)
  //   imperfection detune of each group, cents (3 sigma)
  //   width        stereo spread, 1 = moderate
  //   clack        the strike-noise residual (filtered noise)
  // The generator returns an explicit bell; it never renders.
  function generateBell(t) {
    const rnd = rng(t.seed);
    const modes = [];
    const spread = 0.25 * (t.width == null ? 1 : t.width);
    const alpha = Math.log(t.ring / t.highsRing) / Math.log(4);
    const memberDropDb = -linToDb(depthToRatio(t.shimmerDepth == null ? 0.914 : t.shimmerDepth));
    const sigma = (t.imperfection == null ? 6 : t.imperfection) / 3;
    t.partials.forEach(([ratio, levelDb, beat, label], k) => {
      const groupId = 'g' + (k + 1);
      const centre = t.pitch * ratio * Math.pow(2, rnd.normal() * sigma / 1200);
      const t60 = t.ring * Math.pow(ratio, -alpha);
      const offsets = Array.isArray(beat) ? beat : beat ? [-beat / 2, beat / 2] : [0];
      const pan = rnd.signed() * spread;                 // group radiates slightly to one side
      offsets.forEach((off, j) => {
        const memberDb = levelDb + (j === 0 ? 0 : -memberDropDb + rnd.signed());
        const mag = dbToLin(memberDb);
        // doublet members are near-orthogonal spatial modes: they lean to opposite sides
        const lean = offsets.length > 1 ? (j % 2 ? -1 : 1) * spread * 0.6 : 0;
        const p = Math.max(-0.95, Math.min(0.95, pan + lean));
        const phase = -Math.PI / 2 + rnd.signed() * 0.15;  // sine-like onset, coherent
        const dphi = rnd.signed() * 0.25 * spread;
        modes.push({
          id: `m${k + 1}${offsets.length > 1 ? String.fromCharCode(97 + j) : ''}`,
          frequencyHz: centre + off,
          decayT60Seconds: t60 * (1 + rnd.signed() * 0.08),
          channelCoefficients: [cxPolar(mag * Math.sqrt(1 - p), phase + dphi), cxPolar(mag * Math.sqrt(1 + p), phase - dphi)],
          metadata: { groupId, origin: 'generated', label },
        });
      });
    });
    // fixed level: every bell sums to 0.5 at the strike; loudness lives in the mallet's force
    const sum = modes.reduce((a, m) => a + (cxMag(m.channelCoefficients[0]) + cxMag(m.channelCoefficients[1])) / 2, 0);
    for (const m of modes) m.channelCoefficients = m.channelCoefficients.map((c) => cxScale(c, 0.5 / sum));
    return {
      schemaVersion: SCHEMA_VERSION,
      id: t.id, name: t.name,
      semantics: { kind: 'impulse-response', excitationConvention: 'unit-discrete-impulse' },
      channelCount: 2,
      modes,
      residual: t.clack ? Object.assign({ kind: 'filtered-noise', seed: t.seed + '/residual' }, t.clack) : undefined,
      metadata: {
        family: t.family, anchorFrequencyHz: t.pitch, instrumentSeed: t.seed,
        source: { kind: 'procedural', author: 'Bellsynth', license: 'Peer Production License' },
        acousticEnvironment: 'dry',
        notes: t.notes,
      },
    };
  }

  // Vary (spec 23.11): a related bell, a seeded perturbation of an existing one.
  function varyBell(bell, seed, amount = 1) {
    const rnd = rng(bell.id + '/vary/' + seed);
    const byGroup = new Map();
    const groupShift = (g) => {
      if (!byGroup.has(g)) byGroup.set(g, { cents: rnd.normal() * 6 * amount, db: rnd.normal() * 1.5 * amount, t60: Math.exp(rnd.normal() * 0.12 * amount), split: Math.exp(rnd.normal() * 0.2 * amount) });
      return byGroup.get(g);
    };
    const groups = groupsOf(bell.modes);
    const centres = new Map();
    for (const [g, idx] of groups) centres.set(g, idx.reduce((a, i) => a + bell.modes[i].frequencyHz, 0) / idx.length);
    const modes = bell.modes.map((m) => {
      const g = (m.metadata && m.metadata.groupId) || m.id;
      const v = groupShift(g), c = centres.get(g);
      const f = (c + (m.frequencyHz - c) * v.split) * Math.pow(2, v.cents / 1200);
      const gain = dbToLin(v.db + rnd.signed() * 0.5 * amount);
      return Object.assign({}, m, {
        frequencyHz: f,
        decayT60Seconds: m.decayT60Seconds * v.t60,
        channelCoefficients: m.channelCoefficients.map((cc) => cxScale(cc, gain)),
      });
    });
    return Object.assign({}, bell, {
      id: bell.id + '~' + seed,
      name: bell.name.replace(/ · v\d+$/, '') + ' · v' + seed,
      modes,
      metadata: Object.assign({}, bell.metadata, {
        instrumentSeed: (bell.metadata.instrumentSeed || bell.id) + '~' + seed,
        notes: `Variation ${seed} of ${bell.name.replace(/ · v\d+$/, '')}.`,
      }),
    });
  }

  // ---------- room (spec 17.3): procedural wet-only impulse response ----------
  const ROOMS = {
    dry: null,
    small: { t60: 0.7, pre: 0.006, early: 6, bright: 6000 },
    hall: { t60: 2.6, pre: 0.018, early: 9, bright: 4200 },
    temple: { t60: 6.5, pre: 0.035, early: 12, bright: 3000 },
  };
  function roomImpulse(name, fs) {
    const r = ROOMS[name];
    if (!r) return null;
    const N = Math.round((r.t60 * 1.1 + r.pre) * fs);
    const rnd = rng('room/' + name);
    const out = [new Float32Array(N), new Float32Array(N)];
    const g = gammaFromT60(r.t60) / fs;
    const pre = Math.round(r.pre * fs);
    for (let ch = 0; ch < 2; ch++) {
      const own = rng('room/' + name + '/' + ch);
      let lp = 0, lp2 = 0;
      for (let n = pre; n < N; n++) {
        // cutoff falls with time: high frequencies die first
        const t = (n - pre) / fs;
        const fc = r.bright * Math.exp(-t / (r.t60 * 0.35)) + 400;
        const a = 1 - Math.exp(-2 * Math.PI * fc / fs);
        const x = 0.7 * rnd.signed() + 0.3 * own.signed();
        lp += a * (x - lp); lp2 += a * (lp - lp2);
        const onset = Math.min(1, (n - pre) / (0.01 * fs));
        out[ch][n] = lp2 * Math.exp(-g * (n - pre)) * onset;
      }
      // early reflections
      const er = rng('room/' + name + '/early/' + ch);
      for (let k = 0; k < r.early; k++) {
        const at = pre + Math.round(er() * r.pre * 3 * fs);
        if (at < N) out[ch][at] += (er.signed() > 0 ? 1 : -1) * 0.5 * Math.exp(-k * 0.25);
      }
    }
    // unit energy per channel
    for (const ch of out) { let e = 0; for (const v of ch) e += v * v; const s = 1 / Math.sqrt(e); for (let n = 0; n < ch.length; n++) ch[n] *= s; }
    return out;
  }

  // ---------- WAV (spec 24) ----------
  function encodeWav(channels, sampleRate, bits, opts = {}) {
    const C = channels.length, N = channels[0].length;
    const float = bits === 32;
    const bytes = bits / 8, block = C * bytes;
    const buf = new ArrayBuffer(44 + N * block);
    const v = new DataView(buf);
    const str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    str(0, 'RIFF'); v.setUint32(4, 36 + N * block, true); str(8, 'WAVE');
    str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, float ? 3 : 1, true); v.setUint16(22, C, true);
    v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * block, true); v.setUint16(32, block, true); v.setUint16(34, bits, true);
    str(36, 'data'); v.setUint32(40, N * block, true);
    let clipped = 0;
    const max = Math.pow(2, bits - 1) - 1;
    const rnd = rng('dither');
    const dither = opts.dither !== false && !float;
    let o = 44;
    for (let n = 0; n < N; n++) {
      for (let c = 0; c < C; c++) {
        const x = channels[c][n];
        if (float) { v.setFloat32(o, x, true); o += 4; continue; }
        let q = x * max + (dither ? rnd() - rnd() : 0);
        q = Math.round(q);
        if (q > max) { q = max; clipped++; } else if (q < -max - 1) { q = -max - 1; clipped++; }
        if (bits === 16) v.setInt16(o, q, true);
        else { v.setUint8(o, q & 255); v.setUint8(o + 1, (q >> 8) & 255); v.setUint8(o + 2, (q >> 16) & 255); }
        o += bytes;
      }
    }
    return { buffer: buf, clipped };
  }

  function parseWav(buffer) {
    const v = new DataView(buffer);
    const str = (o, n) => String.fromCharCode(...new Uint8Array(buffer, o, n));
    if (str(0, 4) !== 'RIFF' || str(8, 4) !== 'WAVE') throw new Error('not a WAV file');
    let o = 12, fmt = null, data = null;
    while (o + 8 <= buffer.byteLength) {
      const id = str(o, 4), size = v.getUint32(o + 4, true);
      if (id === 'fmt ') fmt = { format: v.getUint16(o + 8, true), channels: v.getUint16(o + 10, true), sampleRate: v.getUint32(o + 12, true), byteRate: v.getUint32(o + 16, true), blockAlign: v.getUint16(o + 20, true), bits: v.getUint16(o + 22, true) };
      if (id === 'data') data = { offset: o + 8, size };
      o += 8 + size + (size & 1);
    }
    const frames = data.size / fmt.blockAlign;
    const ch = Array.from({ length: fmt.channels }, () => new Float64Array(frames));
    const bytes = fmt.bits / 8, max = Math.pow(2, fmt.bits - 1);
    for (let n = 0; n < frames; n++) for (let c = 0; c < fmt.channels; c++) {
      const p = data.offset + n * fmt.blockAlign + c * bytes;
      let x;
      if (fmt.format === 3) x = v.getFloat32(p, true);
      else if (fmt.bits === 16) x = v.getInt16(p, true) / (max - 1);
      else { let q = v.getUint8(p) | (v.getUint8(p + 1) << 8) | (v.getUint8(p + 2) << 16); if (q & 0x800000) q -= 0x1000000; x = q / (max - 1); }
      ch[c][n] = x;
    }
    return Object.assign({ frames, channelData: ch, riffSize: v.getUint32(4, true), dataSize: data.size }, fmt);
  }

  // ---------- zip (stored, no compression) ----------
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(u8) { let c = 0xffffffff; for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
  function zip(files) { // [{name, data: Uint8Array}]
    const enc = (s) => new TextEncoder().encode(s);
    const parts = [], central = [];
    let offset = 0;
    for (const f of files) {
      const name = enc(f.name), crc = crc32(f.data), size = f.data.length;
      const h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(8, 0, true);
      h.setUint32(14, crc, true); h.setUint32(18, size, true); h.setUint32(22, size, true); h.setUint16(26, name.length, true);
      parts.push(new Uint8Array(h.buffer), name, f.data);
      const c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true);
      c.setUint32(16, crc, true); c.setUint32(20, size, true); c.setUint32(24, size, true); c.setUint16(28, name.length, true); c.setUint32(42, offset, true);
      central.push(new Uint8Array(c.buffer), name);
      offset += 30 + name.length + size;
    }
    const cdSize = central.reduce((a, p) => a + p.length, 0);
    const e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true);
    e.setUint32(12, cdSize, true); e.setUint32(16, offset, true);
    return new Blob([...parts, ...central, new Uint8Array(e.buffer)], { type: 'application/zip' });
  }

  const api = {
    SCHEMA_VERSION, DEFAULT_SHAPING, DEFAULT_AUDITION, ROOMS,
    gammaFromT60, t60FromGamma, dbToLin, linToDb, cx, cxPolar, cxMag, cxPhase, cxScale, cxMul,
    rng, hashString, validateBell, malletPulse, compile, groupsOf, measure, depthToRatio,
    renderReference, createRenderer, renderAll, generateBell, varyBell, roomImpulse,
    encodeWav, parseWav, zip, crc32,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BellEngine = api;
})(typeof self !== 'undefined' ? self : this);
