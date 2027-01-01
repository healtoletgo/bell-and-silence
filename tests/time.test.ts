// Time's pure parts: one session however many apps kept it, the days and hours, where rows are, the
// place kept, and what is said.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { type Days, only, type Sit, workOut } from '../src/time/days.ts';
import {
  afterDelete,
  between,
  dayAt,
  distanceOf,
  endOf,
  fullOf,
  layOut,
  lineOf,
  nearestDay,
  onScreen,
  pinched,
  placeAt,
  ribbonOf,
  scaleAt,
  scrollFor,
  settleAt,
  stand,
  standOf,
  type View,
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
  assert.ok(s && Math.abs(endOf(s) - 24.25) < 1e-9, 'its end is the next day’s quarter past twelve');
});

test('the words of a card (a toast, an error) are styled by nothing of Time’s', () => {
  const page = readFileSync(new URL('../src/page.html', import.meta.url), 'utf8');
  assert.doesNotMatch(page, /class="[^"]*\btwords\b/, 'Time took the cards’ class once, and every card was unreadable');
  const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
  assert.equal(css.match(/^\.twords\b/gm)?.length, 1, 'one rule for a card’s words');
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

const M = { H: 624, k: 1, heights: new Map<string, number>() };

test('Month’s rows: their heights and the day at a height; rows begin under the hours', () => {
  const d = workedOut([ours('y', [[0, 20]]), ours('z', [[120, 140]])], [], 'UTC', T0 + 60 * DAY);
  const l = layOut(d, 2, M);
  assert.equal(l.tops[0], 24);
  assert.equal((l.tops[1] ?? 0) - (l.tops[0] ?? 0), 5 + 66, 'two sessions');
  assert.equal((l.tops[2] ?? 0) - (l.tops[1] ?? 0), 5, 'an empty day');
  assert.equal((l.tops[d.N] ?? 0) - (l.tops[d.today] ?? 0), 5 + 46, 'today has a row though empty');
  const july = d.months[1]?.d ?? 0;
  assert.equal((l.tops[july] ?? 0) - (l.tops[july - 1] ?? 0), 5 + 50, 'a month’s head');
  for (let i = 0; i < d.N; i++) {
    assert.equal(Math.floor(dayAt(l, yAt(l, i))), i);
    assert.equal(Math.floor(dayAt(l, yAt(l, i + 0.5))), i);
  }
  assert.equal(layOut(d, 0, M).full, 624);
});

test('Year counts only days there are: at the bottom of a tall field, and rubber-banded', () => {
  // dated in June, so no year's end is near to round the span to
  const d = workedOut([ours('y', [[0, 20]])], [], 'UTC', T0 + 100 * DAY);
  const l = layOut(d, 1, { H: 1024, k: 1 });
  for (const s of [-500, 0, l.full - 1000, l.full, l.full + 500]) {
    const [a, b] = onScreen(l, s, 1000);
    assert.ok(a >= 0 && a < b && b <= d.N, `${s}: ${a} to ${b} of ${d.N}`);
    assert.ok((d.from[b] ?? -1) - (d.from[a] ?? 0) >= 0);
  }
});

/** Two sessions on the first day, one on the fourth, one on the fifth; today a week on. */
const few = (): Days =>
  workedOut(
    [
      ours('a', [[-300, -280]]),
      ours('b', [[0, 45]]),
      ours('c', [[3 * 1440, 3 * 1440 + 10]]),
      ours('e', [[4 * 1440, 4 * 1440 + 10]]),
    ],
    [],
    'UTC',
    T0 + 7 * DAY,
  );

test('the ribbons: a day at least a screen, empty days one line, today a line of its own', () => {
  const d = few();
  const r = ribbonOf(d, M);
  assert.deepEqual(
    r.blocks.map((x) => [x.run, x.d, x.until]),
    [
      [false, 0, 0],
      [true, 1, 2],
      [false, 3, 3],
      [false, 4, 4],
      [true, 5, 6],
      [true, 7, 7],
    ],
  );
  for (const b of r.blocks) assert.ok(b.run ? b.h === 44 : b.h >= 624 - 60, `${b.d}: ${b.h}`);
  for (let i = 1; i < r.slots.length; i++) assert.ok((r.slots[i]?.top4 ?? 0) >= (r.slots[i - 1]?.end4 ?? 0));
  const b = r.slots[1];
  assert.ok(b && b.a > (r.slots[0]?.b ?? 0), 'later is below');
  assert.ok(r.full3 >= (r.days[4]?.top ?? 0) + 624);
  assert.ok(r.full4 >= (r.slots.at(-1)?.top4 ?? 0) + 624);
  const found = ribbonOf(
    only(d, (s) => s.id !== 'c'),
    M,
  );
  assert.deepEqual(
    found.blocks.map((x) => x.d),
    [0, 4],
    'what is found has no empty days',
  );
});

test('a measured page makes its room; nothing else moves above it', () => {
  const d = few();
  const a = ribbonOf(d, M);
  const b = ribbonOf(d, { ...M, heights: new Map([['b', 2000]]) });
  assert.equal(b.slots[1]?.top4, a.slots[1]?.top4);
  assert.ok((b.slots[2]?.top4 ?? 0) - (b.slots[1]?.top4 ?? 0) > 2000);
});

const views = (d: Days): View[] => [
  ...([0, 1, 2] as const).map((t) => ({ t, list: layOut(d, t, M) })),
  ...([3, 4] as const).map((t) => ({ t, ribbon: ribbonOf(d, M) })),
];

test('the anchor: read from the page and put back, it is the same scroll and the same session', () => {
  const d = workedOut(
    Array.from({ length: 200 }, (_, i) => ours(`s${String(i).padStart(3, '0')}`, [[i * 900, i * 900 + 12]])),
    [],
    'UTC',
    T0 + 200 * DAY,
  );
  for (const v of views(d)) {
    const full = fullOf(v);
    for (const f of [0.1, 0.5, 0.83]) {
      const scroll = Math.round(Math.max(0, full - M.H) * f);
      const a = placeAt(v, d, scroll, { day: null, sel: null, y: 0 }, M);
      assert.ok(Math.abs(scrollFor(v, d, a, M) - scroll) < 1.5, `t ${v.t} at ${scroll}`);
      assert.deepEqual(placeAt(v, d, scroll, a, M), a);
    }
    const end = scrollFor(v, d, { day: null, sel: null, y: 0 }, M);
    assert.equal(stand(d, { day: null, sel: null })?.i, 199);
    if (v.t <= 2) assert.equal(end, Math.max(0, full - M.H));
  }
});

test('a session held stays held from one distance to another, and a pressed one lands at the line', () => {
  const d = few();
  for (const v of views(d)) {
    const a = { day: d.first, sel: 'b', y: 0 };
    const s = scrollFor(v, d, a, M);
    if (v.t >= 3) assert.equal(placeAt(v, d, s, a, M).sel, v.t === 3 ? 'a' : 'b');
  }
});

test('a session gone: its other record, the first of its day, the nearest day with sessions', () => {
  const d = workedOut([ours('y', [[0, 20]]), ours('z', [[2880, 2890]])], [theirs('w', 0, 20)], 'UTC', T0 + 3 * DAY);
  assert.equal(stand(d, { day: null, sel: 'w' })?.i, 0, 'through also');
  assert.equal(stand(d, { day: d.first, sel: 'gone' })?.i, 0);
  assert.equal(stand(d, { day: d.first + 1, sel: null })?.d, 0, 'an empty day is never a place');
  assert.equal(nearestDay(d, 3), 2);
  assert.equal(standOf(d, 'z'), 1);
  assert.equal(stand(workedOut([]), { day: null, sel: null }), null);
});

test('after a delete: another app’s record of it, else the next that day, else the previous', () => {
  const d = workedOut([ours('a', [[0, 5]]), ours('b', [[60, 65]]), ours('c', [[120, 125]])], [theirs('w', 60, 65)]);
  assert.equal(afterDelete(d, 'b'), 'w');
  assert.equal(afterDelete(d, 'a'), 'b');
  assert.equal(afterDelete(d, 'c'), 'b');
  assert.equal(afterDelete(workedOut([ours('a', [[0, 5]])]), 'a'), null);
});

test('a session’s line: pauses empty, each bell of the record on it, hollow where it did not ring', () => {
  const s = {
    ...ours('y', []),
    stretches: [
      { at: 0, to: 60, wall: T0 },
      { at: 60, to: 120, wall: T0 + 2 * MIN },
    ],
    played: {
      id: 'x',
      kind: 'score',
      t: 0,
      len: 240,
      children: [
        { id: 'b', kind: 'bell', t: 0, len: 0 },
        { id: 'b', kind: 'bell', t: 90, len: 0 },
        { id: 'b', kind: 'bell', t: 240, len: 0 },
      ],
    },
  } as unknown as Session;
  const d = workedOut([s]);
  const line = lineOf(d.sits[0] as Sit);
  assert.equal(line.span, 5 * MIN);
  assert.deepEqual(line.parts, [
    { a: 0, b: 0.2 },
    { a: 0.4, b: 0.6 },
  ]);
  assert.deepEqual(
    line.bells.map((b) => [b.f, b.played]),
    [
      [0, true],
      [0.5, true],
      [1, false],
    ],
  );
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
  layOut(d, 2, M);
  ribbonOf(d, M);
  const ms = performance.now() - t;
  process.stdout.write(`3,000 records worked out in ${ms.toFixed(1)} ms\n`);
  assert.equal(d.sits.length, 3000);
  assert.ok(ms < 500, `${ms} ms`);
});

test('between two distances everything is between: heights move, and nothing jumps', () => {
  assert.deepEqual(
    ['all', 'year', 'month', 'day', 'session'].map((s) => distanceOf(s as 'all')),
    [0, 1, 2, 3, 4],
  );
  assert.deepEqual([0, 0.4, 0.6, 2.4, 2.6, 4].map(scaleAt), ['all', 'all', 'year', 'month', 'day', 'session']);
  assert.equal(between(0.5, 2, 4, 10), 3);
  assert.equal(between(1.5, 2, 4, 10), 7);
  const days = workedOut([ours('y', [[0, 20]])], [], 'UTC', T0 + 900 * DAY);
  const tall = (t: number): number => layOut(days, t, M).tops[days.N] ?? 0;
  let last = tall(0);
  for (let t = 0.05; t <= 2.001; t += 0.05) {
    const y = tall(t);
    assert.ok(y > last && y < last * 1.6 + 60, `${t}: ${last} then ${y}`);
    last = y;
  }
});

test('a pinch: four times as far apart is one distance; letting go goes on or back', () => {
  assert.equal(pinched(4), 1);
  assert.equal(pinched(1 / 4), -1);
  assert.equal(settleAt(2, 1.9), 2, 'a small movement goes back');
  assert.equal(settleAt(2, 1.7), 1, 'more goes on');
  assert.equal(settleAt(2, 0.4), 0, 'as far as it went');
  assert.equal(settleAt(0, 0.3), 1);
  assert.equal(settleAt(4, 5), 4, 'no further than there is');
  assert.equal(settleAt(2.4, 2.6), 3, 'from part way, the nearest');
});
