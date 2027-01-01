// The place kept on the history for Time: restored whole, and an older or damaged entry read.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { timeOf } from '../src/studio/nav.ts';

test('a place is restored whole', () => {
  const p = { view: 'time', scale: 'year', at: 20000.5, day: 20001, sel: 'sabc', find: null } as const;
  assert.deepEqual(timeOf({ ...p }), p);
});
test('an entry from before gets the rest', () => {
  assert.deepEqual(timeOf({ view: 'time', sel: 'x' }), {
    view: 'time',
    scale: 'days',
    at: null,
    day: null,
    sel: 'x',
    find: null,
  });
  assert.equal(timeOf({ scale: 'week', at: 'no' }).scale, 'days');
});
