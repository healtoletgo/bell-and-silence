// A practice set to ∞ is still a practice: only what was made as a piece is one.
import assert from 'node:assert/strict';
import test from 'node:test';
import { builtins } from '../src/catalog.ts';
import * as K from '../src/score/index.ts';
import { chanceFrom } from '../src/time/watch.ts';
import { catalogOf, durationIn } from '../src/watch-catalog.ts';

const store = () => K.createStore(structuredClone(builtins));
/** As the editor does it: a draft of the built-in, changed, then saved as one's own. */
function saved(S: ReturnType<typeof store>, from: string, duration: 'fill'): string {
  const id = K.instantiate(S, from);
  K.set(S, id, 'duration', duration);
  K.saveAt(S, id, [], 'All day');
  return id;
}

test('a practice saved with ∞ is a practice, as are its copies and drafts', () => {
  for (const from of ['score:sit', 'score:new-practice']) {
    const S = store();
    const id = saved(S, from, 'fill');
    assert.equal(K.isPiece(S, id), false, from);
    assert.equal(K.isPiece(S, K.duplicateYours(S, id)), false, `a copy of ${from}`);
    assert.equal(K.isPiece(S, K.instantiate(S, id)), false, `a draft of ${from}`);
  }
});

test('what was saved before is found again: the rule reads what is kept, not a mark', () => {
  const S = store();
  S.user['old'] = { id: 'old', proto: 'score:sit', own: { name: 'All day', duration: 'fill' }, catalog: true };
  assert.equal(K.isPiece(S, 'old'), false);
});

test('a piece stays a piece: built in, its copies, and a new one', () => {
  const S = store();
  for (const id of ['score:settling', 'score:three-chimes', 'score:there', 'score:new-piece']) {
    assert.equal(K.isPiece(S, id), true, id);
    assert.equal(K.isPiece(S, K.instantiate(S, id)), true, `a draft of ${id}`);
  }
  const own = K.instantiate(S, 'score:new-piece');
  K.saveAt(S, own, [], 'Mine');
  assert.equal(K.isPiece(S, own), true);
});

test('one of yours on the bare kind, however it came, is a practice on Home; the built-ins stay pieces', () => {
  const S = store();
  S.user['came'] = { id: 'came', proto: 'score', own: { name: 'All day', duration: 'fill' }, catalog: true };
  assert.equal(K.isPiece(S, 'came'), false);
  assert.equal(K.isPiece(S, K.duplicateYours(S, 'came')), false);
  assert.equal(K.isPiece(S, K.instantiate(S, 'came')), false);
  S.user['open'] = { id: 'open', proto: 'score', own: { duration: 'fill' }, draft: true };
  assert.equal(K.isPiece(S, 'open'), false);
  for (const o of builtins)
    if (o.proto === 'score' && o.own.duration === 'fill') assert.equal(K.isPiece(S, o.id), true, o.id);
});

test('the watch lists it, with no length (JSON writes infinity as null, which both watches read as ∞)', () => {
  const S = store();
  const id = saved(S, 'score:sit', 'fill');
  const { catalog } = catalogOf(S, [], (of) => [{ L: K.layout(S, of, durationIn(S, of), chanceFrom(1)), drawn: 1 }]);
  const listed = catalog.practices.find((p) => p.id === id);
  assert.ok(listed);
  assert.equal(JSON.parse(JSON.stringify(listed)).length, null);
  assert.ok(listed.events.some((e) => e.kind === 'bell'));
});
