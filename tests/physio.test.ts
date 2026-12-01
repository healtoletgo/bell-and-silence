// The body (src/physio): breath, the heart coupled to it, and determinism.
import assert from 'node:assert/strict';
import test from 'node:test';
import { rng } from '../src/engine/math.ts';
import { Body, DT, rmssd, type Settings, type Shape } from '../src/physio/engine.ts';

/** A body told from the start, so its first breath and its heart's first calibration are as told. */
const body = (seed: number, given: Partial<Settings> = {}): Body => new Body(seed, { given });
interface Edit {
  t: number;
  fn: (b: Body) => void;
}
/** Advance in chunks, applying timed changes at the same simulation step whatever the chunk size. */
function drive(b: Body, T: number, chunk: number, script: Edit[] = [], each?: (b: Body) => void): void {
  const s = script.slice();
  let t = 0;
  while (t < T) {
    t = Math.min(T, t + chunk);
    for (let e = s[0]; e && e.t <= t; e = s[0]) {
      b.advanceTo(e.t, each);
      s.shift();
      e.fn(b);
    }
    b.advanceTo(t, each);
  }
}
const breaths = (b: Body) => b.drain().filter((e) => !e.type.startsWith('heart'));

test('integrated airflow equals the change in expansion', () => {
  const b = body(7);
  let acc = 0;
  let err = 0;
  b.advanceTo(180, () => {
    // a frame's airflow is 1 at a quarter of an expansion a second
    const f = b.frame().breath;
    acc += f.airflow * 0.25 * DT;
    err = Math.max(err, Math.abs(acc - f.expansion));
  });
  assert.ok(err < 0.01, `largest error ${err}`);
});

test('a full hold keeps the expansion with no airflow; an empty hold rests at 0', () => {
  const b = body(7, { timing: [4, 4, 4, 4], depth: 0.65 });
  let seen = 0;
  b.advanceTo(64, () => {
    const f = b.frame().breath;
    if (f.phase === 'holdFull') {
      seen++;
      assert.equal(f.airflow, 0);
      assert.ok(Math.abs(f.expansion - 0.65) < 1e-12, `expansion ${f.expansion}`);
    }
    if (f.phase === 'holdEmpty') {
      seen++;
      assert.equal(f.airflow, 0);
      assert.equal(f.expansion, 0);
    }
    assert.equal(f.holding, f.phase === 'holdFull' || f.phase === 'holdEmpty');
  });
  assert.ok(seen > 2000, `${seen} steps of hold`);
});

test('zero-length holds leave no gap and no hold events', () => {
  const b = body(7, { timing: [5, 0, 5, 0] });
  let last = b.frame().breath.expansion;
  let jump = 0;
  b.advanceTo(60, () => {
    jump = Math.max(jump, Math.abs(b.frame().breath.expansion - last));
    last = b.frame().breath.expansion;
    assert.ok(Number.isFinite(b.frame().breath.expansion + b.frame().breath.airflow));
  });
  assert.ok(jump < 0.01, `largest step ${jump}`);
  assert.deepEqual(
    breaths(b).filter((e) => e.type.startsWith('hold')),
    [],
  );
});

test('a set timing is kept exactly, and the heart beats through the holds', () => {
  const b = body(7, { timing: [4, 7, 8, 0] });
  b.advanceTo(100);
  const all = b.drain();
  const ev = all.filter((e) => !e.type.startsWith('heart'));
  const want: Record<string, number> = { inhaleStart: 4, holdFullStart: 7, exhaleStart: 8 };
  ev.slice(0, -1).forEach((e, i) => {
    const next = ev[i + 1];
    assert.ok(next && Math.abs(next.t - e.t - (want[e.type] ?? Number.NaN)) < 1e-9, `${e.type} at ${e.t}`);
  });
  const s1 = all.filter((e) => e.type === 'heartS1');
  const holds = ev.filter((e) => e.type === 'holdFullStart' && e.t + 7 < 100);
  assert.ok(holds.length >= 4);
  for (const h of holds) {
    const beats = s1.filter((x) => x.t >= h.t && x.t < h.t + 7).length;
    assert.ok(beats >= 5, `${beats} beats in the hold at ${h.t}`);
  }
});

test('a pattern takes over at the next breath, and the expansion never jumps', () => {
  const b = new Body(7);
  let last = b.frame().breath.expansion;
  let jump = 0;
  const each = (): void => {
    jump = Math.max(jump, Math.abs(b.frame().breath.expansion - last));
    last = b.frame().breath.expansion;
  };
  drive(
    b,
    120,
    1 / 60,
    [
      { t: 11.3, fn: () => b.setPattern({ inhale: 4, holdIn: 4, exhale: 4, holdOut: 4 }) },
      { t: 47.7, fn: () => b.setPattern({ inhale: 2, holdIn: 0, exhale: 9, holdOut: 0 }) },
      { t: 80.1, fn: () => b.setPattern(null) },
    ],
    each,
  );
  assert.ok(jump < 0.01, `largest step ${jump}`);
  const ev = breaths(b);
  const box = ev.filter((e) => e.t > 20 && e.t < 44 && e.type === 'holdEmptyStart');
  assert.ok(box.length >= 1, 'the box pattern holds empty');
  // a pattern outside what a body can do is held to it, not refused
  b.setPattern({ inhale: 0, holdIn: -1, exhale: 100, holdOut: Number.NaN });
  b.advanceTo(240);
  assert.ok(Number.isFinite(b.frame().breath.expansion));
});

test('no inhale and no exhale is no breathing: from the next breath no air moves', () => {
  const b = body(7);
  b.advanceTo(3);
  b.setPattern({ inhale: 0, holdIn: 0, exhale: 0, holdOut: 0 });
  b.advanceTo(20);
  breaths(b);
  let most = 0;
  b.advanceTo(80, () => {
    most = Math.max(most, Math.abs(b.frame().breath.airflow), b.frame().breath.expansion);
  });
  assert.equal(most, 0, 'the chest rests empty');
  assert.deepEqual(breaths(b), [], 'no breath starts');
  // a pattern given again takes up breathing
  b.setPattern({ inhale: 4, holdIn: 0, exhale: 6, holdOut: 0 });
  b.advanceTo(100);
  assert.ok(breaths(b).some((e) => e.type === 'inhaleStart'));
});

test('a fixed rate with no variability', () => {
  const b = body(7, { meanRate: 60, rmssd: 0 });
  b.advanceTo(120);
  const a = b.intervals.map((x) => x.ms);
  assert.ok(rmssd(a) < 0.01, `RMSSD ${rmssd(a)}`);
  assert.ok(Math.abs((a[5] ?? 0) - 1000) < 0.01, `interval ${a[5]}`);
});

test('the heart rate follows the breath that was generated: faster in, slower out', () => {
  const b = body(7, { timing: [5, 0, 5, 0], coherence: 1, rmssd: 50 });
  const sum = { inhale: 0, exhale: 0 };
  const count = { inhale: 0, exhale: 0 };
  b.advanceTo(200, () => {
    const { phase } = b.frame().breath;
    if (b.t < 20 || (phase !== 'inhale' && phase !== 'exhale')) return;
    sum[phase] += b.frame().heart.rate;
    count[phase]++;
  });
  const [i, e] = [sum.inhale / count.inhale, sum.exhale / count.exhale];
  assert.ok(i > e + 1, `inhale ${i} bpm, exhale ${e} bpm`);
});

test('rate, RMSSD and coherence can be set independently', () => {
  for (const [meanRate, target, coherence] of [
    [55, 15, 0.1],
    [55, 70, 0.9],
    [95, 60, 0.9],
    [95, 15, 0.1],
    [70, 60, 0.1],
  ] as const) {
    const b = body(11, { meanRate, rmssd: target, coherence });
    b.advanceTo(300);
    const a = b.intervals.filter((x) => x.t > 20).map((x) => x.ms);
    const rate = 60000 / (a.reduce((x, y) => x + y, 0) / a.length);
    const got = rmssd(a);
    const row = `${meanRate}/${target}/${coherence} gave ${rate.toFixed(1)}/${got.toFixed(1)}`;
    assert.ok(Math.abs(rate - meanRate) <= 3, row);
    assert.ok(Math.abs(got - target) <= 0.25 * target, row);
  }
});

test('1,200 rate edits a minute lose, double or reorder no beat', () => {
  const r = rng(3, 'edits');
  const b = new Body(7);
  const script: Edit[] = [];
  for (let t = 0.05; t < 60; t += 0.05) {
    const v = 45 + 80 * r();
    script.push({ t, fn: () => b.set({ meanRate: v }) });
  }
  drive(b, 60, 1 / 60, script);
  const ev = b.drain();
  assert.ok(
    ev.every((e, i) => i === 0 || e.t >= (ev[i - 1]?.t ?? 0)),
    'events in time order',
  );
  const hearts = ev.filter((e) => e.type.startsWith('heart'));
  // first and second sounds alternate: none lost, doubled or out of place
  hearts.forEach((e, i) => {
    assert.equal(e.type, i % 2 ? 'heartS2' : 'heartS1', `sound ${i} at ${e.t}`);
    assert.ok(e.strength !== undefined && e.strength > 0 && e.strength <= 1);
  });
  const s1 = hearts.filter((e) => e.type === 'heartS1');
  assert.ok(s1.length > 40, `${s1.length} beats`);
  s1.slice(1).forEach((e, i) => {
    const ms = (e.t - (s1[i]?.t ?? 0)) * 1000;
    assert.ok(ms >= 429 && ms <= 1581, `interval ${ms} ms`);
  });
});

test('the same seed and edits give the same body at 30 or 60 frames a second', () => {
  const signature = (seed: number, chunk: number): number => {
    const b = new Body(seed);
    let h = 0;
    drive(
      b,
      90,
      chunk,
      [
        { t: 10, fn: () => b.set({ arousal: 0.7 }) },
        { t: 30, fn: () => b.setPattern({ inhale: 4, holdIn: 0, exhale: 6, holdOut: 0 }) },
        { t: 60, fn: () => b.set({ rmssd: 20 }) },
      ],
      () => {
        h =
          (Math.imul(h, 31) + Math.round(b.frame().breath.expansion * 1e9) + Math.round(b.frame().heart.rate * 1e6)) |
          0;
      },
    );
    for (const x of b.intervals) h = (Math.imul(h, 31) + Math.round(x.t * 1e9)) | 0;
    return h;
  };
  assert.equal(signature(5, 1 / 60), signature(5, 1 / 30));
  assert.notEqual(signature(5, 1 / 60), signature(6, 1 / 60));
});

test('values are typed: one outside its range is refused, and nothing is set', () => {
  const b = new Body(7);
  assert.throws(() => b.set({ inhaleShape: 'huge' as Shape }), RangeError);
  assert.throws(() => b.set({ coherence: 0.5, meanRate: 400 }), RangeError);
  assert.throws(() => b.set({ timing: [4, 0, 0.1, 0] }), RangeError);
  const twin = new Body(7);
  b.advanceTo(30);
  twin.advanceTo(30);
  assert.deepEqual(b.frame(), twin.frame());
});

test('a level glides to where it is set; the frame stays within its bounds', () => {
  const b = new Body(7);
  assert.equal(b.levels.arousal, 0.25);
  b.set({ arousal: 0.9 });
  b.advanceTo(5, () => {
    const f = b.frame();
    assert.ok(f.breath.expansion >= 0 && f.breath.expansion <= 1);
    assert.ok(f.heart.pulse >= 0 && f.heart.pulse <= 1);
    assert.ok(f.heart.rate > 37 && f.heart.rate < 140);
  });
  assert.ok(b.levels.arousal > 0.25 && b.levels.arousal < 0.9, `arousal ${b.levels.arousal}`);
});

test('the player body keeps time at any frame rate', async () => {
  const { Breathing, choices } = await import('../src/studio/breathing.ts');
  const was = { ...choices };
  Object.assign(choices, { breath: true, heart: false });
  try {
    const pattern = { inhale: 4, holdIn: 0, exhale: 4, holdOut: 0 };
    const alone = new Body(3);
    alone.setPattern(pattern);
    alone.advanceTo(7);
    // a frame shorter than the body's step (120 Hz) and one longer (60 Hz)
    for (const hz of [120, 60]) {
      const b = new Breathing(3);
      b.guide({ breath: pattern, voice: 'ocean', heart: null, complete: false });
      let out = b.step(0, null, true);
      for (let i = 1; i <= 7 * hz; i++) out = b.step(1 / hz, null, true);
      const at = out.breath.expansion / out.breath.presence;
      assert.ok(
        Math.abs(at - alone.frame().breath.expansion) < 0.02,
        `${hz} Hz: after 7 s it is where 7 s puts it (${at})`,
      );
      const paused = b.step(0, 7, true);
      assert.equal(paused.breath.expansion / paused.breath.presence, at, 'paused, it holds');
    }
  } finally {
    Object.assign(choices, was);
  }
});

test('a heartbeat volume kept before hearts (version 1) is dropped; the others are kept', async () => {
  const kept = JSON.stringify({ bells: -3, breath: -9, heart: -40 });
  const was = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: () => kept, setItem: () => undefined },
  });
  try {
    // a fresh copy of the module, reading these kept volumes
    const A = (await import(`../src/bells/audio.ts?v1=${Date.now()}`)) as typeof import('../src/bells/audio.ts');
    assert.equal(A.volume('bells'), -3);
    assert.equal(A.volume('breath'), -9);
    assert.equal(A.volume('heart'), -12, 'the old kept-off heartbeat gives way to the new default');
  } finally {
    if (was) Object.defineProperty(globalThis, 'localStorage', was);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  }
});
