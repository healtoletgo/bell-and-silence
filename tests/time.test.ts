// Time's pure parts: one session however many apps kept it, the days and hours, where rows are, the
// place kept, and what is said.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { type Days, workOut } from '../src/time/days.ts';
import {
  between,
  dayAt,
  distanceOf,
  layOut,
  onScreen,
  pinched,
  scaleAt,
  scalesFor,
  settleAt,
  yAt,
} from '../src/time/layout.ts';
import type { OtherSession } from '../src/time/other.ts';
import { sameSessions } from '../src/time/same.ts';
import type { Session } from '../src/time/session.ts';
import { clockSaid, countSaid, daySpoken, lengthSaid, starsSaid, totalSaid, whenSaid } from '../src/time/words.ts';

const MIN = 60_000;
const DAY = 86_400_000;
const T0 = Date.UTC(2026, 5, 10, 12);
const day = (y: number, m: number, d: number): number => Date.UTC(y, m - 1, d) / DAY;
const quiet = (): void => assert.fail('a zone was said to be bad');

/** One of ours: stretches as [start minute, end minute] after `T0`. */
const ours = (id: string, x: [number, number][], tz = 'UTC', base = T0): Session =>
  ({
    id,
    name: 'Sit',
    tz,
    stretches: x.map(([a, b]) => ({ wall: base + a * MIN, at: 0, to: (b - a) * 60 })),
  }) as unknown as Session;
const theirs = (id: string, a: number, b: number, app = 'calm', base = T0): OtherSession => ({
  id,
  source: { id: app, name: app },
  start: base + a * MIN,
  end: base + b * MIN,
});
const said = (o: Session[], t: OtherSession[]): string[] =>
  sameSessions(o, t).map((x) => `${x.s.id}${x.also.map((a) => `+${a.id}`).join('')}`);

test('two records are one session when they overlap for over half of the longer', () => {
  assert.deepEqual(said([ours('y', [[0, 45]])], [theirs('a', 10, 11)]), ['y', 'a'], 'a minute inside 45 stays two');
  assert.deepEqual(said([ours('y', [[0, 20]])], [theirs('a', 1, 19)]), ['y+a'], '18 against 20 is one');
  assert.deepEqual(said([], [theirs('a', 0, 20), theirs('b', 1, 19, 'watch')]), ['a+b'], 'the longest stands');
  assert.deepEqual(said([], [theirs('b', 0, 20), theirs('a', 0, 20)]), ['a+b'], 'ties by start, then id');
  assert.deepEqual(said([ours('y', [[0, 19]])], [theirs('a', 0, 20)]), ['y+a'], 'yours stands though shorter');
  assert.deepEqual(said([ours('y', [[0, 20]]), ours('z', [[0, 20]])], [theirs('a', 0, 20)]), ['y+a', 'z']);
  assert.deepEqual(
    said([], [theirs('a', 0, 30), theirs('b', 10, 40), theirs('c', 20, 50)]),
    ['a+b', 'c'],
    'no chains: c is compared with a alone',
  );
});

test('theirs is compared with each stretch of yours, and with your whole span', () => {
  const paused = ours('y', [
    [0, 10],
    [20, 30],
  ]);
  assert.deepEqual(said([paused], [theirs('a', 20, 30)]), ['y+a']);
  assert.deepEqual(said([paused], [theirs('a', 0, 30)]), ['y+a']);
  assert.deepEqual(said([paused], [theirs('a', 12, 18)]), ['y', 'a'], 'in the pause, and short');
});

const workedOut = (o: Session[], t: OtherSession[] = [], zone = 'UTC', now = T0 + DAY): Days =>
  workOut(sameSessions(o, t), zone, now, quiet);

test('yours by the zone it was sat in, theirs by the phone’s', () => {
  const d = workedOut([ours('y', [[0, 20]], 'Asia/Tokyo')], [theirs('a', 120, 140)], 'America/New_York');
  assert.equal(d.sits.find((s) => s.id === 'y')?.h, 21);
  assert.equal(d.sits.find((s) => s.id === 'a')?.h, 10);
});

test('after a flight west a session can be dated after today: the last row is the later', () => {
  const d = workedOut([ours('y', [[0, 20]], 'Pacific/Auckland')], [], 'Pacific/Honolulu', T0 + 30 * MIN);
  assert.equal(d.first + d.today, day(2026, 6, 10));
  assert.equal(d.first + d.N - 1, day(2026, 6, 11));
});

test('days are calendar dates: 23 hours, 25 hours, and no day skipped or twice', () => {
  const zone = 'America/New_York';
  for (const [from, n] of [
    [Date.UTC(2026, 2, 7, 12), 4],
    [Date.UTC(2026, 9, 31, 12), 4],
  ] as const) {
    const all = Array.from({ length: n }, (_, i) => theirs(`a${i}`, i * 1440, i * 1440 + 10, 'calm', from));
    const d = workOut(sameSessions([], all), zone, from + (n - 1) * DAY, quiet);
    assert.equal(d.N, n);
    assert.deepEqual([...d.form], [1, 1, 1, 1]);
  }
});

test('a session across midnight is its first day’s, its mark cut at the edge', () => {
  const d = workedOut([ours('y', [[705, 735]])]);
  const s = d.sits[0];
  assert.equal(s?.day, day(2026, 6, 10));
  assert.equal(s?.h, 23.75);
  assert.deepEqual(s?.marks, [{ h: 23.75, len: 0.25 }]);
  assert.equal(s?.secs, 1800, 'its length is all of it');
});

test('a bad zone falls back to the phone’s, and is said', () => {
  const told: string[] = [];
  const d = workOut(sameSessions([ours('y', [[0, 20]], 'Nowhere/Atall')], []), 'UTC', T0, (tz) => told.push(tz));
  assert.equal(d.sits[0]?.h, 12);
  assert.ok(told.includes('Nowhere/Atall'));
});

test('length is the time covered: pauses are not in it, and overlaps count once', () => {
  const d = workedOut([
    ours('y', [
      [0, 10],
      [20, 30],
    ]),
    ours('z', [[25, 40]]),
    ours('w', [[60, 60.5]]),
  ]);
  assert.equal(d.sits[0]?.secs, 20 * 60);
  assert.equal(d.sits[0]?.marks.length, 2);
  assert.equal(d.secs[0], 30.5 * 60);
  assert.equal(lengthSaid(30), '30s');
});

test('rows: their heights, the day at a height, and the distances there is enough for', () => {
  const d = workedOut([ours('y', [[0, 20]]), ours('z', [[120, 140]])], [], 'UTC', T0 + 60 * DAY);
  const l = layOut(d, 'days', 600, 1);
  assert.equal(l.tops[1], 5 + 66, 'two sessions');
  assert.equal((l.tops[2] ?? 0) - (l.tops[1] ?? 0), 5, 'an empty day');
  assert.equal((l.tops[d.N] ?? 0) - (l.tops[d.today] ?? 0), 5 + 46, 'today has a row though empty');
  const july = d.months[1]?.d ?? 0;
  assert.equal((l.tops[july] ?? 0) - (l.tops[july - 1] ?? 0), 5 + 50, 'a month’s head');
  for (let i = 0; i < d.N; i++) {
    assert.equal(Math.floor(dayAt(l, yAt(l, i))), i);
    assert.equal(Math.floor(dayAt(l, yAt(l, i + 0.5))), i);
  }
  assert.deepEqual(scalesFor(45), ['days']);
  assert.deepEqual(scalesFor(46), ['days', 'year']);
  assert.deepEqual(scalesFor(401), ['days', 'year', 'all']);
  assert.ok(layOut(d, 'all', 600, 1).full <= 600);
});

test('Year counts only days there are: at the bottom of a tall field, and rubber-banded', () => {
  // dated in June, so no year's end is near to round the span to
  const d = workedOut([ours('y', [[0, 20]])], [], 'UTC', T0 + 100 * DAY);
  const l = layOut(d, 'year', 1000, 1);
  for (const s of [-500, 0, l.full - 1000, l.full, l.full + 500]) {
    const [a, b] = onScreen(l, s, 1000);
    assert.ok(a >= 0 && a < b && b <= d.N, `${s}: ${a} to ${b} of ${d.N}`);
    assert.ok((d.from[b] ?? -1) - (d.from[a] ?? 0) >= 0);
  }
});

test('words for one, two and many', () => {
  const words = (x: [number, number][]): string => {
    const d = workedOut(
      x.map(([a, b], i) => ours(`y${i}`, [[a, b]])),
      [],
      'UTC',
      T0,
    );
    return daySpoken(d.sits, d.secs[0] ?? 0, d.first + d.today);
  };
  assert.equal(words([[0, 20]]), 'Today, Wednesday June 10 2026, 12pm, Sit, 20 minutes');
  assert.equal(
    words([
      [0, 20],
      [60, 70],
    ]),
    'Today, Wednesday June 10 2026, 2 sessions. 12pm, Sit, 20 minutes. 1pm, Sit, 10 minutes',
  );
  assert.equal(
    words([
      [0, 20],
      [60, 70],
      [120, 150],
    ]),
    'Today, Wednesday June 10 2026, 3 sessions, 1 hour, from 12pm to 2:30pm',
  );
  assert.equal(countSaid(1), '1 session');
  assert.equal(countSaid(1045), '1,045 sessions');
  assert.equal(starsSaid(1), '1 star');
  assert.equal(starsSaid(4), '4 stars');
  assert.equal(clockSaid(7.25), '7:15am');
  assert.equal(totalSaid(3600 * 412 + 60), '412h');
  assert.equal(whenSaid(ours('y', [[0, 5]], 'Asia/Tokyo'), T0, { phone: 'UTC', bad: quiet }), 'Today, 9pm');
});

test('3,000 records are worked out quickly', () => {
  const all = Array.from({ length: 3000 }, (_, i) => theirs(`a${i}`, i * 900, i * 900 + 20, `app${i % 3}`));
  const t = performance.now();
  const d = workOut(sameSessions([], all), 'America/New_York', T0 + 3000 * 900 * MIN, quiet);
  layOut(d, 'days', 600, 1);
  const ms = performance.now() - t;
  process.stdout.write(`3,000 records worked out in ${ms.toFixed(1)} ms\n`);
  assert.equal(d.sits.length, 3000);
  assert.ok(ms < 500, `${ms} ms`);
});

test('between two distances everything is between: heights move, and nothing jumps', () => {
  assert.deepEqual(
    ['all', 'year', 'days'].map((s) => distanceOf(s as 'all')),
    [0, 1, 2],
  );
  assert.deepEqual([0, 0.4, 0.6, 1.4, 1.6, 2].map(scaleAt), ['all', 'all', 'year', 'year', 'days', 'days']);
  assert.equal(between(0.5, 2, 4, 10), 3);
  assert.equal(between(1.5, 2, 4, 10), 7);
  const days = workedOut([ours('y', [[0, 20]])], [], 'UTC', T0 + 900 * DAY);
  let last = layOut(days, 0, 600, 1).full;
  for (let t = 0.05; t <= 2.001; t += 0.05) {
    const l = layOut(days, t, 600, 1);
    assert.ok(l.full > last && l.full < last * 1.6 + 60, `${t}: ${last} then ${l.full}`);
    last = l.full;
  }
  assert.equal(layOut(days, 2, 600, 1).full, layOut(days, 'days', 600, 1).full);
});

test('a pinch: four times as far apart is one distance; letting go goes on or back', () => {
  assert.equal(pinched(4), 1);
  assert.equal(pinched(1 / 4), -1);
  assert.equal(settleAt(2, 1.9, 3), 2, 'a small movement goes back');
  assert.equal(settleAt(2, 1.7, 3), 1, 'more goes on');
  assert.equal(settleAt(2, 0.4, 3), 0, 'as far as it went');
  assert.equal(settleAt(0, 0.3, 3), 1);
  assert.equal(settleAt(2, 0.2, 2), 1, 'no further than there is');
  assert.equal(settleAt(2, 3, 3), 2);
});

test('Time’s sheet is open as every sheet is, or it would take no taps', () => {
  const css = readFileSync('src/styles.css', 'utf8');
  assert.match(css, /\.sheet:not\(\.open\) \{\s*pointer-events: none;/);
  assert.doesNotMatch(css, /\.sheet\.on\b/);
  assert.match(readFileSync('src/studio/time.ts', 'utf8'), /box\.classList\.add\('open'\)/);
});
