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
