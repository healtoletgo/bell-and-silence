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
  newHere,
  newSaid,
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
const h = (write: Health['write'], read: Health['read'] = write): Health => ({ write, read, history: read });

test('Health’s row: sent, owed, showing only, not allowed; none until asked', () => {
  assert.equal(healthRow(NO_HEALTH, 0, false), null);
  assert.equal(healthRow(h('ask'), 0, false), null);
  assert.equal(healthRow(h('unsupported'), 0, false), null);
  assert.equal(healthRow(h('on', 'unknown'), 0, false), 'sent');
  assert.equal(healthRow(h('on', 'unknown'), 2, false), 'owed');
  assert.equal(healthRow(h('off', 'unknown'), 3, false), 'showing');
  assert.equal(healthRow(h('off'), 0, false), 'off');
  assert.equal(healthRow(h('update'), 1, true), 'update');
  assert.equal(healthRow(h('update'), 0, false), null, 'never chosen: not told to update');
  assert.equal(healthWhen('owed', 1), '1 session not sent yet');
  assert.equal(healthWhen('sent', 0), 'Sent');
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
  const ipad = (m: Glance['devices'][number]['met'], news = ''): Glance['devices'] => [{ name: 'iPad', met: m, news }];
  const met = { at: 5, version: 7 };
  const say = (g: Partial<Glance>): string => sentence({ ...base, ...g });
  assert.equal(say({}), 'Nothing syncs yet.');
  assert.equal(say({ devices: ipad(met) }), 'Nothing new here since your devices synced.');
  assert.equal(say({ devices: ipad(met, '6 new sessions here since') }), 'New here since your iPad last synced.');
  assert.equal(say({ devices: ipad(undefined) }), 'Your iPad has not synced with this iPhone yet.');
  assert.equal(say({ devices: ipad({ ...met, failed: { at: 6, why: 'x' } }) }), 'Your iPad could not sync.');
  assert.equal(say({ devices: ipad({ at: 5, version: 6 }) }), 'Your iPad needs an update.');
  assert.equal(say({ devices: ipad({ at: 5, version: 8 }) }), 'This iPhone needs an update.');
  assert.equal(say({ blocked: true, devices: ipad(met) }), 'This iPhone may not use your network.');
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
