// node --test tests/   (spec section 27)
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../src/engine.js');
const P = require('../src/presets.js');

const bellOf = (modes, kind = 'impulse-response', channelCount = 2) => ({
  schemaVersion: 1, id: 't', name: 't',
  semantics: kind === 'impulse-response' ? { kind, excitationConvention: 'unit-discrete-impulse' } : { kind, referenceTimeSeconds: 0 },
  channelCount,
  modes: modes.map((m, i) => Object.assign({ id: 'm' + i, channelCoefficients: Array(channelCount).fill({ re: 1, im: 0 }) }, m)),
  metadata: { anchorFrequencyHz: modes[0].frequencyHz },
});
const impulse = { strengthDb: 0, contactDurationSeconds: 0, shapeExponent: 1 };
const patchOf = (bell, mallet = impulse, shaping = {}) => ({ bell, shaping, mallet: bell.semantics.kind === 'impulse-response' ? mallet : null });
const maxAbsDiff = (a, b, n = a.length) => { let d = 0; for (let i = 0; i < n; i++) d = Math.max(d, Math.abs(a[i] - b[i])); return d; };
const renderFull64 = (plan) => {
  const r = E.createRenderer(plan), L = new Float64Array(plan.length), R = new Float64Array(plan.length);
  const bl = new Float64Array(4096), br = new Float64Array(4096);
  while (!r.done) { const at = r.position, n = r.next(bl, br); L.set(bl.subarray(0, n), at); R.set(br.subarray(0, n), at); }
  return { L, R, r };
};

test('27.1 recursive renderer matches the analytical reference at several sample rates', () => {
  for (const fs of [44100, 48000, 96000]) {
    const plan = E.compile(patchOf(bellOf([{ frequencyHz: 220, decayT60Seconds: 10 }])), fs);
    const n = fs * 2;
    plan.length = n; plan.endSample.fill(n + 1);
    const { L } = renderFull64(plan);
    const ref = E.renderReference(plan, n);
    // the final 20 ms fade is outside the compared region
    assert.ok(maxAbsDiff(L, ref[0], n - fs * 0.02) < 1e-9, `fs ${fs}`);
    const f32 = E.renderAll(plan)[0];
    assert.ok(maxAbsDiff(f32, ref[0], n - fs * 0.02) < 1e-6);
  }
});

test('27.2 a mode loses 60 dB in T60 (complex-state magnitude)', () => {
  const fs = 48000;
  const plan = E.compile(patchOf(bellOf([{ frequencyHz: 440, decayT60Seconds: 3 }])), fs);
  plan.length = fs * 3 + 1; plan.endSample.fill(plan.length + 1);
  const r = E.createRenderer(plan);
  r.next(new Float64Array(1), new Float64Array(1));
  const m0 = r.stateMagnitude(0);
  r.next(new Float64Array(fs * 3), new Float64Array(fs * 3));
  assert.ok(Math.abs(E.linToDb(r.stateMagnitude(0) / m0) + 60) < 0.01);
});

test('27.3 doublet 220/220.5 beats with a 2 s period and is not cut during cancellation', () => {
  const fs = 8000;
  const plan = E.compile(patchOf(bellOf([{ frequencyHz: 220, decayT60Seconds: 60 }, { frequencyHz: 220.5, decayT60Seconds: 60 }])), fs);
  const { L } = renderFull64(plan);
  // envelope minima at 1 s, 3 s, 5 s
  const env = (t) => { let m = 0; const a = Math.round(t * fs); for (let i = a - 40; i < a + 40; i++) m = Math.max(m, Math.abs(L[i])); return m; };
  assert.ok(env(1) < 0.05 * env(2) && env(3) < 0.05 * env(4) && env(5) < 0.05 * env(4));
  assert.ok(plan.length / fs > 60, 'duration follows the decay, not the null');
});

test('27.4 excitation equals convolution with the analytical response, and is rate-consistent', () => {
  const fs = 48000;
  const bell = bellOf([{ frequencyHz: 300, decayT60Seconds: 2, channelCoefficients: [{ re: 0.3, im: -0.7 }, { re: 0.3, im: -0.7 }] }, { frequencyHz: 1234, decayT60Seconds: 0.8 }]);
  const mallet = { strengthDb: -3, contactDurationSeconds: 0.004, shapeExponent: 2 };
  const plan = E.compile(patchOf(bell, mallet), fs);
  const n = 4000;
  plan.length = n + 2000; plan.endSample.fill(1e9);
  const { L } = renderFull64(plan);
  const h = E.renderReference(plan, n)[0];
  const x = plan.pulse;
  for (let i = 0; i < n; i += 37) {
    let y = 0; for (let k = 0; k < x.length && k <= i; k++) y += x[k] * h[i - k];
    assert.ok(Math.abs(y - L[i]) < 1e-9);
  }
  assert.ok(Math.abs(x.reduce((a, b) => a + b, 0) - E.dbToLin(-3)) < 1e-12);
  for (const r of [44100, 96000]) {
    const p = E.malletPulse(mallet, r);
    assert.ok(Math.abs(p.reduce((a, b) => a + b, 0) - E.dbToLin(-3)) < 1e-12);
    assert.ok(p.length === Math.round(0.004 * r));
  }
  // too short for a sample: a unit impulse, never an empty pulse
  assert.equal(E.malletPulse({ strengthDb: 0, contactDurationSeconds: 1e-6, shapeExponent: 1 }, 48000).length, 1);
});

test('27.5 a strike-response bell renders directly; a mallet is never applied twice', () => {
  const bell = bellOf([{ frequencyHz: 500, decayT60Seconds: 2 }], 'strike-response');
  const plan = E.compile({ bell, shaping: {}, mallet: null }, 48000);
  assert.deepEqual(Array.from(plan.pulse), [1]);
  const soft = E.compile({ bell, shaping: {}, mallet: { strengthDb: 0, contactDurationSeconds: 0.01, shapeExponent: 2 } }, 48000);
  assert.deepEqual(Array.from(soft.pulse), [1]);
  assert.ok(soft.warnings.some((w) => /mallet is ignored/.test(w)));
  assert.throws(() => E.compile({ bell: bellOf([{ frequencyHz: 500, decayT60Seconds: 2 }]), shaping: {}, mallet: null }, 48000));
});

test('27.6 long decays stay finite, never grow and keep their phase', () => {
  const fs = 8000;
  for (const t60 of [1, 60, 300]) {
    const plan = E.compile(patchOf(bellOf([{ frequencyHz: 997, decayT60Seconds: t60 }])), fs);
    const len = Math.min(plan.length, fs * 400);
    plan.length = len;
    const { L, r } = renderFull64(plan);
    let ok = true; for (const v of L) if (!Number.isFinite(v)) ok = false;
    assert.ok(ok);
    // compare the tail against the analytical value
    const t = (len - fs) / fs, g = E.gammaFromT60(t60);
    const ref = Math.exp(-g * t) * Math.cos(2 * Math.PI * 997 * t);
    assert.ok(Math.abs(L[len - fs] - ref) < 1e-7 + 1e-6 * Math.exp(-g * t), `t60 ${t60}`);
  }
});

test('27.7 one shared state gives independent channel amplitude and phase', () => {
  const fs = 48000;
  const bell = bellOf([{ frequencyHz: 1000, decayT60Seconds: 100, channelCoefficients: [E.cxPolar(1, 0), E.cxPolar(0.5, Math.PI / 2)] }]);
  const plan = E.compile(patchOf(bell), fs);
  plan.length = 4800; plan.endSample.fill(1e9); // past the 20 ms end fade
  const { L, R } = renderFull64(plan);
  for (let n = 0; n < 400; n++) {
    const a = 2 * Math.PI * 1000 * n / fs, e = Math.exp(-E.gammaFromT60(100) * n / fs);
    assert.ok(Math.abs(L[n] - e * Math.cos(a)) < 1e-9);
    assert.ok(Math.abs(R[n] - 0.5 * e * Math.cos(a + Math.PI / 2)) < 1e-9);
  }
});

test('27.8 modes near and above Nyquist are reported, not folded', () => {
  const bell = bellOf([{ frequencyHz: 1000, decayT60Seconds: 1 }, { frequencyHz: 22000, decayT60Seconds: 1 }, { frequencyHz: 30000, decayT60Seconds: 1 }]);
  const a = E.compile(patchOf(bell), 44100);
  assert.equal(a.modeCount, 1);
  assert.ok(a.warnings.length === 1);
  const b = E.compile(patchOf(bell), 96000);
  assert.equal(b.modeCount, 3);
});

test('27.9 compile depends on the final settings only', () => {
  const p = P.BUILT_IN[0];
  const s1 = { pitch: 180, brightness: -3, ring: 20, shimmer: 0.8 };
  const s2 = {}; s2.shimmer = 1.1; s2.ring = 9; s2.shimmer = 0.8; s2.brightness = -3; s2.ring = 20; s2.pitch = 180;
  const a = E.compile(Object.assign({}, p, { shaping: s1 }), 48000);
  const b = E.compile(Object.assign({}, p, { shaping: s2 }), 48000);
  assert.deepEqual(Array.from(a.freq), Array.from(b.freq));
  assert.deepEqual(Array.from(a.t60), Array.from(b.t60));
  assert.deepEqual(Array.from(a.gain[0]), Array.from(b.gain[0]));
  // the source bell is untouched
  assert.equal(p.bell.modes[0].frequencyHz, P.BUILT_IN[0].bell.modes[0].frequencyHz);
});

test('27.10 seeds are deterministic; irregularity keeps groups intact', () => {
  const v1 = E.varyBell(P.BUILT_IN[1].bell, 3), v2 = E.varyBell(P.BUILT_IN[1].bell, 3), v3 = E.varyBell(P.BUILT_IN[1].bell, 4);
  assert.deepEqual(v1, v2);
  assert.notDeepEqual(v1.modes[0].frequencyHz, v3.modes[0].frequencyHz);
  const p = P.BUILT_IN[0];
  const base = E.compile(p, 48000);
  const irr = E.compile(Object.assign({}, p, { shaping: { imperfection: 30 } }), 48000);
  // members of group g1 keep the same separation ratio
  const sep = (pl) => pl.freq[1] / pl.freq[0];
  assert.ok(Math.abs(sep(base) - sep(irr)) < 1e-12);
  assert.notEqual(base.freq[0], irr.freq[0]);
});

test('27.11 WAV files parse back to the same headers and samples', () => {
  const fs = 44100, N = 1000;
  const L = new Float32Array(N), R = new Float32Array(N);
  for (let n = 0; n < N; n++) { L[n] = 0.5 * Math.sin(n / 10); R[n] = -0.25 * Math.cos(n / 7); }
  for (const bits of [16, 24, 32]) {
    const { buffer, clipped } = E.encodeWav([L, R], fs, bits, { dither: false });
    const w = E.parseWav(buffer);
    assert.equal(clipped, 0);
    assert.equal(w.channels, 2); assert.equal(w.sampleRate, fs); assert.equal(w.bits, bits);
    assert.equal(w.frames, N); assert.equal(w.blockAlign, 2 * bits / 8);
    assert.equal(w.riffSize, buffer.byteLength - 8); assert.equal(w.dataSize, N * 2 * bits / 8);
    const tol = bits === 16 ? 1 / 32000 : bits === 24 ? 1 / 8e6 : 1e-7;
    assert.ok(maxAbsDiff(w.channelData[0], L) < tol && maxAbsDiff(w.channelData[1], R) < tol, `bits ${bits}`);
  }
  const loud = E.encodeWav([Float32Array.of(1.5, -2, 0.1)], fs, 16);
  assert.equal(loud.clipped, 2);
});

test('validation rejects broken bells', () => {
  const bad = bellOf([{ frequencyHz: -5, decayT60Seconds: 0 }]);
  bad.modes[0].channelCoefficients = [{ re: NaN, im: 0 }];
  const e = E.validateBell(bad);
  assert.ok(e.length >= 3);
});

test('the eight built-in bells are valid and distinct', () => {
  assert.equal(P.BUILT_IN.length, 8);
  const sig = new Set();
  for (const p of P.BUILT_IN) {
    assert.deepEqual(E.validateBell(p.bell), []);
    const plan = E.compile(p, 48000);
    assert.ok(plan.length > 0 && plan.length / 48000 < 181);
    sig.add(plan.modeCount + ':' + Math.round(plan.anchor));
  }
  assert.equal(sig.size, 8);
});

test('render speed: the longest built-in bell renders well faster than real time', () => {
  const p = P.BUILT_IN.find((x) => x.bell.id === 'mountain');
  const plan = E.compile(p, 48000);
  const t0 = performance.now();
  E.renderAll(plan);
  const ms = performance.now() - t0;
  const secs = plan.length / 48000;
  assert.ok(ms < secs * 1000 / 20, `${ms.toFixed(0)} ms for ${secs.toFixed(1)} s`);
});

test('built-in bells still sound as in v1 (characteristic rewrite is a regression-free migration)', () => {
  const old = require('./fixtures/v1-plans.json');
  for (const p of P.BUILT_IN) {
    const pl = E.compile(p, 48000), o = old[p.bell.id];
    const sum = (a) => a.reduce((x, y) => x + y, 0);
    pl.freq.forEach((f, i) => {
      assert.ok(Math.abs(f / o.freq[i] - 1) < 1e-9);
      assert.ok(Math.abs(pl.t60[i] / o.t60[i] - 1) < 0.03, p.bell.id + ' t60');
      const a = Math.hypot(pl.gain[0][i], pl.gain[1][i]) * sum(pl.pulse), b = Math.hypot(o.g[0][i], o.g[1][i]) * sum(o.pulse);
      assert.ok(Math.abs(a / b - 1) < 0.01, p.bell.id + ' level');
    });
  }
});

test('null means as built, for every characteristic', () => {
  const p = P.BUILT_IN[3];
  const allNull = Object.fromEntries(Object.keys(E.DEFAULT_SHAPING).map((k) => [k, null]));
  const a = E.compile(Object.assign({}, p, { shaping: {} }), 48000), b = E.compile(Object.assign({}, p, { shaping: allNull }), 48000);
  assert.deepEqual(Array.from(a.freq), Array.from(b.freq));
  assert.deepEqual(Array.from(a.t60), Array.from(b.t60));
  assert.deepEqual(Array.from(a.gain[0]), Array.from(b.gain[0]));
});

test('targets land: pitch, ring, highs ring, brightness, shimmer, shimmer depth', () => {
  const p = P.BUILT_IN[0];
  const shaped = (shaping) => {
    const pl = E.compile(Object.assign({}, p, { shaping }), 48000);
    // rebuild a bell from the plan's modes and measure it
    const modes = pl.ids.map((id, i) => ({ id, frequencyHz: pl.freq[i], decayT60Seconds: pl.t60[i],
      channelCoefficients: [{ re: pl.gain[0][i], im: pl.gain[1][i] }, { re: pl.gain[2][i], im: pl.gain[3][i] }], metadata: { groupId: pl.groups[i] } }));
    return E.measure(Object.assign({}, p.bell, { modes, metadata: Object.assign({}, p.bell.metadata, { anchorFrequencyHz: pl.anchor }) }));
  };
  const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b}`);
  near(shaped({ pitch: 200 }).anchor, 200, 1e-9, 'pitch');
  near(shaped({ ring: 12 }).ring, 12, 1e-9, 'ring');
  near(shaped({ highsRing: 3 }).highsRing, 3, 0.01, 'highs ring'); // members sit a fraction of a Hz off their group centre
  near(shaped({ ring: 12 }).highsRing / 12, E.measure(p.bell).highsRing / E.measure(p.bell).ring, 1e-9, 'highs ring follows ring when null');
  near(shaped({ brightness: -2 }).brightness, -2, 0.01, 'brightness');
  near(shaped({ shimmer: 1.2 }).shimmer, 1.2, 1e-9, 'shimmer');
  near(shaped({ shimmerDepth: 0.5 }).shimmerDepth, 0.5, 1e-9, 'shimmer depth');
  // depth is capped at 1: the primary member stays primary
  near(shaped({ shimmerDepth: 1 }).shimmerDepth, 1, 1e-9, 'depth cap');
});
