import assert from 'node:assert/strict';
import { test } from 'node:test';
import { volumeUpAt } from '../src/volume-hint.ts';

test('the volume hint is beside the button, whichever way the phone is turned', () => {
  // iPhone 17 Pro: Volume Up 48.43 mm from the top, the picture from 2.64 mm, 144.73 high: 276.5 of 874 points
  const up = volumeUpAt('iPhone18,1', 0);
  assert.equal(up?.edge, 'left');
  assert.ok(Math.abs((up?.along ?? 0) * 874 - 276.5) < 0.5);
  // its top to the left: the left side is down, and the button as far from the left as it was from the top
  assert.deepEqual(volumeUpAt('iPhone18,1', 90), { edge: 'bottom', along: up?.along });
  // its top to the right: the left side is up
  const top = volumeUpAt('iPhone18,1', -90);
  assert.equal(top?.edge, 'top');
  assert.ok(Math.abs((top?.along ?? 0) + (up?.along ?? 0) - 1) < 1e-9);
});
test('a phone whose button is not known is given no hint', () => {
  for (const m of ['', 'iPad16,3', 'SM-A146U', 'iPhone99,1']) assert.equal(volumeUpAt(m, 0), null);
  assert.equal(volumeUpAt('iPhone18,1', 180), null);
});
