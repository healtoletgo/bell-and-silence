// The moon's phase from the date.
import assert from 'node:assert/strict';
import test from 'node:test';
import { litFraction, moonPhase } from '../src/studio/moon.ts';

const near = (a: number, b: number, eps: number): boolean => Math.abs(a - b) < eps || Math.abs(a - b) > 1 - eps;

// the mean month: the real moon runs up to about a day ahead or behind it (0.035 of a month)
test('the moon is new, full and at its quarters on known dates, to within a day', () => {
  // full moon 2024-01-25 17:54 UTC; new moon 2024-02-09 22:59 UTC; first quarter 2024-02-16 15:01 UTC
  assert.ok(near(moonPhase(Date.UTC(2024, 0, 25, 17, 54)), 0.5, 0.035));
  assert.ok(near(moonPhase(Date.UTC(2024, 1, 9, 22, 59)), 0, 0.035));
  assert.ok(near(moonPhase(Date.UTC(2024, 1, 16, 15, 1)), 0.25, 0.035));
  // before the reference new moon too
  assert.ok(near(moonPhase(Date.UTC(1999, 11, 22, 17, 31)), 0.5, 0.035));
});
test('how much is lit follows the phase', () => {
  assert.equal(litFraction(0), 0);
  assert.ok(Math.abs(litFraction(0.5) - 1) < 1e-9);
  assert.ok(Math.abs(litFraction(0.25) - 0.5) < 1e-9);
});
