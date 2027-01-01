// The place kept on the history for Time: restored whole, and an older or damaged entry read.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { timeOf } from '../src/studio/nav.ts';

test('a place is restored whole', () => {
  const p = { view: 'time', scale: 'session', day: 20001, sel: 'sabc', y: -0.25, find: null } as const;
  assert.deepEqual(timeOf({ ...p }), p);
});
test('an entry from before gets the rest: its day at the top is the day held, and days is the month', () => {
  assert.deepEqual(timeOf({ view: 'time', scale: 'days', at: 20000.5 }), {
    view: 'time',
    scale: 'month',
    day: 20000,
    sel: null,
    y: 0,
    find: null,
  });
  assert.equal(timeOf({ scale: 'week', at: 'no', y: Number.NaN }).scale, 'month');
  assert.equal(timeOf({ scale: 'all', day: 5, at: 9 }).day, 5);
});
