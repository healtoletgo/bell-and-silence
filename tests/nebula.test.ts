// Nebulae without a GPU: the families are deterministic and within the shader's bounds, the packing
// is right, and the shader text keeps its rules.
import assert from 'node:assert/strict';
import test from 'node:test';
import { FAMILIES, linear, MAX_FORMS, MAX_KNOTS, pack } from '../src/nebula/index.ts';
import { FRAGMENT } from '../src/nebula/shader.ts';

const frame = { time: 0, breath: 0.5, W: 800, H: 600, still: false };

test('every family is the same nebula for the same seed, another for another, within the bounds', () => {
  for (const [name, family] of Object.entries(FAMILIES)) {
    for (const seed of [1, 2, 99, 12345]) {
      const n = family(seed);
      assert.deepEqual(family(seed), n, `${name} ${seed} is not deterministic`);
      assert.ok(n.forms.length <= MAX_FORMS, `${name} ${seed}: ${n.forms.length} forms`);
      assert.ok(n.knots.length <= MAX_KNOTS, `${name} ${seed}: ${n.knots.length} knots`);
      assert.doesNotThrow(() => pack(n, frame));
    }
    assert.notDeepEqual(family(1).forms, family(2).forms, `${name}: seeds 1 and 2 are alike`);
  }
});

test('packing: forms and knots in their slots, the rest zero; too many is an error', () => {
  const n = FAMILIES['Hollow Shell'](3);
  const p = pack(n, frame);
  assert.equal(p.formCount, n.forms.length);
  assert.equal(p.forms.length, MAX_FORMS * 12);
  assert.ok(p.forms.slice(n.forms.length * 12).every((v) => v === 0));
  const lobe = n.forms.find((f) => f.form === 'lobe');
  assert.ok(lobe);
  const i = n.forms.indexOf(lobe) * 12;
  assert.deepEqual([...p.forms.slice(i, i + 2)], [0, Math.fround(lobe.peak)]);
  assert.throws(() => pack({ ...n, forms: Array.from({ length: MAX_FORMS + 1 }, () => lobe) }, frame), /at most/);
});

test('a still picture holds time at 0; the breath swells it', () => {
  const n = FAMILIES['Diffuse Cloud'](1);
  assert.equal(pack(n, { ...frame, time: 50, still: true }).time, 0);
  assert.ok(pack(n, { ...frame, breath: 1 }).place[2] > pack(n, { ...frame, breath: 0 }).place[2]);
});

test('colours are linear light', () => {
  assert.deepEqual(linear('#000000'), [0, 0, 0]);
  assert.deepEqual(linear('#ffffff'), [1, 1, 1]);
  assert.ok(Math.abs(linear('#808080')[0] - 0.2158) < 1e-3);
  assert.throws(() => linear('#fff' as `#${string}`));
});

test('the shader: arrays sized from the bounds, and no pow of what may be negative', () => {
  assert.match(FRAGMENT, new RegExp(`forms\\[${MAX_FORMS * 3}\\]`));
  assert.match(FRAGMENT, new RegExp(`knots\\[${MAX_KNOTS * 2}\\]`));
  // the one pow raises the tone-mapped light, which is never below 0
  const pows = FRAGMENT.match(/pow\(([^,]+),/g) ?? [];
  assert.deepEqual(pows, ['pow(lit,']);
});
