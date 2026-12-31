// The bells of a practice as they are drawn (src/studio/ringing.ts).
import assert from 'node:assert/strict';
import test from 'node:test';
import type { Obj, Own } from '../src/score/index.ts';
import * as K from '../src/score/index.ts';
import { bellsOf, bellsSaid, spaced } from '../src/studio/ringing.ts';

const rootOwn: Record<K.Kind, Own> = {
  bell: {},
  silence: { duration: { min: 300, max: 300 } },
  text: {},
  image: {},
  sound: {},
  breath: { inhale: 4, holdIn: 0, exhale: 6, holdOut: 0, voice: 'ocean' },
  heart: { rate: 60, variability: 40, coherence: 0.5 },
  score: { contents: [] },
};
const roots: Obj[] = K.KINDS.map((k) => ({ id: k, proto: null, own: rootOwn[k] }));
const B = (id: string, own: Own): Obj => ({ id, proto: id.split(':')[0] ?? null, own, catalog: true });
const store = (): K.Store =>
  K.createStore(
    roots.concat([
      B('bell:b', { name: 'Bell' }),
      B('silence:fill', { duration: 'fill' }),
      B('silence:some', { duration: { min: 60, max: 120 } }),
      B('score:one', { contents: ['bell:b', 'silence:some', 'bell:b', 'silence:fill', 'bell:b'] }),
    ]),
  );
const want = { min: 600, max: 600 };

test('only the bell a random silence moves is by chance', () => {
  const S = store();
  const L = K.layout(S, 'score:one', want, { draw: (_, r) => r.min, pick: () => 0 });
  const bells = bellsOf(S, 'score:one', want, L.events, L.length);
  assert.deepEqual(
    bells.map((b) => b.chance),
    [false, true, false],
  );
  assert.equal(bellsSaid(bells, L.length), 'bells by chance');
});

test('bells are said by their count', () => {
  const sure = (n: number) => Array.from({ length: n }, (_, i) => ({ at: i / n, chance: false }));
  assert.equal(bellsSaid(sure(1), 60), '1 bell');
  assert.equal(bellsSaid(sure(4), 60), '4 bells');
  assert.equal(bellsSaid(sure(4), Number.POSITIVE_INFINITY), 'bells');
});

test('marks clear one another, and stay inside the end', () => {
  assert.deepEqual(spaced([0, 0, 0], 5, 100), [0, 5, 10]);
  assert.deepEqual(spaced([98, 99, 100], 5, 100), [90, 95, 100]);
  assert.deepEqual(spaced([0, 50], 5, 100), [0, 50]);
});
