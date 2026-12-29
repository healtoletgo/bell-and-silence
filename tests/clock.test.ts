import assert from 'node:assert/strict';
import test from 'node:test';
import { ClockWatch } from '../src/bells/clock.ts';

test('a clock that moves is never still; one that stops is, from when it stopped', () => {
  const w = new ClockWatch();
  for (let ms = 0; ms <= 2000; ms += 16) assert.equal(w.still(ms / 1000, ms), 0);
  let still = 0;
  for (let ms = 2016; ms <= 4000; ms += 16) still = w.still(2, ms);
  assert.ok(still >= 1900 && still <= 2000, `${still} ms`);
  assert.equal(w.still(2.1, 4016), 0);
});
test('a page hidden and back looks afresh: time not watched is not time stood still', () => {
  const w = new ClockWatch();
  w.still(5, 0);
  assert.equal(w.still(5, 60_000), 0);
  assert.equal(w.still(5, 60_016), 16);
});
