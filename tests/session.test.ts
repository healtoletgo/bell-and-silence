// Sessions: what a play remembers, on a clock passed in.
import assert from 'node:assert/strict';
import test from 'node:test';
import { builtins } from '../src/catalog.ts';
import * as K from '../src/score/index.ts';
import * as T from '../src/time/session.ts';

const MIN = 60;
const play = () => {
  const S = K.createStore(builtins);
  const want = { min: 20 * MIN, max: 20 * MIN };
  const L = K.layout(S, 'score:sit', want, { draw: (_, r) => r.max, pick: () => 0 });
  return { S, L, want };
};

test('a session: opened at its first stretch, reached, paused, resumed, closed complete', () => {
  const { S, L, want } = play();
  let s = T.start(S, 'score:sit', L.item, want, 1000, 0);
  assert.equal(s.how, null);
  assert.equal(s.name, 'Sit');
  s = T.reach(s, 16_000, 15);
  s = T.reach(s, 61_000, 60);
  // paused for a while, resumed from where it was
  s = T.begin(s, 400_000, 60);
  s = T.reach(s, 1_540_000, 20 * MIN);
  s = T.close(s, 1_540_000, 'complete');
  assert.equal(s.how, 'complete');
  assert.equal(T.timePlayed(s), 20 * MIN, 'the pause is not counted');
  assert.equal(T.startedAt(s), 1000);
  assert.equal(s.stretches.length, 2);
});

test('stopped early: what came after is cut from what played, and kept whole in JSON', () => {
  const { S, L, want } = play();
  let s = T.start(S, 'score:sit', L.item, want, 0, 0);
  s = T.reach(s, 90_000, 90);
  s = T.close(s, 90_000, 'stopped');
  assert.equal(T.timePlayed(s), 90);
  const last = (it: K.Item): number => Math.max(it.t ?? 0, ...(it.children ?? []).map(last));
  assert.ok(last(T.playedPart(s)) <= 90, 'nothing after the stop is drawn');
  // resumed after Close and played through: what it played is all there
  const whole = T.close(T.reach(T.begin(s, 200_000, 90), 1_310_000, 20 * MIN), 1_310_000, 'complete');
  assert.equal(last(T.playedPart(whole)), last(L.item), 'Resume after Close keeps what came after the stop');
  assert.ok(T.playedAt(s, 30) && !T.playedAt(s, 300));
  const again = JSON.parse(JSON.stringify(s)) as T.Session;
  assert.deepEqual(again, s);
  // it draws without the store: every object in it is named
  for (const id of Object.keys(again.objects)) assert.ok(again.objects[id]?.own.name, `${id} has a name`);
});

test('interrupted: only an open session not written for 30 s (another tab writes every 15 s)', () => {
  const { S, L, want } = play();
  const s = T.start(S, 'score:sit', L.item, want, 0, 0);
  assert.equal(T.stale(s, T.INTERRUPTED_AFTER), false);
  assert.equal(T.stale(s, T.INTERRUPTED_AFTER + 1), true);
  assert.equal(T.stale(T.close(s, 10, 'stopped'), 10 ** 9), false, 'a closed one never is');
});

test('a session keeps the length it was played at, whatever the library says now', () => {
  const { S, L, want } = play();
  const s = T.close(T.reach(T.start(S, 'score:sit', L.item, want, 0, 0), 1_200_000, 20 * MIN), 1_200_000, 'complete');
  assert.deepEqual(K.resolve(S, 'score:sit', 'duration'), { min: 12 * MIN, max: 12 * MIN }, 'Sit is shorter now');
  const kept = JSON.parse(JSON.stringify(s)) as T.Session;
  assert.equal(T.timePlayed(kept), 20 * MIN);
  assert.equal(kept.played.len, 20 * MIN);
  assert.deepEqual(kept.want, want);
});

test('a piece played open: its duration is forever, and it is kept as played', () => {
  const S = K.createStore(builtins);
  const w = K.instantiate(S, 'score');
  K.insert(S, w, [], 0, 'silence');
  K.set(S, w, 'duration', 'fill');
  const forever = { min: Number.POSITIVE_INFINITY, max: Number.POSITIVE_INFINITY };
  const L = K.layout(S, w, forever, { draw: (_, r) => r.max, pick: () => 0 });
  let s = T.start(S, w, L.item, forever, 0, 0);
  s = T.close(T.reach(s, 600_000, 600), 600_000, 'stopped');
  assert.equal(T.timePlayed(s), 600);
  assert.equal(JSON.parse(JSON.stringify(s.want)).max, null, 'JSON has no ∞: the store keeps it as said (see db)');
});

test('interrupted is final: a paused session is still written, so it is never found stale', () => {
  const { S, L, want } = play();
  let s = T.start(S, 'score:sit', L.item, want, 0, 0);
  // paused at 60 s: the player still writes it every 15 s while it is open
  for (let now = 15_000; now <= 600_000; now += T.CHECKPOINT_MS) {
    s = T.reach(s, now, 60);
    assert.equal(T.stale(s, now + 1000), false);
  }
});

test('notes: written with the session, trimmed; empty, none; what the player writes keeps them', () => {
  const { S, L, want } = play();
  const s = T.close(T.reach(T.start(S, 'score:sit', L.item, want, 1000, 0), 61_000, 60), 61_000, 'stopped');
  const noted = T.withNotes(s, '  A quiet one.\n\nBirds outside.  ', 90_000);
  assert.equal(noted.notes, 'A quiet one.\n\nBirds outside.');
  assert.equal(noted.written, 90_000);
  assert.equal('notes' in T.withNotes(noted, '   ', 95_000), false, 'emptied, it has none');
  // resumed after the notes were written: the player's copy is older; what it writes keeps them
  const resumed = T.close(T.reach(T.begin(s, 100_000, 60), 160_000, 120), 160_000, 'stopped');
  const kept = T.withKept(resumed, noted);
  assert.equal(kept.notes, 'A quiet one.\n\nBirds outside.');
  assert.equal(kept.stretches.length, 2);
  // the player's copy had notes since emptied on Time: they do not come back
  const emptied = T.withNotes(noted, '', 170_000);
  assert.equal('notes' in T.withKept({ ...resumed, notes: 'old' }, emptied), false);
  assert.equal(T.withKept(resumed, undefined).stretches.length, 2, 'a new session is written whole');
});

test('rating: set, changed, cleared; what the player writes keeps it; Health hears it with the notes', () => {
  const { S, L, want } = play();
  const s = T.close(T.reach(T.start(S, 'score:sit', L.item, want, 1000, 0), 61_000, 60), 61_000, 'complete');
  const rated = T.withRating(s, 4, 90_000);
  assert.equal(rated.rating, 4);
  assert.equal(rated.written, 90_000);
  assert.equal(T.withRating(rated, 2, 91_000).rating, 2);
  const cleared = T.withRating(rated, null, 95_000);
  assert.equal('rating' in cleared, false, 'cleared, it has none');
  assert.equal(cleared.written, 95_000, 'clearing is a write');
  // resumed after it was rated: the player's copy is older; what it writes keeps the rating and the notes
  const resumed = T.close(T.reach(T.begin(s, 100_000, 60), 160_000, 120), 160_000, 'stopped');
  const both = T.withNotes(rated, 'Still.', 96_000);
  const kept = T.withKept(resumed, both);
  assert.equal(kept.rating, 4);
  assert.equal(kept.notes, 'Still.');
  assert.equal(kept.stretches.length, 2);
  // cleared on Time: the player's older rating does not come back
  assert.equal('rating' in T.withKept({ ...resumed, rating: 5 }, cleared), false);
  // what its samples say: the name, the notes and the rating, each only when there is one
  assert.deepEqual(T.aboutOf(s), { name: s.name });
  assert.deepEqual(T.aboutOf(both), { name: s.name, notes: 'Still.', rating: 4 });
  const same = (a: T.Session, b: T.Session): boolean => T.sameAbout(T.aboutOf(a), T.aboutOf(b));
  assert.equal(same(s, cleared), true, 'a rating set and cleared says the same');
  assert.equal(same(s, rated), false);
  assert.equal(same(rated, T.withRating(rated, 3, 99_000)), false);
  assert.equal(same(both, T.withRating(both, 4, 99_000)), true, 'the same rating again says the same');
  // read from a file or another device: only an integer 1 to 5 is a rating
  assert.deepEqual([0, 1, 2.5, 5, 6, '3', null].map(T.ratingOf), [
    undefined,
    1,
    undefined,
    5,
    undefined,
    undefined,
    undefined,
  ]);
  assert.deepEqual(T.RATINGS, [1, 2, 3, 4, 5]);
});

test('Apple Health: each stretch of a final session, a second or more, named by session and place', () => {
  const s = {
    id: 's1',
    how: 'ended',
    stretches: [
      { at: 0, to: 300, wall: 1_000_000 },
      { at: 300, to: 300.4, wall: 2_000_000 },
      { at: 300.4, to: 600, wall: 3_000_000 },
    ],
  } as unknown as T.Session;
  assert.deepEqual(T.mindfulOf(s), [
    { id: 's1:0', start: 1_000_000, end: 1_300_000 },
    { id: 's1:2', start: 3_000_000, end: 3_299_600 },
  ]);
  assert.deepEqual(T.mindfulOf({ ...s, how: null } as T.Session), [], 'a session still open is not written');
});

test('kept: a play is kept once it has played KEEP_S (a pause not counted), or played to its end', () => {
  const { S, L, want } = play();
  let s = T.start(S, 'score:sit', L.item, want, 0, 0);
  s = T.reach(s, 20_000, 20);
  assert.equal(T.kept(s), false, 'an escape under KEEP_S is not kept');
  assert.equal(T.kept(T.close(s, 20_000, 'stopped')), false, 'cancelled: stopped under KEEP_S keeps nothing');
  // paused at 20 s for a minute, then on for 9 s: 29 s played, not kept
  s = T.reach(T.begin(s, 80_000, 20), 89_000, 29);
  assert.equal(T.kept(s), false, 'the pause is not counted');
  assert.equal(T.kept(T.reach(s, 90_000, T.KEEP_S)), true);
  assert.equal(
    T.kept(T.close(T.start(S, 'score:sit', L.item, want, 0, 0), 5000, 'complete')),
    true,
    'played to its end',
  );
});

test('leave (Done): no time played keeps nothing; any time played keeps it, stopped before its end', () => {
  const { S, L, want } = play();
  const s = T.start(S, 'score:sit', L.item, want, 0, 0);
  assert.equal(T.leave(s, 5000, 0), null, 'Done at zero: nothing kept');
  const short = T.leave(T.reach(s, 10_000, 10), 10_000, 10);
  assert.ok(short, 'Done under KEEP_S keeps');
  assert.equal(short.how, 'stopped');
  assert.equal(T.timePlayed(short), 10);
  assert.equal(T.kept(short), false, 'KEEP_S is the stale rule, not Done');
  // resumed, it is kept already: leaving again at once still writes it
  const again = T.begin(short, 50_000, 10);
  assert.ok(T.leave(again, 51_000, 10));
});

test('leave (Done, Again) at the end: the ended play is kept complete', () => {
  const { S, L, want } = play();
  const s = T.start(S, 'score:sit', L.item, want, 0, 0);
  const ended = T.leave(s, 1_300_000, L.length);
  assert.ok(ended);
  assert.equal(ended.how, 'complete');
  assert.ok(T.reachedEnd(ended));
  assert.equal(T.reachedEnd(T.leave(s, 10_000, 10) as T.Session), false);
});

test('stale plays follow KEEP_S: a short one is not kept, a long one or a complete one is', () => {
  const { S, L, want } = play();
  const short = T.reach(T.start(S, 'score:sit', L.item, want, 0, 0), 20_000, 20);
  assert.equal(T.kept(T.close(short, 20_000, 'interrupted')), false);
  const long = T.reach(short, 40_000, 40);
  assert.equal(T.kept(T.close(long, 40_000, 'interrupted')), true);
  assert.equal(T.kept(T.close(short, 20_000, 'complete')), true);
  assert.equal(T.stale(long, 40_000 + T.INTERRUPTED_AFTER + 1), true);
});

test('discard on a resumed play: the session as it was closed before Resume is written back over the play', () => {
  const { S, L, want } = play();
  const closed = T.close(T.reach(T.start(S, 'score:sit', L.item, want, 0, 0), 45_000, 45), 45_000, 'stopped');
  const resumed = T.reach(T.begin(closed, 100_000, 45), 160_000, 105);
  assert.equal(T.timePlayed(resumed), 105);
  const back = T.withKept({ ...closed, written: 200_000 }, resumed);
  assert.equal(back.stretches.length, 1);
  assert.equal(back.how, 'stopped');
  assert.equal(T.timePlayed(back), 45);
});

test('undo of a discard keeps the play as Done would, written after the discard', () => {
  const { S, L, want } = play();
  const done = T.leave(T.reach(T.start(S, 'score:sit', L.item, want, 0, 0), 20_000, 20), 20_000, 20);
  assert.ok(done);
  const undone = T.withKept({ ...done, written: 90_000 }, undefined);
  assert.equal(undone.how, 'stopped');
  assert.equal(T.timePlayed(undone), 20);
  assert.ok(undone.written > 20_000, 'later than the drop, so a merge keeps it');
});

test('a session whose silence filled the time left was never kept with it: its page still has every object it names', () => {
  const S = K.createStore(structuredClone(builtins));
  S.user['o:fill'] = { id: 'o:fill', proto: 'silence', own: { duration: 'fill' } };
  S.user['o:mine'] = {
    id: 'o:mine',
    proto: 'score',
    own: { name: 'Mine', contents: ['bell', 'o:fill', 'bell'] },
    catalog: true,
  };
  const layout = K.layout(S, 'o:mine', { min: 600, max: 600 });
  const s = T.start(S, 'o:mine', layout.item, { min: 600, max: 600 }, 0, 0);
  const named: string[] = [];
  const visit = (it: K.Item): void => {
    named.push(it.id);
    for (const c of [...(it.children ?? []), ...(it.runs ?? [])]) visit(c);
  };
  visit(s.played);
  assert.ok(named.includes('o:fill') && !s.objects['o:fill'], 'it is named, and not kept: what this is about');
  const built = new Set(builtins.map((o) => o.id));
  const all = T.objectsIn(s, (id) => built.has(id));
  const store = K.createStore([...builtins.filter((o) => !all[o.id]), ...Object.values(all)]);
  for (const id of [...named, s.of]) assert.doesNotThrow(() => K.nameParts(store, id), id);
  assert.equal(K.nameParts(store, 'o:fill').base, 'Silence');
  // the plain bell in it was kept as made from itself, which has no end
  assert.ok(Object.values(s.objects).some((o) => o.id === 'bell' && o.proto === 'bell'));
  for (const id of named) assert.ok(K.kindOf(store, id), id);
  // and when the practice itself is not among them, it has the session's name
  const { 'o:mine': _gone, ...rest } = s.objects;
  const without = Object.values(T.objectsIn({ ...s, objects: rest }, (id) => built.has(id)));
  assert.equal(without.find((o) => o.id === 'o:mine')?.own.name, 'Mine');
});
