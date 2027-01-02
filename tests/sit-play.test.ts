// A bell's feel as the page asks for it (src/bells/motor.ts): an edited bell is felt as it is now.
import assert from 'node:assert/strict';
import test from 'node:test';
import { builtins } from '../src/catalog.ts';
import * as K from '../src/score/index.ts';

const kept = new Map<string, string>();
Object.assign(globalThis, {
  localStorage: {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => kept.set(k, v),
    removeItem: (k: string) => kept.delete(k),
  },
});

test('a bell edited in place is felt as it is now', async () => {
  const { feelFor } = await import('../src/bells/motor.ts');
  const p = structuredClone(K.patchOf(K.createStore(builtins), 'bell:earth'));
  const before = feelFor(p);
  p.shaping = { ...p.shaping, ring: 0.5 };
  assert.notDeepEqual(feelFor(p), before);
});

test('Vibration keeps what the switch was, and says what it cannot read', async () => {
  const { setVibration, vibration } = await import('../src/bells/motor.ts');
  const at = (v: string | null): number => {
    if (v === null) kept.delete('bellsilence.vibration');
    else kept.set('bellsilence.vibration', v);
    return vibration();
  };
  assert.deepEqual([at(null), at('off'), at('on'), at('0.4'), at('0')], [0, 0, 1, 0.4, 0]);
  setVibration(0.7);
  assert.equal(vibration(), 0.7);
  for (const bad of ['', 'loud', '7', 'NaN']) {
    assert.equal(at(bad), 0);
    assert.equal(kept.get('bellsilence.vibration'), '0');
  }
});
