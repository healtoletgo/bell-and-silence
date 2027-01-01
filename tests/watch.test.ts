// The watch's sessions: a record as Swift writes it (the fixture is Player.swift's Record, encoded by
// JSONEncoder), made whole from the draw it names, and the draws let go once a session of them came.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { builtins } from '../src/catalog.ts';
import { canonical, mergeKept, written } from '../src/merge.ts';
import * as K from '../src/score/index.ts';
import * as T from '../src/time/session.ts';
import {
  chanceFrom,
  type Draws,
  drawOf,
  heard,
  pruned,
  sentTo,
  sessionOf,
  setAside,
  type WatchRecord,
  watchRecordOf,
} from '../src/time/watch.ts';
import { catalogOf, durationIn, forWear } from '../src/watch-catalog.ts';

const swift: unknown = JSON.parse(readFileSync(new URL('./fixtures/watch-session.json', import.meta.url), 'utf8'));
const S = K.createStore(builtins);
const want = { min: 20 * 60, max: 20 * 60 };
const drawOfSit = (drawn: number) => ({
  drawn,
  part: T.playedOf(S, 'score:sit', K.layout(S, 'score:sit', want, chanceFrom(drawn)).item, want),
});

test('a record as the watch writes it is read; anything else is not', () => {
  const r = watchRecordOf(swift);
  assert.ok(r);
  assert.equal(r.of, 'score:sit');
  assert.equal(r.how, 'complete');
  assert.equal(r.stretches.length, 2);
  assert.match(r.id, /^s[0-9a-z]+$/, 'an id as session.ts makes them');
  assert.equal(watchRecordOf({ ...(swift as object), how: null }), null, 'an open one is never sent');
  assert.equal(watchRecordOf({ ...(swift as object), stretches: [{ at: 0 }] }), null);
  assert.equal(watchRecordOf('nothing'), null);
});

test('made whole from its draw: a session as the player makes one, time played as the watch played it', () => {
  const r = watchRecordOf(swift);
  assert.ok(r);
  const draws: Draws = { 'score:sit': [drawOfSit(r.drawn)] };
  const s = sessionOf(r, drawOf(draws, r), 'unused');
  assert.equal(s.name, 'Sit');
  assert.equal(s.id, r.id);
  assert.equal(T.timePlayed(s), 1200);
  assert.ok(!('drawn' in s), 'the draw is the phone’s: a session does not name it');
  assert.deepEqual(T.mindfulOf(s).length, 2, 'each stretch goes to Apple Health');
  // without its draw: the practice as one item of the length played
  const bare = sessionOf(r, undefined, 'Sit');
  assert.equal(bare.played.len, 1200);
  assert.equal(bare.name, 'Sit');
});

test('the same draw lays a practice out the same way again; another may not', () => {
  const a = K.layout(S, 'score:sit', want, chanceFrom(42)).item;
  assert.equal(canonical(a), canonical(K.layout(S, 'score:sit', want, chanceFrom(42)).item));
});

test('a session heard: its practice’s older draws go, its own is used, a later one stays', () => {
  const r = watchRecordOf(swift);
  assert.ok(r);
  const d: Draws = { 'score:sit': [drawOfSit(r.drawn - 5), drawOfSit(r.drawn), drawOfSit(r.drawn + 5)] };
  const after = heard(d, r)['score:sit'];
  assert.ok(after);
  assert.deepEqual(
    after.map((x) => [x.drawn - r.drawn, !!x.used]),
    [
      [0, true],
      [5, false],
    ],
  );
});

test('draws do not pile up: the last few of each practice, none of a deleted one', () => {
  const d: Draws = {
    'score:sit': Array.from({ length: 12 }, (_, i) => drawOfSit(i + 1)),
    gone: [drawOfSit(1)],
  };
  const after = pruned(d, (id) => !!K.kindOf(S, id));
  assert.deepEqual(Object.keys(after), ['score:sit']);
  const sits = after['score:sit'];
  assert.ok(sits);
  assert.deepEqual(
    sits.map((x) => x.drawn),
    [8, 9, 10, 11, 12],
  );
});

test('the bells a watch has are its own: another phone or watch starts anew', () => {
  const at = { phone: 'p1', watches: ['w1'] };
  const first = sentTo(null, at);
  assert.deepEqual(first, { to: 'p1 w1', keys: [] });
  const kept = JSON.stringify({ to: 'p1 w1', keys: ['a'] });
  assert.deepEqual(sentTo(kept, at)?.keys, ['a']);
  assert.deepEqual(sentTo(kept, { phone: 'p1', watches: ['w2'] })?.keys, [], 'another watch');
  assert.deepEqual(sentTo(kept, { phone: 'p2', watches: ['w1'] })?.keys, [], 'a restored backup on another phone');
  assert.deepEqual(sentTo('["a"]', at)?.keys, [], 'an earlier build’s list');
  // out of reach: still this phone’s watch; none ever, or another phone’s, is no watch
  assert.deepEqual(sentTo(kept, { phone: 'p1', watches: [] })?.keys, ['a']);
  assert.equal(sentTo(kept, { phone: 'p2', watches: [] }), null);
  assert.equal(sentTo(null, { phone: 'p1', watches: [] }), null);
});

test('a session this build cannot read is set aside once, as it came, with its draw', () => {
  const x = { ...(swift as object), how: 'a way of ending not yet known' };
  assert.equal(watchRecordOf(x), null);
  const json = JSON.stringify(x);
  const { drawn } = x as unknown as { drawn: number };
  const draws: Draws = { 'score:sit': [drawOfSit(drawn)] };
  const aside = setAside([], json, x, draws);
  assert.ok(aside);
  assert.deepEqual(aside, [{ json, draw: drawOf(draws, x as unknown as WatchRecord) }]);
  assert.equal(setAside(aside, json, x, draws), null);
  assert.deepEqual(setAside([], 'garbled', undefined, draws), [{ json: 'garbled' }]);
});

test('both watches keep a play by the phone rule: the same 30 s (session.ts KEEP_S)', () => {
  for (const [file, line] of [
    ['ios/App/Watch/Player.swift', /static let keepS = ([\d.]+)/],
    ['android/wear/src/main/java/com/healtoletgo/bellsilence/wear/Record.kt', /const val KEEP_S = ([\d.]+)/],
  ] as const) {
    const m = line.exec(readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'));
    assert.ok(m, `${file} names KEEP_S`);
    assert.equal(Number(m[1]), T.KEEP_S);
  }
});

test('a session of a built-in draw is made whole from the draw it carries', () => {
  const r = watchRecordOf(swift);
  assert.ok(r);
  const store = K.createStore(builtins);
  const asked = durationIn(store, 'score:sit');
  const laid = K.layout(store, 'score:sit', asked, chanceFrom(1));
  const part = T.playedOf(store, 'score:sit', laid.item, asked);
  // as it travels: JSON, from the watch
  const sent = watchRecordOf(JSON.parse(JSON.stringify({ ...r, drawn: 1, part })));
  assert.ok(sent?.part);
  const s = sessionOf(sent, undefined, 'unused');
  assert.equal(s.name, 'Sit');
  assert.equal(s.played.len, laid.item.len);
  assert.equal('part' in s, false);
  for (const bad of [null, {}, { ...part, want: { min: null, max: 1 } }, { ...part, played: 'x' }])
    assert.equal(watchRecordOf({ ...r, part: bad }), null);
});

test('the Wear OS catalog leaves out what its watch does not draw, and keeps the bells', () => {
  const store = K.createStore(builtins);
  const id = 'score:sit';
  const asked = durationIn(store, id);
  const made = catalogOf(store, [], () => [{ L: K.layout(store, id, asked, chanceFrom(1)), drawn: 1 }]);
  const wear = forWear(made.catalog, made.feels);
  assert.equal('stars' in wear, false);
  assert.ok(wear.practices.length > 0);
  assert.ok(wear.practices.every((p) => p.events.every((e) => (e.kind as string) !== 'image')));
  assert.ok(wear.practices[0]?.events.some((e) => e.kind === 'bell'));
  assert.deepEqual(wear.feels, made.feels);
});

// the Apple Watch keeps a session until its transfer has arrived, and sends it again when it did not
test('a session the watch sends again is the same one', () => {
  const r = watchRecordOf(swift);
  assert.ok(r);
  const whole = sessionOf(r, drawOfSit(r.drawn), 'unused');
  const again = sessionOf(r, drawOfSit(r.drawn), 'unused');
  assert.deepEqual(mergeKept([whole], [again], written), [whole]);
  // after its draw was let go: the whole one stays, in either order
  const bare = sessionOf(r, undefined, 'Sit');
  assert.deepEqual(mergeKept([whole], [bare], written), [whole]);
  assert.deepEqual(mergeKept([bare], [whole], written), [whole]);
  // what was written here since, and a deletion, stay too
  const noted = T.withNotes(whole, 'still', r.written + 1000);
  assert.deepEqual(mergeKept([noted], [again], written), [noted]);
  const gone = { id: whole.id, deleted: r.written + 2000 };
  assert.deepEqual(mergeKept([gone], [again], written), [gone]);
});
