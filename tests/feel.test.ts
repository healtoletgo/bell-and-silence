// A bell's feel (src/bells/feel.ts): from its own strike and decay, so bells differ as they sound.
import assert from 'node:assert/strict';
import test from 'node:test';
import { CAP_S, FLOOR, feelOf, POINTS, STEP_MS, waveOf } from '../src/bells/feel.ts';
import { builtins } from '../src/catalog.ts';
import type { Patch } from '../src/engine/index.ts';
import * as K from '../src/score/index.ts';

const S = K.createStore(builtins);
const bells = Object.values(S.builtin)
  .filter((o) => o.catalog && K.kindOf(S, o.id) === 'bell')
  .map((o) => K.patchOf(S, o.id));
const bowl = K.patchOf(S, 'bell:earth');
const lasts = (p: Patch): number => feelOf(p).points.at(-1)?.[0] ?? 0;
/** The bell rung longer or shorter, higher or lower, its mallet harder or softer. */
const rung = (p: Patch, pitch: number, ring: number, contact: number): Patch => ({
  ...p,
  shaping: { ...p.shaping, pitch, ring },
  mallet: { strengthDb: 0, shapeExponent: 2, contactDurationSeconds: contact },
});

test('every built-in bell has a feel a phone can play', () => {
  assert.ok(bells.length > 3);
  for (const p of bells) {
    const f = feelOf(p);
    assert.equal(f.points.length, POINTS);
    assert.ok(f.sharp >= 0 && f.sharp <= 1, `${p.bell.name}: sharp ${f.sharp}`);
    let last = -1;
    for (const [t, x] of f.points) {
      assert.ok(Number.isFinite(t) && t >= last && t <= CAP_S, `${p.bell.name}: time ${t}`);
      assert.ok(Number.isFinite(x) && x >= 0 && x <= 1, `${p.bell.name}: strength ${x}`);
      last = t;
    }
    assert.ok((f.points.at(-1)?.[1] ?? 0) >= FLOOR - 0.002 || lasts(p) <= 0.05);
  }
});

test('a deep long bell and a short bright one differ', () => {
  const deep = feelOf(rung(bowl, 180, 20, 0.008));
  const small = feelOf(rung(bowl, 1800, 0.8, 0.0005));
  const end = (f: typeof deep): number => f.points.at(-1)?.[0] ?? 0;
  assert.ok(end(deep) > 3 * end(small), `${end(deep)} against ${end(small)}`);
  assert.ok(small.sharp > deep.sharp + 0.2, `${small.sharp} against ${deep.sharp}`);
});

test('a softer strike is weaker and no longer', () => {
  const struck = (strengthDb: number): Patch => ({
    ...bowl,
    mallet: { strengthDb, contactDurationSeconds: 0.0028, shapeExponent: 2 },
  });
  assert.ok((feelOf(struck(-18)).points[0]?.[1] ?? 1) < (feelOf(struck(0)).points[0]?.[1] ?? 0));
  assert.ok(lasts(struck(-18)) <= lasts(struck(0)));
});

test('a bell that cannot be made says why', () => {
  assert.throws(() => feelOf({ ...bowl, bell: { ...bowl.bell, modes: [] } }), /bell|mode/i);
});

test('the waveform is the points, sampled, a round strike swelling in', () => {
  const points: [number, number][] = [
    [0, 1],
    [0.1, 0.5],
    [0.2, 0],
  ];
  const crisp = waveOf(points, 1);
  assert.equal(crisp.wave.length, 200 / STEP_MS);
  assert.equal(crisp.wave[0], Math.round(255 * 0.95));
  assert.equal(crisp.wave[9], Math.round(255 * 0.05));
  assert.equal(crisp.pulse, 80);
  const round = waveOf(points, 0);
  assert.ok((round.wave[0] ?? 255) < (crisp.wave[0] ?? 0) / 4, 'it begins soft');
  assert.deepEqual(round.wave.slice(3), crisp.wave.slice(3), 'and only its onset differs');
  for (const p of bells) assert.ok(feelOf(p).wave.length <= (CAP_S * 1000) / STEP_MS);
});

test('Vibration turned down is weaker, and never under what is felt, however soft the strike', () => {
  const first = (p: Patch, x: number): number => feelOf(p, x).points[0]?.[1] ?? 0;
  for (const p of bells) {
    assert.deepEqual(feelOf(p, 1), feelOf(p));
    assert.ok(first(p, 0.01) >= 0.2 && first(p, 0.01) <= first(p, 0.5) && first(p, 0.5) <= first(p, 1));
    assert.ok(Math.max(...feelOf(p, 0.01).wave) / 255 > FLOOR);
    assert.ok(feelOf(p, 0.01).pulse >= 40);
  }
  const loud = bells.find((p) => first(p, 1) > 0.9);
  assert.ok(loud && first(loud, 0.01) < first(loud, 0.5) && first(loud, 0.5) < first(loud, 1));
  assert.ok(loud && feelOf(loud, 0.01).pulse < feelOf(loud, 1).pulse);
});
