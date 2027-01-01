// Find in Time (src/time/find.ts): the words a session is found by, the one test that finds and
// counts, and the calendar of what is found.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { only, type Sit, workOut } from '../src/time/days.ts';
import { listsOf, matches, partOf, termsOf, wordsOf } from '../src/time/find.ts';
import { layOut } from '../src/time/layout.ts';
import type { OtherSession } from '../src/time/other.ts';
import { sameSessions } from '../src/time/same.ts';
import type { Session } from '../src/time/session.ts';

const quiet = (): void => assert.fail('a zone was said to be bad');
const at = (y: number, m: number, d: number, h: number): number => Date.UTC(y, m - 1, d, h);
const sit = (id: string, name: string, from: number, min: number, more: Partial<Session> = {}): Session =>
  ({ id, name, tz: 'UTC', stretches: [{ wall: from, at: 0, to: min * 60 }], ...more }) as unknown as Session;
const theirs = (id: string, from: number, min: number): OtherSession => ({
  id,
  source: { id: 'calm', name: 'Calm' },
  start: from,
  end: from + min * 60_000,
});

const days = workOut(
  sameSessions(
    [
      sit('a', 'Loving-kindness', at(2023, 4, 3, 7), 45, { rating: 3, notes: 'Rain on the roof.' }),
      sit('b', 'Sit', at(2023, 4, 3, 20), 30),
      sit('c', 'Sit', at(2024, 6, 10, 2), 3, { rating: 5, notes: '3 bells' }),
    ],
    [theirs('w', at(2023, 4, 3, 20), 30), theirs('x', at(2025, 1, 5, 13), 10)],
  ),
  'UTC',
  at(2025, 1, 6, 0),
  quiet,
);
const words = days.sits.map(wordsOf);
const found = (q: string): string[] => days.sits.filter((_, i) => matches(words[i] ?? '', termsOf(q))).map((s) => s.id);

test('by names, notes, apps, dates, times of day, lengths and rating; several words narrow', () => {
  assert.deepEqual(found('loving'), ['a']);
  assert.deepEqual(found('KINDNESS rain'), ['a']);
  assert.deepEqual(found('april 2023 45m'), ['a']);
  assert.deepEqual(found('monday morning'), ['a']);
  assert.deepEqual(found('calm'), ['b', 'x'], 'an app that only has a record of yours finds it too');
  assert.deepEqual(found('bell & silence'), ['a', 'b', 'c']);
  assert.deepEqual(found('with notes'), ['a', 'c']);
  assert.deepEqual(found('night'), ['c']);
  assert.deepEqual(found('aft'), ['x']);
  assert.deepEqual(found('zazen'), []);
});

test('"3 stars" is one word, never "3"', () => {
  assert.deepEqual(found('3 stars'), ['a']);
  assert.deepEqual(found('3 st'), ['a']);
  assert.deepEqual(found('5 star'), ['c']);
  assert.deepEqual(found('stars'), ['a', 'c']);
  // "3": 30m, 3m, the 3rd and "3 bells", but not a rating of 3 for its own sake
  assert.deepEqual(found('30'), ['b']);
  assert.ok(!matches(wordsOf({ ...(days.sits[0] as Sit), day: 0, secs: 600, notes: '' }), termsOf('3')));
});

const one = (more: Partial<Sit>): string => wordsOf({ ...(days.sits[1] as Sit), ...more });
const has = (hay: string, q: string): boolean => matches(hay, termsOf(q));

test('a length is one word, however it is said', () => {
  const long = one({ secs: 4200 });
  assert.ok(!has(long, '10m'), '1h 10m is not 10m');
  for (const q of ['1h 10m', '1h10m', '1 hour', '1 hour 10 minutes', '1h']) assert.ok(has(long, q), q);
  for (const q of ['45m', '45 min', '45 mins', '45 minutes', '45']) assert.ok(has(one({ secs: 2700 }), q), q);
  assert.ok(has(one({ notes: 'a 10 minute walk' }), '10 min'));
});

test('quotes and punctuation do not hide a word; an emoji is one', () => {
  const hay = one({ notes: "“It’s” 'open', calm&quiet 🙏" });
  for (const q of ['open', 'quiet', 'calm', 'its', "it's", '‘open’', '🙏']) assert.ok(has(hay, q), q);
  assert.ok(!has(one({}), '🙏'));
  assert.deepEqual(termsOf('🙏').length, 1);
});

test('"5 St James" in a note is not 5 stars', () => {
  const note = one({ notes: 'at 5 St James' });
  assert.ok(has(note, '5 St James'));
  assert.ok(!has(note, '5 stars'));
  assert.ok(!has(one({ notes: '', rating: 5 }), '5 St James'));
});

test('what a list counts is what pressing it finds', () => {
  const lists = listsOf(days.sits, words);
  assert.deepEqual(
    lists.map((l) => l.head),
    ['Practices', 'Notes and rating', 'Time of day', 'Other apps'],
  );
  assert.deepEqual(lists[0]?.items[0], { said: 'Sit', n: found('Sit').length });
  assert.deepEqual(
    lists[1]?.items.map((x) => x.said),
    ['With notes', '5 stars', '3 stars'],
  );
  for (const l of lists) for (const x of l.items) assert.equal(x.n, found(x.said).length, x.said);
});

test('the time of day is by the session’s own clock', () => {
  const far = workOut(
    sameSessions([sit('t', 'Sit', at(2024, 1, 31, 22), 10, { tz: 'Asia/Tokyo' })], []),
    'UTC',
    at(2024, 3, 1, 0),
    quiet,
  );
  assert.match(wordsOf(far.sits[0] as Sit), / thursday morning /);
  assert.match(wordsOf(far.sits[0] as Sit), / february 1 2024 /);
  assert.deepEqual([3, 4, 12, 17, 21].map(partOf), ['Night', 'Morning', 'Afternoon', 'Evening', 'Night']);
});

test('what is found is the same calendar: empty days take no room, months of none no head', () => {
  const some = only(days, (s) => s.id === 'a' || s.id === 'x');
  assert.equal(some.N, days.N);
  assert.equal(some.first, days.first);
  assert.equal(some.today, days.today);
  assert.deepEqual(
    some.months.filter((m) => m.n).map((m) => [m.y, m.m, m.n]),
    [
      [2023, 3, 1],
      [2025, 0, 1],
    ],
  );
  const M = { H: 300, k: 1 };
  const laid = layOut(some, 2, M);
  // the hours, two heads, two rows of one session, and the foot
  assert.equal(laid.full, Math.max(300, 24 + 2 * 50 + 2 * 46 + 14));
  assert.equal(layOut(some, 0, M).full, layOut(days, 0, M).full);
});
