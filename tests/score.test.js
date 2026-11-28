// The score model: prototypes, composition, time (DESIGN.md v4; spec §4, §8–15, §26)
const test = require('node:test');
const assert = require('node:assert/strict');
const K = require('../src/score.js');

const MIN = 60;
const roots = K.KINDS.map((k) => ({ id: k, proto: null, own: {} }));
roots.find((r) => r.id === 'silence').own.length = { min: 300, max: 300 };
roots.find((r) => r.id === 'text').own.length = 30;
roots.find((r) => r.id === 'image').own.length = 120;
roots.find((r) => r.id === 'score').own.contents = [];
const B = (id, own) => ({ id, proto: id.split(':')[0], own, catalog: true });
const builtins = roots.concat([
  { id: 'bell:temple', proto: 'bell', own: { name: 'Temple Bell', force: -6 }, catalog: true },
  { id: 'bell:bowl', proto: 'bell', own: { name: 'Bowl', force: 0 }, catalog: true },
  B('silence:4', { name: 'Four minutes', length: { min: 240, max: 240 } }),
  B('silence:fill', { name: 'Fill', length: 'fill' }),
  B('silence:2-5', { name: 'Two to five', length: { min: 120, max: 300 } }),
  B('text:half', { name: 'A line', texts: ['Breathe.'], length: 30 }),
  B('image:two', { name: 'A picture', images: ['a'], length: 120 }),
]);
// child objects of built-in scores are built-ins too (owned by their score)
builtins.push({ id: 'c:rem-sil', proto: 'silence:4', own: {} }, { id: 'c:rem-bell', proto: 'bell:temple', own: {} });
builtins.push({ id: 'score:reminders', proto: 'score', own: { name: 'Reminders', contents: ['c:rem-sil', 'c:rem-bell'], repeat: 5 }, catalog: true });

const fresh = () => K.createStore(builtins);

test('live inheritance, override, restore (spec 4.3, 4.5)', () => {
  const S = fresh();
  const a = K.instantiate(S, 'bell:temple'), b = K.instantiate(S, 'bell:temple');
  K.set(S, b, 'force', -12);
  assert.equal(K.resolve(S, a, 'force'), -6);
  assert.equal(K.resolve(S, b, 'force'), -12);
  S.builtin['bell:temple'].own.force = -3;                   // the prototype changes
  assert.equal(K.resolve(S, a, 'force'), -3);
  assert.equal(K.resolve(S, b, 'force'), -12);
  K.restore(S, b, 'force');
  assert.equal(K.resolve(S, b, 'force'), -3);
  S.builtin['bell:temple'].own.force = -6;
});

test('set always writes, even the inherited value', () => {
  const S = fresh();
  const a = K.instantiate(S, 'bell:temple');
  K.set(S, a, 'force', -6);
  assert.ok(K.isModified(S, a));
});

test('instantiate never copies the name; derived names (spec 5)', () => {
  const S = fresh();
  const a = K.instantiate(S, 'bell:temple');
  assert.equal(K.get(S, a).own.name, undefined);
  assert.equal(K.displayName(S, a), 'Temple Bell');
  K.set(S, a, 'force', -12);
  assert.equal(K.displayName(S, a), 'Temple Bell · soft');
  K.set(S, a, 'name', 'Mine');
  assert.equal(K.displayName(S, a), 'Mine');
});

test('rebase discards everything, including the name (spec 4.6)', () => {
  const S = fresh();
  const a = K.instantiate(S, 'bell:temple');
  K.set(S, a, 'force', -20); K.set(S, a, 'name', 'X');
  K.rebase(S, a, 'bell:bowl');
  assert.deepEqual(K.get(S, a).own, {});
  assert.equal(K.displayName(S, a), 'Bowl');
  assert.equal(K.kindOf(S, a), 'bell');
});

test('contents inherit as a list; editing a child never writes the prototype (spec 8.2, 8.3)', () => {
  const S = fresh();
  const w = K.instantiate(S, 'score:reminders');
  assert.deepEqual(K.contents(S, w), ['c:rem-sil', 'c:rem-bell']);
  assert.ok(!K.isModified(S, w));
  const bell = K.reach(S, w, [1]);
  assert.notEqual(bell, 'c:rem-bell');
  assert.ok(!K.isModified(S, w), 'localizing alone is not a modification');
  K.set(S, bell, 'force', -20);
  assert.equal(K.resolve(S, 'c:rem-bell', 'force'), -6);
  assert.equal(K.resolve(S, bell, 'force'), -20);
  assert.ok(K.isModified(S, w));
  assert.equal(K.basedOn(S, bell), 'bell:temple', 'Based on skips the implicit derivative');
});

test('insert, move, remove, duplicate', () => {
  const S = fresh();
  const w = K.instantiate(S, 'score');
  K.insert(S, w, [], 0, 'bell:temple');
  K.insert(S, w, [], 1, 'silence:fill');
  K.insert(S, w, [], 2, 'bell:bowl');
  K.insert(S, w, [], 1, 'score:reminders');
  assert.deepEqual(K.contents(S, w).map((c) => K.basedOn(S, c)), ['bell:temple', 'score:reminders', 'silence:fill', 'bell:bowl']);
  K.move(S, w, [0], [1], 0);                                 // the first bell into the reminders
  assert.equal(K.basedOn(S, K.at(S, w, [0, 0])), 'bell:temple');
  assert.equal(K.contents(S, K.at(S, w, [0])).length, 3);
  const d = K.duplicate(S, K.at(S, w, [0]));
  assert.equal(K.contents(S, d).length, 3);
  assert.notEqual(K.contents(S, d)[0], K.contents(S, K.at(S, w, [0]))[0]);
  K.remove(S, w, [1]);
  assert.equal(K.contents(S, w).length, 2);
});

test('cycles are detected', () => {
  const S = fresh();
  const p = K.instantiate(S, 'score'); S.user[p].catalog = true;
  const w = K.instantiate(S, p);
  assert.ok(!K.hasCycle(S, w));
  K.set(S, p, 'contents', [w]);                              // p contains its own derivative
  assert.ok(K.hasCycle(S, w));
});

test('duration ranges (spec 10.5)', () => {
  const S = fresh();
  assert.deepEqual(K.range(S, 'bell:temple'), { min: 0, max: 0 });
  assert.deepEqual(K.range(S, 'silence:4'), { min: 240, max: 240 });
  assert.deepEqual(K.range(S, 'silence:2-5'), { min: 120, max: 300 });
  assert.deepEqual(K.range(S, 'silence:fill'), { min: 0, max: Infinity });
  assert.deepEqual(K.range(S, 'score:reminders'), { min: 0, max: 20 * MIN });
  const w = K.instantiate(S, 'score:reminders'); K.set(S, w, 'repeat', Infinity);
  assert.deepEqual(K.range(S, w), { min: 0, max: Infinity });
});

// the spec's §15 example
function morning(S) {
  const w = K.instantiate(S, 'score');
  ['bell:temple', 'text:half', 'image:two', 'score:reminders', 'silence:fill', 'bell:bowl'].forEach((p, i) => K.insert(S, w, [], i, p));
  return w;
}
const times = (L) => L.events.filter((e) => e.kind === 'bell').map((e) => e.t);

test('§15: thirty minutes', () => {
  const S = fresh(), w = morning(S);
  const L = K.layout(S, w, 30 * MIN, { draw: (id, r) => r.min, pick: () => 0 });
  assert.deepEqual(times(L), [0, 6.5 * MIN, 10.5 * MIN, 14.5 * MIN, 18.5 * MIN, 22.5 * MIN, 30 * MIN]);
  const text = L.events.find((e) => e.kind === 'text'), img = L.events.find((e) => e.kind === 'image');
  assert.equal(text.t, 0); assert.equal(img.t, 30);
  assert.equal(text.choice, 'Breathe.');
  // the editor sees the same, without drawing
  const E = K.layout(S, w, 30 * MIN);
  const [, , , rem, fill, close] = E.item.children;
  assert.equal(rem.t, 150); assert.equal(rem.iterations, 5); assert.equal(rem.len, 20 * MIN);
  assert.equal(fill.t, 22.5 * MIN); assert.equal(fill.len, 7.5 * MIN);
  assert.equal(close.t, 30 * MIN);
});

test('§15: shorter, fewer reminders; none fit', () => {
  const S = fresh(), w = morning(S);
  assert.deepEqual(times(K.layout(S, w, 15 * MIN, { draw: (i, r) => r.min })), [0, 6.5 * MIN, 10.5 * MIN, 14.5 * MIN, 15 * MIN]);
  assert.deepEqual(times(K.layout(S, w, 5 * MIN, { draw: (i, r) => r.min })), [0, 5 * MIN]);
});

test('required time and overflow (spec 14)', () => {
  const S = fresh(), w = morning(S);
  const L = K.layout(S, w, 60);
  assert.equal(L.required, 150);
  assert.equal(L.fits, false);
  assert.equal(K.layout(S, w, 150).fits, true);
});

test('closing content is anchored to the end without a fill (spec 13)', () => {
  const S = fresh();
  const w = K.instantiate(S, 'score');
  ['bell:temple', 'score:reminders', 'bell:bowl'].forEach((p, i) => K.insert(S, w, [], i, p));
  const L = K.layout(S, w, 30 * MIN, { draw: (i, r) => r.min });
  assert.equal(times(L).at(-1), 30 * MIN);
  assert.equal(times(L).length, 7);                          // opening, five reminders, closing
});

test('random lengths: drawn at play, unknown in the editor, tail still known (spec 10.4, 27.3)', () => {
  const S = fresh();
  const w = K.instantiate(S, 'score');
  ['bell:temple', 'silence:2-5', 'bell:temple', 'silence:fill', 'bell:bowl'].forEach((p, i) => K.insert(S, w, [], i, p));
  const E = K.layout(S, w, 20 * MIN);
  assert.equal(E.required, 300);
  assert.equal(E.item.children[2].t, null, 'after a random silence the time is unknown');
  assert.equal(E.item.children[3].known, false, 'so is the fill');
  assert.equal(E.item.children[4].t, 20 * MIN, 'the closing bell is known');
  const P = K.layout(S, w, 20 * MIN, { draw: () => 200 });
  assert.deepEqual(times(P), [0, 200, 20 * MIN]);
});

test('random iterations are drawn each time and start only if they fit', () => {
  const S = fresh();
  const rem = K.instantiate(S, 'score');
  K.insert(S, rem, [], 0, 'silence:2-5'); K.insert(S, rem, [], 1, 'bell:temple'); K.set(S, rem, 'repeat', Infinity);
  S.user[rem].catalog = true;
  const w = K.instantiate(S, 'score');
  ['bell:temple', rem, 'bell:bowl'].forEach((p, i) => K.insert(S, w, [], i, p));
  let n = 0;
  const L = K.layout(S, w, 10 * MIN, { draw: () => [120, 300, 240][n++ % 3] });
  assert.deepEqual(times(L), [0, 120, 420, 10 * MIN]);
});

test('inside an iteration: fills take nothing, inner repeats run their limit', () => {
  const S = fresh();
  const inner = K.instantiate(S, 'score');
  K.insert(S, inner, [], 0, 'bell:temple'); K.insert(S, inner, [], 1, 'silence:fill'); K.set(S, inner, 'repeat', 2);
  S.user[inner].catalog = true;
  const outer = K.instantiate(S, 'score');
  K.insert(S, outer, [], 0, inner); K.insert(S, outer, [], 1, 'silence:4'); K.set(S, outer, 'repeat', 3);
  S.user[outer].catalog = true;
  const w = K.instantiate(S, 'score');
  K.insert(S, w, [], 0, outer);
  const L = K.layout(S, w, 10 * MIN, { draw: (i, r) => r.min });
  assert.deepEqual(times(L), [0, 0, 240, 240]);
});

test('an empty unbounded repeat does not run forever', () => {
  const S = fresh();
  const r = K.instantiate(S, 'score'); K.set(S, r, 'repeat', Infinity); S.user[r].catalog = true;
  const w = K.instantiate(S, 'score'); K.insert(S, w, [], 0, r);
  const L = K.layout(S, w, 600, { draw: (i, x) => x.min });
  assert.equal(L.item.children[0].iterations, 1);
});

test('remove from catalog keeps what derivatives sound like', () => {
  const S = fresh();
  const kept = K.instantiate(S, 'bell:temple'); K.set(S, kept, 'force', -18); K.set(S, kept, 'name', 'Quiet'); S.user[kept].catalog = true;
  const d = K.instantiate(S, kept);
  K.removeFromCatalog(S, kept);
  assert.equal(K.get(S, d).proto, 'bell:temple');
  assert.equal(K.resolve(S, d, 'force'), -18);
});
