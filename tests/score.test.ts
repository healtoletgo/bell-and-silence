// The score model: prototypes, composition, time (DESIGN.md v4; spec §4, §8–15, §26)
import assert from 'node:assert/strict';
import test from 'node:test';
import type { Item, Layout, Media, Obj, Own, Range, Store } from '../src/score/index.ts';
import * as K from '../src/score/index.ts';

/** A duration of exactly this many seconds. */
const exactly = (s: number): { min: number; max: number } => ({ min: s, max: s });

const MIN = 60;
const rootOwn: Record<K.Kind, Own> = {
  bell: {},
  silence: { duration: { min: 300, max: 300 } },
  text: {},
  image: {},
  sound: {},
  breath: { inhale: 4, holdIn: 0, exhale: 6, holdOut: 0, voice: 'ocean' },
  heart: { rate: 60, variability: 40, coherence: 0.5 },
  score: { contents: [] },
};
const roots: Obj[] = K.KINDS.map((k) => ({ id: k, proto: null, own: rootOwn[k] }));
const B = (id: string, own: Own): Obj => ({ id, proto: id.split(':')[0] ?? null, own, catalog: true });
const builtins: Obj[] = roots.concat([
  B('bell:temple', { name: 'Temple Bell', force: -6 }),
  B('bell:bowl', { name: 'Bowl', force: 0 }),
  B('silence:4', { name: 'Four minutes', duration: { min: 240, max: 240 } }),
  B('silence:fill', { name: 'Fill', duration: 'fill' }),
  B('silence:2-5', { name: 'Two to five', duration: { min: 120, max: 300 } }),
  B('silence:half', { name: 'Half a minute', duration: { min: 30, max: 30 } }),
  B('silence:2', { name: 'Two minutes', duration: { min: 120, max: 120 } }),
  B('text:half', { name: 'A line', choices: ['Breathe.'] }),
  B('image:two', { name: 'A picture', choices: [{ name: 'a', src: 'a.png' }] }),
  // child objects of built-in scores are built-ins too (owned by their score)
  { id: 'c:rem-sil', proto: 'silence:4', own: {} },
  { id: 'c:rem-bell', proto: 'bell:temple', own: {} },
  B('score:reminders', { name: 'Reminders', contents: ['c:rem-sil', 'c:rem-bell'], repeat: 5 }),
]);

const fresh = (): Store => K.createStore(structuredClone(builtins));
const user = (S: Store, id: string): Obj => {
  const o = S.user[id];
  assert.ok(o, id);
  return o;
};
const kids = (it: Item): Item[] => it.children ?? [];
const kid = (it: Item, i: number): Item => {
  const c = kids(it)[i];
  assert.ok(c, `child ${i}`);
  return c;
};
const req = (x: string | null): string => {
  assert.ok(x);
  return x;
};
const atMin = { draw: (_: string, r: Range) => r.min };

test('live inheritance, override, restore (spec 4.3, 4.5)', () => {
  const S = fresh();
  const a = K.instantiate(S, 'bell:temple');
  const b = K.instantiate(S, 'bell:temple');
  K.set(S, b, 'force', -12);
  assert.equal(K.resolve(S, a, 'force'), -6);
  assert.equal(K.resolve(S, b, 'force'), -12);
  K.obj(S, 'bell:temple').own.force = -3; // the prototype changes
  assert.equal(K.resolve(S, a, 'force'), -3);
  assert.equal(K.resolve(S, b, 'force'), -12);
  K.restore(S, b, 'force');
  assert.equal(K.resolve(S, b, 'force'), -3);
});

test('setting what it inherits is a Restore; set checks the kind and the form', () => {
  const S = fresh();
  const a = K.instantiate(S, 'bell:temple');
  K.set(S, a, 'force', -12);
  assert.ok(K.isModified(S, a));
  K.set(S, a, 'force', -6);
  assert.ok(!K.isModified(S, a), 'back to the inherited value is not a change');
  assert.equal(K.resolve(S, a, 'force'), -6);
  assert.throws(() => K.set(S, a, 'duration', { min: 5, max: 5 }), /has no duration/);
  const t = K.instantiate(S, 'text:half');
  assert.throws(() => K.set(S, t, 'duration', { min: 10, max: 40 }), /has no duration/);
  const snd = K.instantiate(S, 'sound');
  assert.throws(() => K.set(S, snd, 'choices', [{ name: 'x', src: 'asset:x' }]), /cannot choose/);
});

test('a renamed copy is modified, and its name is shown as is', () => {
  const S = fresh();
  const a = K.instantiate(S, 'bell:temple');
  K.set(S, a, 'name', 'Mine');
  assert.ok(K.isModified(S, a));
  assert.equal(K.displayName(S, a), 'Mine');
  assert.equal(K.derivedName(S, a), 'Temple Bell');
});

test('a text takes no time, like a strike', () => {
  const S = fresh();
  const w = K.instantiate(S, 'score');
  K.insert(S, w, [], 0, 'text:half');
  K.insert(S, w, [], 1, 'silence:half');
  K.insert(S, w, [], 2, 'image:two');
  assert.deepEqual(K.range(S, w), { min: 30, max: 30 });
  const L = K.layout(S, w, exactly(0), { pick: () => 0, draw: (_id, r) => r.min });
  assert.deepEqual(
    L.events.filter((e) => e.kind !== 'silence').map((e) => [e.kind, e.t, e.len]),
    [
      ['text', 0, 0],
      ['image', 30, 0],
    ],
  );
});

test('as many as fit, with random lengths: the editor says the fewest and the most runs', () => {
  const S = fresh();
  const piece = K.instantiate(S, 'score');
  K.insert(S, piece, [], 0, 'silence:2-5');
  K.insert(S, piece, [], 1, 'bell:temple');
  K.set(S, piece, 'repeat', 'fill');
  const w = K.instantiate(S, 'score');
  K.insert(S, w, [], 0, piece);
  const it = kid(K.layout(S, w, exactly(20 * MIN)).item, 0);
  assert.equal(it.iterations, 4);
  assert.deepEqual(it.runRange, { min: 4, max: 10 });
});

test('a breath takes no time, lasts until the next, and is passed over between strikes', () => {
  const S = fresh();
  S.builtin['breath:box'] = {
    id: 'breath:box',
    proto: 'breath',
    own: { name: 'Box', inhale: 4, holdIn: 4, exhale: 4, holdOut: 4 },
    catalog: true,
  };
  S.builtin['breath:none'] = {
    id: 'breath:none',
    proto: 'breath',
    own: { name: 'None', inhale: 0, holdIn: 0, exhale: 0, holdOut: 0 },
    catalog: true,
  };
  const w = K.instantiate(S, 'score');
  for (const [i, b] of ['bell:temple', 'breath:box', 'bell:bowl'].entries()) K.insert(S, w, [], i, b);
  assert.deepEqual(K.range(S, w), { min: 1, max: 1 }, 'the bells still wait a second; the breath adds nothing');
  const L = K.layout(S, w, exactly(0), { pick: () => 0, ...atMin });
  assert.deepEqual(
    L.events.map((e) => [e.kind, e.t]),
    [
      ['bell', 0],
      ['breath', 1],
      ['bell', 1],
    ].sort((a, b) => (a[1] as number) - (b[1] as number)),
  );
  assert.deepEqual(K.breathOf(S, 'breath:box'), { inhale: 4, holdIn: 4, exhale: 4, holdOut: 4 });
  assert.equal(K.breathOf(S, 'breath:none'), null, 'inhale and exhale both 0 is no breathing');
});

test('a bell struck after a bell waits a second, through texts and into pieces', () => {
  const S = fresh();
  const strikes = (id: string, length = 0): number[] =>
    K.layout(S, id, exactly(length), { pick: () => 0, ...atMin })
      .events.filter((e) => e.kind === 'bell')
      .map((e) => e.t);
  // three in a row: ding, one Mississippi, ding, one Mississippi, ding
  const w = K.instantiate(S, 'score');
  for (const [i, b] of ['bell:temple', 'bell:bowl', 'bell:temple'].entries()) K.insert(S, w, [], i, b);
  assert.deepEqual(K.range(S, w), { min: 2, max: 2 });
  assert.deepEqual(strikes(w), [0, 1, 2]);
  // a text between takes no time, so the wait stays; a silence between is its own wait
  const t = K.instantiate(S, 'score');
  for (const [i, b] of ['bell:temple', 'text:half', 'bell:bowl', 'silence:half', 'bell:temple'].entries())
    K.insert(S, t, [], i, b);
  assert.deepEqual(strikes(t), [0, 1, 31]);
  // into a piece that begins with a bell, and a repeat of a bell alone waits after each strike
  const piece = K.instantiate(S, 'score');
  K.insert(S, piece, [], 0, 'bell:bowl');
  K.set(S, piece, 'repeat', 3);
  const outer = K.instantiate(S, 'score');
  K.insert(S, outer, [], 0, 'bell:temple');
  K.insert(S, outer, [], 1, piece);
  assert.deepEqual(strikes(outer, 10), [0, 1, 2, 3]);
  // at the end of an elastic practice, the last two strikes still a second apart, the last at the end
  const p = K.instantiate(S, 'score');
  for (const [i, b] of ['bell:temple', 'silence:fill', 'bell:bowl', 'bell:temple'].entries()) K.insert(S, p, [], i, b);
  assert.deepEqual(strikes(p, 600), [0, 599, 600]);
});

test('version 3: the time a text or image took becomes a silence after it', () => {
  const S = fresh();
  const w = K.instantiate(S, 'score');
  const t = K.instantiate(S, 'text');
  const i = K.instantiate(S, 'image');
  const z = K.instantiate(S, 'text');
  user(S, t).own.duration = { min: 10, max: 40 };
  user(S, z).own.duration = { min: 0, max: 0 };
  user(S, w).own.contents = [t, i, z];
  K.untimeMedia(S);
  const list = K.contents(S, w);
  assert.equal(list.length, 5, 'a silence after the text and the image; none after a text that took no time');
  assert.deepEqual(K.resolve(S, list[1] ?? '', 'duration'), { min: 10, max: 40 });
  assert.deepEqual(K.resolve(S, list[3] ?? '', 'duration'), { min: 60, max: 60 }, "an image's old default");
  assert.equal(user(S, t).own.duration, undefined);
  assert.equal(user(S, z).own.duration, undefined);
});

test('instantiate never copies the name; derived names (spec 5)', () => {
  const S = fresh();
  const a = K.instantiate(S, 'bell:temple');
  assert.equal(K.obj(S, a).own.name, undefined);
  assert.equal(K.displayName(S, a), 'Temple Bell');
  K.set(S, a, 'force', -12);
  assert.equal(K.displayName(S, a), 'Temple Bell · soft');
  K.set(S, a, 'name', 'Mine');
  assert.equal(K.displayName(S, a), 'Mine');
});

test('rebase discards everything but a name (and notes) you gave it (spec 4.6, as changed)', () => {
  const S = fresh();
  const a = K.instantiate(S, 'bell:temple');
  K.set(S, a, 'force', -20);
  K.set(S, a, 'name', 'X');
  K.rebase(S, a, 'bell:bowl');
  assert.deepEqual(K.obj(S, a).own, { name: 'X' });
  assert.equal(K.displayName(S, a), 'X');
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
  assert.deepEqual(
    K.contents(S, w).map((c) => K.basedOn(S, c)),
    ['bell:temple', 'score:reminders', 'silence:fill', 'bell:bowl'],
  );
  K.move(S, w, [0], [1], 0); // the first bell into the reminders
  assert.equal(K.basedOn(S, req(K.at(S, w, [0, 0]))), 'bell:temple');
  const rem = req(K.at(S, w, [0]));
  assert.equal(K.contents(S, rem).length, 3);
  const d = K.duplicate(S, rem);
  assert.equal(K.contents(S, d).length, 3);
  assert.notEqual(K.contents(S, d)[0], K.contents(S, rem)[0]);
  K.remove(S, w, [1]);
  assert.equal(K.contents(S, w).length, 2);
});

test('cycles are detected', () => {
  const S = fresh();
  const p = K.instantiate(S, 'score');
  user(S, p).catalog = true;
  const w = K.instantiate(S, p);
  assert.ok(!K.hasCycle(S, w));
  K.set(S, p, 'contents', [w]); // p contains its own derivative
  assert.ok(K.hasCycle(S, w));
});

test('duration ranges (spec 10.5)', () => {
  const S = fresh();
  assert.deepEqual(K.range(S, 'bell:temple'), { min: 0, max: 0 });
  assert.deepEqual(K.range(S, 'silence:4'), { min: 240, max: 240 });
  assert.deepEqual(K.range(S, 'silence:2-5'), { min: 120, max: 300 });
  assert.deepEqual(K.range(S, 'silence:fill'), { min: 0, max: Number.POSITIVE_INFINITY });
  assert.deepEqual(K.range(S, 'score:reminders'), { min: 0, max: 20 * MIN });
  const w = K.instantiate(S, 'score:reminders');
  K.set(S, w, 'repeat', 'fill');
  assert.deepEqual(K.range(S, w), { min: 0, max: Number.POSITIVE_INFINITY });
});

test('"as many as fit" survives being kept (JSON) and undone', () => {
  const S = fresh();
  const w = K.instantiate(S, 'score:reminders');
  K.set(S, w, 'repeat', 'fill');
  const back = K.createStore(structuredClone(builtins), JSON.parse(JSON.stringify(S.user)) as Record<string, Obj>);
  assert.equal(K.repeatOf(back, w), 'fill');
});

// the spec's §15 example
function morning(S: Store): string {
  const w = K.instantiate(S, 'score');
  [
    'bell:temple',
    'text:half',
    'silence:half',
    'image:two',
    'silence:2',
    'score:reminders',
    'silence:fill',
    'bell:bowl',
  ].forEach((p, i) => {
    K.insert(S, w, [], i, p);
  });
  return w;
}
const times = (L: Layout): number[] => L.events.filter((e) => e.kind === 'bell').map((e) => e.t);

test('§15: thirty minutes', () => {
  const S = fresh();
  const w = morning(S);
  const L = K.layout(S, w, exactly(30 * MIN), { ...atMin, pick: () => 0 });
  assert.deepEqual(times(L), [0, 6.5 * MIN, 10.5 * MIN, 14.5 * MIN, 18.5 * MIN, 22.5 * MIN, 30 * MIN]);
  const text = L.events.find((e) => e.kind === 'text');
  const img = L.events.find((e) => e.kind === 'image');
  assert.equal(text?.t, 0);
  assert.equal(img?.t, 30);
  assert.equal(text?.choice, 'Breathe.');
  // the editor sees the same, without drawing
  const E = K.layout(S, w, exactly(30 * MIN));
  const rem = kid(E.item, 5);
  const fill = kid(E.item, 6);
  const close = kid(E.item, 7);
  assert.equal(rem.t, 150);
  assert.equal(rem.iterations, 5);
  assert.equal(rem.len, 20 * MIN);
  assert.equal(fill.t, 22.5 * MIN);
  assert.equal(fill.len, 7.5 * MIN);
  assert.equal(close.t, 30 * MIN);
  assert.equal(L.closingAt, 30 * MIN, 'the closing bell is the closing');
});

test('closingAt: the end-anchored tail after something elastic; none when all is fixed', () => {
  const S = fresh();
  // fixed silence then a bell after a fill: the closing is both (the wait is part of it)
  const w = K.instantiate(S, 'score');
  K.insert(S, w, [], 0, K.instantiate(S, 'bell:bowl'));
  K.insert(S, w, [], 1, K.instantiate(S, 'silence:fill'));
  K.insert(S, w, [], 2, K.instantiate(S, 'silence:4'));
  K.insert(S, w, [], 3, K.instantiate(S, 'bell:temple'));
  const L = K.layout(S, w, exactly(10 * MIN), atMin);
  assert.equal(L.closingAt, 6 * MIN);
  // nothing elastic: no closing to go to
  const f = K.instantiate(S, 'score');
  K.insert(S, f, [], 0, K.instantiate(S, 'silence:4'));
  K.insert(S, f, [], 1, K.instantiate(S, 'bell:temple'));
  const F = K.layout(S, f, exactly(0), atMin);
  assert.equal(F.closingAt, null);
});

test('§15: shorter, fewer reminders; short of time, one still plays', () => {
  const S = fresh();
  const w = morning(S);
  assert.deepEqual(times(K.layout(S, w, exactly(15 * MIN), atMin)), [0, 6.5 * MIN, 10.5 * MIN, 14.5 * MIN, 15 * MIN]);
  const [open, reminder = 0, close] = times(K.layout(S, w, exactly(5 * MIN), atMin));
  assert.deepEqual([open, close], [0, 5 * MIN]);
  assert.ok(reminder > 4 * MIN && reminder < 5 * MIN - 0.5, `the one reminder, clear of the closing bell: ${reminder}`);
});

test('required time and overflow (spec 14)', () => {
  const S = fresh();
  const w = morning(S);
  const L = K.layout(S, w, exactly(60));
  // its silences shorten, so nothing is required
  assert.equal(L.required, 0);
  assert.ok(L.fits);
  assert.equal(L.length, 60);
  // the waits between strikes cannot: three bells need two seconds
  const bells = K.instantiate(S, 'score');
  ['bell:temple', 'bell:temple', 'bell:bowl', 'silence:fill'].forEach((p, i) => {
    K.insert(S, bells, [], i, p);
  });
  assert.equal(K.layout(S, bells, exactly(1)).required, 2);
  assert.ok(!K.layout(S, bells, exactly(1)).fits);
  assert.ok(K.layout(S, bells, exactly(2)).fits);
});

test('closing content is anchored to the end without a fill (spec 13)', () => {
  const S = fresh();
  const w = K.instantiate(S, 'score');
  ['bell:temple', 'score:reminders', 'bell:bowl'].forEach((p, i) => {
    K.insert(S, w, [], i, p);
  });
  const t = times(K.layout(S, w, exactly(30 * MIN), atMin));
  assert.equal(t.at(-1), 30 * MIN);
  assert.equal(t.length, 7); // opening, five reminders, closing
});

test('random lengths: drawn at play, unknown in the editor, tail still known (spec 10.4, 27.3)', () => {
  const S = fresh();
  const w = K.instantiate(S, 'score');
  ['bell:temple', 'silence:2-5', 'bell:temple', 'silence:fill', 'bell:bowl'].forEach((p, i) => {
    K.insert(S, w, [], i, p);
  });
  const E = K.layout(S, w, exactly(20 * MIN));
  assert.equal(kid(E.item, 2).t, null, 'after a random silence the time is unknown');
  assert.equal(kid(E.item, 3).known, false, 'so is the fill');
  assert.equal(kid(E.item, 4).t, 20 * MIN, 'the closing bell is known');
  assert.deepEqual(times(K.layout(S, w, exactly(20 * MIN), { draw: () => 200 })), [0, 200, 20 * MIN]);
});

test('random iterations are drawn each time and start only if they fit', () => {
  const S = fresh();
  const rem = K.instantiate(S, 'score');
  K.insert(S, rem, [], 0, 'silence:2-5');
  K.insert(S, rem, [], 1, 'bell:temple');
  K.set(S, rem, 'repeat', 'fill');
  user(S, rem).catalog = true;
  const w = K.instantiate(S, 'score');
  ['bell:temple', rem, 'bell:bowl'].forEach((p, i) => {
    K.insert(S, w, [], i, p);
  });
  let n = 0;
  const draws = [120, 300, 240];
  const L = K.layout(S, w, exactly(10 * MIN), { draw: () => draws[n++ % 3] ?? 0 });
  assert.deepEqual(times(L), [0, 120, 420, 10 * MIN]);
});

test('inside an iteration: fills take nothing, inner repeats run their limit', () => {
  const S = fresh();
  const inner = K.instantiate(S, 'score');
  K.insert(S, inner, [], 0, 'bell:temple');
  K.insert(S, inner, [], 1, 'silence:fill');
  K.set(S, inner, 'repeat', 2);
  user(S, inner).catalog = true;
  const outer = K.instantiate(S, 'score');
  K.insert(S, outer, [], 0, inner);
  K.insert(S, outer, [], 1, 'silence:4');
  K.set(S, outer, 'repeat', 3);
  user(S, outer).catalog = true;
  const w = K.instantiate(S, 'score');
  K.insert(S, w, [], 0, outer);
  assert.deepEqual(times(K.layout(S, w, exactly(10 * MIN), atMin)), [0, 0, 240, 240]);
});

test('an empty unbounded repeat does not run forever', () => {
  const S = fresh();
  const r = K.instantiate(S, 'score');
  K.set(S, r, 'repeat', 'fill');
  user(S, r).catalog = true;
  const w = K.instantiate(S, 'score');
  K.insert(S, w, [], 0, r);
  assert.equal(kid(K.layout(S, w, exactly(600), atMin).item, 0).iterations, 1);
});

test('remove from catalog keeps what derivatives sound like, and their own names', () => {
  const S = fresh();
  const kept = K.instantiate(S, 'bell:temple');
  K.set(S, kept, 'force', -18);
  K.set(S, kept, 'name', 'Quiet');
  user(S, kept).catalog = true;
  const d = K.instantiate(S, kept);
  const named = K.instantiate(S, kept);
  K.set(S, named, 'name', 'Mine');
  K.removeFromCatalog(S, kept);
  assert.equal(K.obj(S, d).proto, 'bell:temple');
  assert.equal(K.resolve(S, d, 'force'), -18);
  assert.equal(K.displayName(S, named), 'Mine');
});

test('remove from catalog gives every derivative children of its own', () => {
  const S = fresh();
  const kept = K.instantiate(S, 'score:reminders');
  K.localize(S, kept);
  user(S, kept).catalog = true;
  const d1 = K.instantiate(S, kept);
  const d2 = K.instantiate(S, kept);
  K.removeFromCatalog(S, kept);
  const c1 = K.contents(S, d1);
  const c2 = K.contents(S, d2);
  assert.equal(c1.length, 2);
  assert.ok(
    c1.every((c) => !c2.includes(c)),
    'no child is shared',
  );
  K.set(S, K.reach(S, d1, [1]), 'force', -30);
  assert.equal(K.resolve(S, K.reach(S, d2, [1]), 'force'), -6);
});

test('rebase keeps the kind: nothing but the root decides it', () => {
  const S = fresh();
  const b = K.instantiate(S, 'bell:temple');
  K.rebase(S, b, 'bell:bowl');
  assert.equal(K.basedOn(S, b), 'bell:bowl');
  assert.throws(() => K.rebase(S, b, 'text:half'), /cannot be based on/);
  assert.equal(K.kindOf(S, b), 'bell');
});

test('a chain that does not end is an error, not a silent stop', () => {
  const S = fresh();
  const a = K.instantiate(S, 'bell:temple');
  const b = K.instantiate(S, a);
  user(S, a).proto = b;
  assert.throws(() => K.resolve(S, b, 'force'), /does not end/);
});

test('playing keeps what was chosen for each moment, as its event plays it', () => {
  const S = fresh();
  const text = K.instantiate(S, 'text');
  K.set(S, text, 'choices', ['one', 'two', 'three']);
  const lone = K.instantiate(S, 'text');
  K.set(S, lone, 'choices', ['only']);
  const image = K.instantiate(S, 'image');
  K.set(S, image, 'choices', [{ name: 'hills', src: 'asset:h' }]);
  const sound = K.instantiate(S, 'sound');
  K.set(S, sound, 'choices', [
    { name: 'a', src: 'asset:a', duration: 5 },
    { name: 'b', src: 'asset:b', duration: 7 },
  ]);
  const w = K.instantiate(S, 'score');
  for (const [i, id] of [text, lone, image, sound, 'bell:temple'].entries()) K.insert(S, w, [], i, id);
  const L = K.layout(S, w, exactly(0), { draw: (_, r) => r.max, pick: (_, n) => n - 1 });
  const moments = kids(L.item).slice(0, 4);
  assert.deepEqual(
    moments.map((c) => c.choice),
    ['three', 'only', { name: 'hills', src: 'asset:h' }, { name: 'b', src: 'asset:b', duration: 7 }],
  );
  for (const c of moments)
    assert.deepEqual(L.events.find((e) => e.id === c.id)?.choice, c.choice, `${c.kind}: its event plays what it keeps`);
  // not playing (the editor's layout), nothing is chosen
  assert.ok(kids(K.layout(S, w, exactly(0)).item).every((c) => c.choice === undefined));
});

test('a sound lasts as long as the file chosen', () => {
  const S = fresh();
  const s = K.instantiate(S, 'sound');
  K.set(S, s, 'choices', [
    { name: 'short', src: 'asset:a', duration: 30 },
    { name: 'long', src: 'asset:b', duration: 600 },
  ]);
  const w = K.instantiate(S, 'score');
  K.insert(S, w, [], 0, s);
  K.insert(S, w, [], 1, 'bell:temple');
  for (const pick of [0, 1]) {
    const L = K.layout(S, w, exactly(0), { draw: (_, r) => r.max, pick: () => pick });
    const sound = L.events.find((e) => e.kind === 'sound');
    const bell = L.events.find((e) => e.kind === 'bell');
    const file = sound?.choice as Media | undefined;
    assert.ok(file);
    assert.equal(bell?.t, file.duration, `the bell after ${file.name}`);
  }
});

test('saving a draft makes it yours, itself; names are unique in a kind', () => {
  const S = fresh();
  const w = K.instantiate(S, 'score:reminders');
  user(S, w).draft = true;
  assert.throws(() => K.saveAt(S, w, [], 'Reminders'), /taken\. Try Reminders 2/);
  assert.throws(() => K.saveAt(S, w, [], '  '), /needs a name/);
  const at = K.saveAt(S, w, [], 'Mine');
  assert.equal(at.root, w, 'no swap: the draft itself is now yours');
  assert.ok(K.isCatalog(S, w));
  assert.equal(user(S, w).draft, undefined);
  assert.equal(K.freeName(S, 'score', 'Mine'), 'Mine 2');
  assert.equal(K.freeName(S, 'bell', 'Mine'), 'Mine', 'unique within a kind');
  // something inside is saved as a new one of yours, and its place gets an instance of it
  const inner = K.saveAt(S, w, [0], 'My quiet');
  const placed = K.at(S, w, inner.path ?? []) ?? '';
  assert.equal(K.displayName(S, K.obj(S, placed).proto ?? ''), 'My quiet');
  // duplicate: a new one of yours, with the next free name
  const copy = K.duplicateYours(S, w);
  assert.equal(K.displayName(S, copy), 'Mine 2');
  assert.ok(K.isCatalog(S, copy));
});

test('Restore, the whole of it: back to its prototype as built; yours keep their name', () => {
  const S = fresh();
  const d = K.instantiate(S, 'score:reminders');
  K.set(S, d, 'repeat', 3);
  assert.ok(K.restorable(S, d));
  K.restoreAll(S, d);
  assert.equal(K.isModified(S, d), false);
  const mine = K.instantiate(S, 'score:reminders');
  K.saveAt(S, mine, [], 'Mine');
  assert.equal(K.restorable(S, mine), false, 'a name of yours is not a change to restore');
  K.set(S, mine, 'repeat', 3);
  K.restoreAll(S, mine);
  assert.equal(K.displayName(S, mine), 'Mine');
  assert.equal(K.restorable(S, mine), false);
});

test('an unchanged draft is not kept; a changed one is', () => {
  const S = fresh();
  const a = K.instantiate(S, 'score:reminders');
  const b = K.instantiate(S, 'score:reminders');
  user(S, a).draft = true;
  user(S, b).draft = true;
  K.set(S, b, 'repeat', 3);
  K.collect(S, []);
  assert.equal(K.get(S, a), null);
  assert.ok(K.get(S, b));
});

test('a name typed is kept as typed, even when it is the prototype’s', () => {
  const S = fresh();
  const a = K.instantiate(S, 'silence:4');
  K.set(S, a, 'duration', { min: 120, max: 120 });
  K.set(S, a, 'name', K.displayName(S, 'silence:4'));
  assert.equal(K.displayName(S, a), K.displayName(S, 'silence:4'));
});

test('moving a score inside itself is refused, not a silent nothing', () => {
  const S = fresh();
  const w = K.instantiate(S, 'score');
  const inner = K.instantiate(S, 'score');
  K.insert(S, w, [], 0, inner);
  assert.throws(() => K.move(S, w, [0], [0], 0), /inside itself/);
});

test('lengths in hours, minutes and seconds, typed and said', () => {
  const cases: [string, number][] = [
    ['1 h 30 min', 5400],
    ['1h30m', 5400],
    ['2 hours', 7200],
    ['1.5 h', 5400],
    ['90 min', 5400],
    ['45 s', 45],
    ['1 h 5 min 10 s', 3910],
    ['1:30:00', 5400],
    ['2:30', 150],
    ['20', 1200],
  ];
  for (const [text, sec] of cases) assert.equal(K.parseSeconds(text), sec, text);
  for (const bad of ['', 'soon', '5 parsecs', '1 h and', '1:2:3:4']) assert.equal(K.parseSeconds(bad), null, bad);
  assert.equal(K.fmtSeconds(3910), '1h 5m 10s');
  assert.equal(K.fmtSeconds(7200), '2h');
  assert.equal(K.fmtSeconds(125), '2m 5s');
  assert.equal(K.fmtSeconds(5), '5s');
  assert.equal(K.fmtClock(0), '0m:00s');
  assert.equal(K.fmtClock(65), '1m:05s');
  assert.equal(K.fmtClock(3605), '1h:00m:05s');
  assert.equal(K.parseSeconds('1h:00m:05s'), 3605);
  assert.equal(K.parseSeconds('1m 5s'), 65);
  // what is said can be typed back
  for (const sec of [5, 60, 125, 3600, 3910, 5400, 36000]) assert.equal(K.parseSeconds(K.fmtSeconds(sec)), sec);
});

test("a breath's voice is ocean unless set, inherits like its timings, and is one of two", () => {
  const S = fresh();
  S.builtin['breath:box'] = {
    id: 'breath:box',
    proto: 'breath',
    own: { name: 'Box', inhale: 4, holdIn: 4, exhale: 4, holdOut: 4 },
    catalog: true,
  };
  assert.equal(K.resolve(S, 'breath:box', 'voice'), 'ocean', 'the default');
  const mine = K.instantiate(S, 'breath:box');
  assert.equal(K.resolve(S, mine, 'voice'), 'ocean', 'inherited');
  K.set(S, mine, 'voice', 'person');
  assert.equal(K.resolve(S, mine, 'voice'), 'person');
  assert.equal(K.resolve(S, 'breath:box', 'voice'), 'ocean', 'its prototype is untouched');
  assert.ok(K.propError('breath', 'voice', 'whale'), 'only ocean or person');
  assert.ok(K.propError('bell', 'voice', 'ocean'), 'only a breath has a voice');
});

test("a built-in's parts are not your changes: a draft's copy of one changes only what you change", () => {
  const S = fresh();
  const w = K.instantiate(S, 'score:reminders');
  // change the silence; the bell beside it (a built-in's own part, force -6) is untouched
  K.set(S, K.reach(S, w, [0]), 'duration', { min: 60, max: 60 });
  const bell = K.reach(S, w, [1]);
  assert.equal(K.resolve(S, bell, 'force'), -6);
  assert.deepEqual(K.changedKeys(S, bell), [], 'the built-in part, copied, is not changed');
  K.set(S, bell, 'force', -20);
  K.restore(S, bell, 'force');
  assert.equal(K.resolve(S, bell, 'force'), -6, 'restoring goes back to the part as built');
  assert.equal(K.basedOn(S, bell), 'bell:temple');
});

test('a duration is typed as it is shown: exact, a range, or fill', () => {
  assert.deepEqual(K.parseDuration('20m'), { min: 1200, max: 1200 });
  assert.deepEqual(K.parseDuration('1h 30m'), { min: 5400, max: 5400 });
  // a bare left end takes the right end's unit
  assert.deepEqual(K.parseDuration('5–10m'), { min: 300, max: 600 });
  assert.deepEqual(K.parseDuration('30-45s'), { min: 30, max: 45 });
  assert.deepEqual(K.parseDuration('5m to 10m'), { min: 300, max: 600 });
  // put in order; the same at both ends is exact
  assert.deepEqual(K.parseDuration('10–5m'), { min: 300, max: 600 });
  assert.deepEqual(K.parseDuration('5–5m'), { min: 300, max: 300 });
  assert.equal(K.parseDuration('fill'), 'fill');
  assert.equal(K.parseDuration('soon'), null);
  // what is shown reads back as itself
  for (const v of [
    { min: 300, max: 600 },
    { min: 30, max: 45 },
    { min: 5400, max: 5400 },
  ] as const)
    assert.deepEqual(K.parseDuration(K.fmtDuration(v)), v);
  assert.equal(K.durationHint('score'), '20m, or 5–10m for a range, or ∞');
  assert.ok(K.takesDuration('silence', { min: 5, max: 10 }));
  assert.ok(K.takesDuration('score', { min: 5, max: 10 }));
});

test('a practice of a range: laid out at its longest with its fills unknown, fits at its shortest, drawn when played', () => {
  const S = fresh();
  const p = K.instantiate(S, 'score');
  K.set(S, p, 'contents', [
    K.instantiate(S, 'bell:bowl'),
    K.instantiate(S, 'silence:fill'),
    K.instantiate(S, 'silence:2'),
    K.instantiate(S, 'bell:bowl'),
  ]);
  K.set(S, p, 'duration', { min: 1200, max: 1800 });
  const L = K.layout(S, p, { min: 1200, max: 1800 });
  assert.ok(L.fits);
  assert.equal(L.item.known, false);
  assert.deepEqual(L.item.lenRange, { min: 1200, max: 1800 });
  const fill = L.item.children?.find((c) => c.kind === 'fill');
  assert.equal(fill?.known, false);
  assert.equal((fill?.lenRange?.max ?? 0) - (fill?.lenRange?.min ?? 0), 600);
  const played = K.layout(S, p, { min: 1200, max: 1800 }, { draw: (_, r) => r.min });
  assert.equal(played.length, 1200);
  const brief = K.layout(S, p, { min: 60, max: 1800 }, { draw: (_, r) => r.min });
  assert.equal(brief.length, 60, 'drawn too short for its two minutes, they shorten');
});

test("saved before version 5: length is read as duration, an object's own and a sound's", () => {
  const own = K.renameDuration({
    name: 'x',
    length: { min: 5, max: 9 },
    choices: [{ name: 'a', src: 'asset:a', length: 12 }, 'line'],
  });
  assert.deepEqual(own, {
    name: 'x',
    duration: { min: 5, max: 9 },
    choices: [{ name: 'a', src: 'asset:a', duration: 12 }, 'line'],
  });
});

test('based on another: a name you gave it stays; one it inherited follows the new one', () => {
  const S = fresh();
  const mine = K.instantiate(S, 'silence:4');
  K.set(S, mine, 'name', 'My quiet');
  K.set(S, mine, 'duration', { min: 60, max: 60 });
  K.rebase(S, mine, 'silence:2');
  assert.equal(K.resolve(S, mine, 'name'), 'My quiet');
  assert.deepEqual(K.resolve(S, mine, 'duration'), { min: 120, max: 120 });
  const plain = K.instantiate(S, 'silence:4');
  K.rebase(S, plain, 'silence:2');
  assert.equal(K.resolve(S, plain, 'name'), 'Two minutes');
});

test('based on another: notes you wrote stay too, and on one of yours name and notes are not changes', () => {
  const S = fresh();
  const mine = K.instantiate(S, 'silence:4');
  K.set(S, mine, 'name', 'Evening quiet');
  K.set(S, mine, 'notes', 'After work.');
  K.rebase(S, mine, 'silence:2');
  assert.equal(K.resolve(S, mine, 'notes'), 'After work.');
  assert.equal(K.resolve(S, mine, 'name'), 'Evening quiet');
  K.obj(S, mine).catalog = true;
  assert.equal(K.restorable(S, mine), false);
  // Restore takes it back to its base as built, keeping what you wrote
  K.set(S, mine, 'duration', { min: 30, max: 30 });
  K.restoreAll(S, mine);
  assert.deepEqual(K.obj(S, mine).own, { name: 'Evening quiet', notes: 'After work.' });
});

test('a repeat saved as many as fit ("all", before version 6) reads as fill', () => {
  assert.deepEqual(K.fillRepeat({ repeat: 'all', name: 'x' }), { repeat: 'fill', name: 'x' });
  assert.deepEqual(K.fillRepeat({ repeat: 3 }), { repeat: 3 });
});

test('fill is typed the same way for a duration and a repeat: fill, ∞, all', () => {
  for (const w of ['fill', '∞', 'all', ' FILL ']) {
    assert.equal(K.parseDuration(w), 'fill');
    assert.equal(K.parseRepeat(w), 'fill');
  }
  assert.equal(K.parseRepeat('3×'), 3);
  assert.equal(K.parseRepeat('1'), null);
  assert.equal(K.parseRepeat('0'), undefined);
});

const forever = exactly(Number.POSITIVE_INFINITY);
test('open: a piece played alone has no end; its fill is forever, and what follows never comes', () => {
  const S = fresh();
  const w = K.instantiate(S, 'score');
  K.insert(S, w, [], 0, 'bell:temple');
  K.insert(S, w, [], 1, 'silence:fill');
  K.insert(S, w, [], 2, 'bell:bowl');
  const L = K.layout(S, w, forever, { ...atMin, pick: () => 0 });
  assert.ok(L.fits);
  assert.equal(L.length, Number.POSITIVE_INFINITY);
  assert.deepEqual(times(L), [0]);
  const E = K.layout(S, w, forever);
  assert.equal(kid(E.item, 1).len, Number.POSITIVE_INFINITY);
  assert.equal(kid(E.item, 2).t, Number.POSITIVE_INFINITY);
  assert.equal(K.fmtClock(Number.POSITIVE_INFINITY), '∞');
});

test('open: as many as fit runs forever; playing, it is laid out to a horizon, editing, one run', () => {
  const S = fresh();
  const piece = K.instantiate(S, 'score');
  K.insert(S, piece, [], 0, 'bell:temple');
  K.insert(S, piece, [], 1, 'silence:2-5');
  K.set(S, piece, 'repeat', 'fill');
  const w = K.instantiate(S, 'score');
  K.insert(S, w, [], 0, piece);
  K.insert(S, w, [], 1, 'bell:bowl');
  const E = kid(K.layout(S, w, forever).item, 0);
  assert.equal(E.len, Number.POSITIVE_INFINITY);
  assert.equal(E.iterations, Number.POSITIVE_INFINITY);
  assert.equal(E.runs?.length, 1);
  const L = K.layout(S, w, forever, { ...atMin, pick: () => 0 });
  assert.equal(L.length, Number.POSITIVE_INFINITY);
  const t = times(L);
  assert.ok(t.length > 300 && (t.at(-1) ?? 0) >= 11 * 3600, 'struck through the horizon');
  assert.ok(t.every(Number.isFinite), 'the closing bell never comes');
});

test('civil times and dates: 7:30am, 12pm, Dec 1 2026, Dec 1 within its year', () => {
  assert.equal(K.fmtCivil(new Date(2026, 11, 1, 7, 30)), '7:30am');
  assert.equal(K.fmtCivil(new Date(2026, 11, 1, 12, 0)), '12pm');
  assert.equal(K.fmtCivil(new Date(2026, 11, 1, 0, 5)), '12:05am');
  assert.equal(K.fmtCivil(new Date(2026, 11, 1, 16, 5)), '4:05pm');
  assert.equal(K.fmtDate(new Date(2026, 11, 1)), 'Dec 1 2026');
  assert.equal(K.fmtDate(new Date(2026, 11, 1), 2026), 'Dec 1');
});

test('short of time, every silence keeps the same part of its length, and no line or repeat is lost', () => {
  const S = fresh();
  const w = K.instantiate(S, 'score');
  ['silence:2', 'bell:temple', 'silence:4', 'bell:bowl', 'silence:fill', 'bell:temple'].forEach((p, i) => {
    K.insert(S, w, [], i, p);
  });
  // room for all: each is what it says
  assert.deepEqual(times(K.layout(S, w, exactly(10 * MIN), atMin)), [2 * MIN, 6 * MIN, 10 * MIN]);
  // half of what is asked (two minutes, four, and ten seconds for the fill)
  assert.deepEqual(times(K.layout(S, w, exactly(185), atMin)), [60, 180, 185]);
  // two repeats: the first leaves room for one run of the second
  const two = K.instantiate(S, 'score');
  ['score:reminders', 'score:reminders'].forEach((p, i) => {
    K.insert(S, two, [], i, p);
  });
  const L = K.layout(S, two, exactly(12 * MIN));
  assert.deepEqual(
    L.item.children?.map((c) => c.iterations),
    [2, 1],
  );
});
