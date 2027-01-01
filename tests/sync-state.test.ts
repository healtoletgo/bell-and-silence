// The Sync page's logic (DESIGN.md, "Sync"): what is new here since a sync, what Health owes, the
// sentence on top, what + offers, and what a line draws.
import assert from 'node:assert/strict';
import test from 'node:test';
import { type Digest, digest, type Kept, less } from '../src/merge.ts';
import type { Health } from '../src/native-health.ts';
import {
  adds,
  type Glance,
  healthCannot,
  healthRow,
  healthWhen,
  isAbsent,
  newHere,
  newSaid,
  owedSaid,
  postFailure,
  REFUSED,
  removeAsked,
  sentence,
  stretches,
  tooLargeSaid,
} from '../src/studio/sync-state.ts';
import { LARGEST } from '../src/sync.ts';

type K = Kept<{ id: string; written?: number }>;
const s = (id: string, written = 1): K => ({ id, written });
const of = (sessions: K[], objects: K[] = [], files: string[] = []): Promise<Digest> =>
  digest({ objects, sessions, files });

test('new here since a sync: sessions it lacks are counted; a change or a deletion is a change', async () => {
  const had = await of([s('a'), s('b')]);
  const since = async (sessions: K[], sizes = new Map<string, number>(), files: string[] = []) =>
    newHere(await of(sessions, [], files), had, { sessions, sizes });
  const none = await since([s('a'), s('b')]);
  assert.equal(newSaid(none), '');
  const two = await since([s('a'), s('b'), s('c'), s('d')]);
  assert.deepEqual(two.sessions, ['c', 'd']);
  assert.equal(newSaid(two), '2 new sessions here since');
  assert.equal(newSaid(await since([s('a'), { id: 'b', deleted: 9 }])), 'Changes here since', 'deleted');
  assert.equal(newSaid(await since([s('a', 2), s('b')])), 'Changes here since', 'changed');
  const big = await since([s('a'), s('b')], new Map([['f', LARGEST + 1]]), ['f']);
  assert.equal(newSaid(big), '', 'a file no exchange carries is not what is new');
  assert.match(tooLargeSaid(big.tooLarge), /^A file of 46 MB is too large/);
});

test('what a third device brought in is new here to the one synced before, not lost', async () => {
  // synced with B while holding a; C then brought c: B still lacks it
  const hadB = await of([s('a')]);
  const now = [s('a'), s('c')];
  assert.deepEqual(newHere(await of(now), hadB, { sessions: now, sizes: new Map() }).sessions, ['c']);
});

test('what the other was not given is not what it has', async () => {
  const mine = await of([s('a')], [s('o')], ['f']);
  assert.deepEqual(less(mine, ['f']).files, []);
  assert.deepEqual(Object.keys(less(mine, ['a']).sessions), []);
  assert.deepEqual(mine.files, ['f'], 'mine is not changed');
});

const NO_HEALTH: Health = { write: 'unavailable', read: 'unavailable', history: 'unavailable' };
const ids = (n: number): string[] => Array.from({ length: n }, (_, i) => `s:${i}`);
const h = (write: Health['write'], read: Health['read'] = write): Health => ({ write, read, history: read });

test('Health’s row: sent, owed, showing only, not allowed; none until asked', () => {
  assert.equal(healthRow(NO_HEALTH, ids(0), false), null);
  assert.equal(healthRow(h('ask'), ids(0), false), null);
  assert.equal(healthRow(h('unsupported'), ids(0), false), null);
  assert.equal(healthRow(h('on', 'unknown'), ids(0), false), 'sent');
  assert.equal(healthRow(h('on', 'unknown'), ids(2), false), 'owed');
  assert.equal(healthRow(h('off', 'unknown'), ids(3), false), 'showing');
  assert.equal(healthRow(h('off'), ids(0), false), 'off');
  assert.equal(healthRow(h('update'), ids(1), true), 'update');
  assert.equal(healthRow(h('update'), ids(0), false), null, 'never chosen: not told to update');
  assert.equal(healthWhen('owed', 1, null), '1 session not sent yet');
  assert.equal(healthWhen('sent', 0, null), 'Sent');
});

test('what + offers on each platform', () => {
  assert.deepEqual(adds(NO_HEALTH, false), ['join'], 'a computer, a browser');
  assert.deepEqual(adds(h('ask'), false), ['join', 'allow']);
  assert.deepEqual(adds(h('update'), false), ['join', 'update']);
  assert.deepEqual(adds(h('on', 'unknown'), false), ['join'], 'Health is in the list already');
  assert.deepEqual(adds(h('off'), false), ['join']);
  assert.deepEqual(adds(h('unsupported'), false), ['join']);
  assert.equal(healthCannot(h('unsupported')), true);
});

test('the sentence on top, for each state', () => {
  const base: Glance = {
    here: 'iPhone',
    version: 7,
    blocked: false,
    devices: [],
    health: { name: 'Apple Health', row: null, owed: 0 },
  };
  const ipad = (last: Glance['devices'][number]['last'], news = '', tooLarge = false): Glance['devices'] => [
    { name: 'iPad', last, news, tooLarge },
  ];
  const met = { at: 5, version: 7 };
  const say = (g: Partial<Glance>): string => sentence({ ...base, ...g });
  assert.equal(say({}), 'Nothing syncs yet.');
  assert.equal(say({ devices: ipad(met) }), 'Everything here is synced.');
  assert.equal(say({ devices: ipad(met, '6 new sessions here since') }), 'iPad is behind.');
  const three = ['Studio Mac', 'Robin’s iPad', 'Robin’s Pixel'].flatMap((name) =>
    ipad(met, '1 new session here since').map((d) => ({ ...d, name })),
  );
  assert.equal(say({ devices: three.slice(0, 2) }), 'Studio Mac and Robin’s iPad are behind.');
  assert.equal(say({ devices: three }), 'Studio Mac and 2 others are behind.');
  assert.equal(say({ devices: ipad(undefined) }), 'iPad has not synced with this iPhone yet.');
  assert.equal(say({ devices: ipad({ ...met, failed: { at: 6, why: 'x' } }) }), 'iPad could not sync.');
  assert.equal(say({ devices: ipad({ at: 5, version: 6 }) }), 'iPad had an older version when they last synced.');
  assert.equal(say({ devices: ipad({ at: 5, version: 8 }) }), 'This iPhone needs an update.');
  assert.equal(say({ blocked: true, devices: ipad(met) }), 'This iPhone may not use your network.');
  assert.equal(say({ devices: ipad(met, '', true) }), 'A file here is too large to sync to iPad.');
  const health = (row: Glance['health']['row'], owed = 0): Partial<Glance> => ({
    health: { name: 'Apple Health', row, owed },
  });
  assert.equal(say(health('sent')), 'Your sessions are sent to Apple Health.');
  assert.equal(say(health('owed', 1)), '1 session is not sent to Apple Health yet.');
  assert.equal(say(health('showing')), 'Apple Health only shows sessions here.');
});

test('a line is drawn from counts: thousands of sessions give no more than a dot a stretch', () => {
  const now = Date.UTC(2026, 5, 1);
  const many = Array.from({ length: 5000 }, (_, i) => ({ at: now - i * 3_600_000 * 2, lacks: false }));
  const line = stretches(
    40,
    now,
    many,
    many.map((m) => m.at),
  );
  assert.ok(line.dots.length <= 40 && line.strokes.length <= 40);
  assert.deepEqual(line.gaps, []);
  const behind = stretches(40, now, [
    { at: now - 30 * 86_400_000, lacks: false },
    { at: now - 60_000, lacks: true },
  ]);
  assert.ok(behind.gaps.includes(39), 'broken up to now');
  assert.ok(!behind.gaps.includes(behind.dots[0] ?? -1));
  const showing = stretches(10, now, [{ at: now, lacks: true }]);
  assert.equal(showing.gaps.length, 10, 'nothing of yours there: broken all along');
});

test('no answer is absence; an answer of no is a failure the row shows', () => {
  for (const said of ['it answered 400', 'it answered HTTP/1.1 400 Bad Request']) {
    assert.equal(postFailure(new Error(said)).message, REFUSED);
    assert.equal(isAbsent(postFailure(new Error(said))), false);
  }
  for (const said of ['it is not there', 'it did not answer', 'connect ECONNREFUSED'])
    assert.ok(isAbsent(postFailure(new Error(said))), said);
});

test('Health is said to have refused only once nothing is being sent and a send failed', () => {
  assert.equal(owedSaid('Apple Health', 812, true), '');
  assert.equal(owedSaid('Apple Health', null, false), '');
  assert.match(owedSaid('Apple Health', null, true), /^Apple Health refused/);
  assert.equal(healthWhen('owed', 900, 812), 'Sending, 812 left');
});

test('a deletion still to send is not “Sent”', () => {
  assert.equal(healthRow(h('on', 'unknown'), ['s:deleted'], true), 'owed');
});

test('what is asked before a device is removed, and what the removed one says', () => {
  const now = new Date(2026, 11, 31).getTime();
  const at = new Date(2026, 11, 22).getTime();
  assert.equal(
    removeAsked('iPad', at, true, 'iPhone', now),
    'Remove iPad, last synced 22 December? Your other devices stop syncing with it as each hears. What it has stays on it. If you are giving it away, delete the app there.',
  );
  assert.equal(
    removeAsked('iPad', undefined, false, 'iPhone', now),
    'Remove iPad? This iPhone stops syncing with it. What it has stays on it. If you are giving it away, delete the app there.',
  );
  const removed = 'This iPad was removed from your devices. Everything here stays. To sync again, join again.';
  const g = {
    here: 'iPad',
    version: 7,
    blocked: false,
    devices: [],
    health: { name: 'Apple Health', row: null, owed: 0 },
  };
  assert.equal(sentence({ ...g, removed }), removed);
  assert.equal(sentence(g), 'Nothing syncs yet.');
});
