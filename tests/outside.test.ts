// The sky outside the app: the clock's place on the circle, and the scenes the screen saver offers.
import assert from 'node:assert/strict';
import test from 'node:test';
import { hourAt, outsideScenes, outsideSignals } from '../src/studio/outside.ts';

/** A time of day, by this machine's clock. */
const clock = (hours: number, minutes = 0): number => new Date(2026, 11, 31, hours, minutes).getTime();

test('the sun is up 06:00 to 18:00 by the clock, the moon the other half', () => {
  assert.deepEqual(hourAt(clock(6)), { circle: 0, progress: 0, day: true });
  assert.deepEqual(hourAt(clock(12)), { circle: 0.25, progress: 0.5, day: true });
  assert.deepEqual(hourAt(clock(18)), { circle: 0.5, progress: 0, day: false });
  assert.deepEqual(hourAt(clock(0)), { circle: 0.75, progress: 0.5, day: false });
  assert.equal(hourAt(clock(17, 59)).day, true);
  assert.equal(hourAt(clock(5, 59)).day, false);
});

test('outside, nothing is struck, breathed or said, and the seed does not change', () => {
  const s = outsideSignals(clock(12), { at: 3, now: 4, W: 5, H: 6, still: false });
  assert.equal(s.seed, outsideSignals(clock(23), { at: 0, now: 0, W: 1, H: 1, still: true }).seed);
  assert.equal(s.strikes.length, 0);
  assert.equal(s.breath.presence, 0);
  assert.equal(s.words.text, '');
  assert.deepEqual([s.at, s.now, s.W, s.H], [3, 4, 5, 6]);
});

test("the scenes offered are the catalog's drawn ones, by its names, hills first", () => {
  assert.deepEqual(
    outsideScenes.map((s) => [s.id, s.name]),
    [
      ['hills', 'Rolling hills'],
      ['ocean', 'Ocean'],
      ['mountains', 'Mountains'],
      ['space', 'Space'],
      ['earth', 'Earth'],
    ],
  );
});
