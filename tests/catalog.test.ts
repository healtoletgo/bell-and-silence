// The built-in catalog: every object derives from a kind, and every practice lays out.
import assert from 'node:assert/strict';
import test from 'node:test';
import { builtins } from '../src/catalog.ts';
import * as K from '../src/score/index.ts';

test('every built-in derives from a kind, and every practice fits its own length', () => {
  const S = K.createStore(builtins);
  for (const o of builtins) assert.ok(K.kindOf(S, o.id), `${o.id} has a kind`);
  for (const o of builtins) {
    if (!o.catalog || K.kindOf(S, o.id) !== 'score') continue;
    const len = K.secondsOf(S, o.id) || 1200;
    const L = K.layout(S, o.id, len, { draw: (_, r) => r.max, pick: () => 0 });
    assert.ok(L.fits, `${o.id} fits ${len} s`);
    if (L.elastic) assert.ok(Math.abs(L.length - len) < 1e-6, `${o.id} lasts ${L.length} s, not ${len}`);
  }
});
