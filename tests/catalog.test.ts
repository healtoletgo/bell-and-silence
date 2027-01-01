// The built-in catalog: every object derives from a kind, and every practice lays out.
import assert from 'node:assert/strict';
import test from 'node:test';
import { builtins } from '../src/catalog.ts';
import { compile, MALLET_BOUNDS, POSITIVE_SHAPING } from '../src/engine/index.ts';
import { BUILT_IN } from '../src/presets.ts';
import * as K from '../src/score/index.ts';
import { TURNING_WORDS } from '../src/turning-words.ts';

/** A duration of exactly this many seconds. */
const exactly = (s: number): { min: number; max: number } => ({ min: s, max: s });

test('every built-in derives from a kind, and every practice fits its own length', () => {
  const S = K.createStore(builtins);
  for (const o of builtins) assert.ok(K.kindOf(S, o.id), `${o.id} has a kind`);
  for (const o of builtins) {
    if (!o.catalog || K.kindOf(S, o.id) !== 'score') continue;
    const len = K.exactOf(S, o.id) ?? 0;
    const L = K.layout(S, o.id, exactly(len), { draw: (_, r) => r.max, pick: () => 0 });
    assert.ok(L.fits, `${o.id} fits ${len} s`);
    if (L.elastic) assert.ok(Math.abs(L.length - len) < 1e-6, `${o.id} lasts ${L.length} s, not ${len}`);
  }
});

test('every built-in value is one its kind can have (the property table holds)', () => {
  const S = K.createStore(builtins);
  for (const o of builtins) {
    const kind = K.kindOf(S, o.id);
    assert.ok(kind, o.id);
    for (const [key, v] of Object.entries(o.own))
      assert.equal(K.propError(kind, key as K.PropKey, v), null, `${o.id}.${key}`);
  }
});

test('a built-in bell object plays exactly as its preset (one conversion, no drift)', () => {
  const S = K.createStore(builtins);
  for (const p of BUILT_IN) {
    const q = K.patchOf(S, `bell:${p.bell.id}`);
    const a = compile(p, 48000);
    const b = compile(q, 48000);
    assert.deepEqual([...b.freq], [...a.freq], p.bell.id);
    assert.deepEqual(
      b.gain.map((g) => [...g]),
      a.gain.map((g) => [...g]),
      p.bell.id,
    );
    assert.equal(b.length, a.length, p.bell.id);
    assert.equal(q.bell.name, p.bell.name, 'the object names the bell');
  }
});

test('applyPatch writes only what differs from the prototype, and Restore is setting it back', () => {
  const S = K.createStore(structuredClone(builtins));
  const id = K.instantiate(S, 'bell:earth');
  const p = K.patchOf(S, id);
  K.applyPatch(S, id, p);
  assert.deepEqual(Object.keys(K.obj(S, id).own), [], 'an unchanged patch changes nothing');
  K.applyPatch(S, id, {
    ...p,
    shaping: { ...p.shaping, ring: 42 },
    mallet: p.mallet && { ...p.mallet, strengthDb: -12 },
  });
  assert.deepEqual(Object.keys(K.obj(S, id).own).sort(), ['force', 'ring']);
  K.applyPatch(S, id, p);
  assert.deepEqual(Object.keys(K.obj(S, id).own), [], 'back to the prototype is a Restore');
  const named = K.patchOf(S, id);
  named.bell.name = 'Mine';
  K.applyPatch(S, id, named);
  assert.equal(K.obj(S, id).own.name, 'Mine');
  assert.equal(K.obj(S, id).own.bell, undefined, 'the name is the object’s, not the bell’s');
});

test('version 1 objects migrate: ranges, choices, the mallet, the name', () => {
  const m = K.migrateOwn({
    length: 30,
    texts: ['a'],
    mallet: { contactDurationSeconds: 0.004, shapeExponent: 2 },
    bell: { name: 'Old', modes: [] },
  });
  assert.deepEqual(m, {
    length: { min: 30, max: 30 },
    choices: ['a'],
    contact: 0.004,
    shape: 2,
    name: 'Old',
    bell: { name: '', modes: [] },
  });
  assert.deepEqual(K.migrateOwn({ images: ['data:x', { asset: 'a1', name: 'p.jpg' }] })['choices'], [
    { name: '', src: 'data:x' },
    { name: 'p.jpg', src: 'asset:a1' },
  ]);
  assert.deepEqual(K.migrateOwn({ sounds: [{ asset: 's', name: 's.mp3', length: 9 }] })['choices'], [
    { name: 's.mp3', src: 'asset:s', length: 9 },
  ]);
});

test('migration keeps a bell’s name when the object’s own is empty', () => {
  assert.equal(K.migrateOwn({ name: '', bell: { name: 'Old' } })['name'], 'Old');
});

test('the property table and the engine agree on the mallet and on what must be above zero', () => {
  for (const [k, b] of Object.entries(MALLET_BOUNDS)) {
    const g = K.PROPS[k as 'force'];
    assert.ok(g(b.min) && g(b.max) && !g(b.min - 1) && !g(b.max + 1), k);
  }
  for (const k of POSITIVE_SHAPING) assert.ok(K.PROPS[k](1) && !K.PROPS[k](0) && K.PROPS[k](null), k);
});

test('hearts: a rate of 0 is no heartbeat, a heart takes no time, and Breathe has one', () => {
  const S = K.createStore(builtins);
  assert.equal(K.kindOf(S, 'heart:calm'), 'heart');
  assert.deepEqual(K.heartOf(S, 'heart:calm'), { rate: 56, variability: 60, coherence: 0.9 });
  assert.equal(K.heartOf(S, 'heart:none'), null, 'No heartbeat');
  assert.equal(K.propError('heart', 'rate', 20), 'that is not a rate', 'between none and 40 is not a rate');
  assert.equal(K.propError('heart', 'rate', 0), null);
  assert.equal(K.propError('breath', 'rate', 60), 'a breath has no rate');
  const L = K.layout(S, 'score:breathe', { min: 300, max: 300 }, K.BY_CHANCE);
  const heart = L.events.find((e) => e.kind === 'heart');
  const breath = L.events.find((e) => e.kind === 'breath');
  assert.ok(heart && breath && heart.t === breath.t, 'the heart comes in with the breath, taking no time');
});

test('every scene is met in the library, each practice opening on its own; a new practice is dark', () => {
  const S = K.createStore(builtins);
  const practices = Object.values(S.builtin).filter(
    (o) => o.catalog && K.kindOf(S, o.id) === 'score' && !K.isPiece(S, o.id),
  );
  const scenes = new Set<string>();
  for (const p of practices) {
    // each part is an instance; what it is based on is the catalog's scene
    const images = K.contents(S, p.id).filter((c) => K.kindOf(S, c) === 'image');
    assert.ok(images.length > 0, `${p.id} has a scene`);
    for (const c of images) scenes.add(K.basedOn(S, c) ?? c);
  }
  for (const id of ['image:hills', 'image:ocean', 'image:mountains', 'image:space', 'image:earth'])
    assert.ok(scenes.has(id), `some practice shows ${id}`);
  assert.ok(
    K.contents(S, 'score:loving-kindness').some((c) => K.basedOn(S, c) === 'image:earth'),
    'Loving-kindness is the Earth',
  );
  assert.deepEqual(
    K.contents(S, 'score:new-practice').filter((c) => K.kindOf(S, c) === 'image'),
    [],
    'a new practice plays on darkness',
  );
});

test('Turning words: a word a minute, by chance, and the closing bell on time', () => {
  const S = K.createStore(builtins);
  const total = 12 * 60;
  const L = K.layout(S, 'score:turning-words', { min: total, max: total }, K.BY_CHANCE);
  const said = L.events.filter((e) => e.kind === 'text');
  assert.equal(said.length, 12);
  for (const m of said) assert.ok(TURNING_WORDS.includes(String(m.choice)), String(m.choice));
  assert.equal(new Set(TURNING_WORDS).size, TURNING_WORDS.length);
  assert.equal(L.events.filter((e) => e.kind === 'bell').at(-1)?.t, total);
});

test('every listed practice still works in half a minute: all it says, its bells apart, its end on time', () => {
  const S = K.createStore(builtins);
  for (const o of builtins) {
    if (!o.catalog || K.kindOf(S, o.id) !== 'score' || K.isPiece(S, o.id)) continue;
    const long = K.layout(S, o.id, exactly(60 * 60), K.BY_CHANCE);
    const L = K.layout(S, o.id, exactly(30), K.BY_CHANCE);
    assert.ok(L.fits && Math.abs(L.length - 30) < 1e-6, `${o.id} lasts ${L.length} s`);
    const kinds = (x: K.Layout): string[] => [...new Set(x.events.map((e) => e.kind))].sort();
    assert.deepEqual(kinds(L), kinds(long), `${o.id} has all it has in an hour`);
    const bells = L.events.filter((e) => e.kind === 'bell').map((e) => e.t);
    bells.forEach((t, i) => {
      assert.ok(i === 0 || t - (bells[i - 1] ?? 0) >= 1 - 1e-6, `${o.id}: bells at ${bells.join(', ')}`);
    });
  }
});

test('the library is seven practices, in order', () => {
  const S = K.createStore(builtins);
  const listed = builtins.filter((o) => o.catalog && K.kindOf(S, o.id) === 'score' && !K.isPiece(S, o.id));
  assert.deepEqual(
    listed.map((o) => K.resolve(S, o.id, 'name')),
    ['Sit', 'Breathe', 'Micropractices', 'Buddhist passages', 'Turning words', 'Loving-kindness', 'Mindfulness bell'],
  );
});

test('Loving-kindness: every line comes with a bell, at any length', () => {
  const S = K.createStore(builtins);
  for (const min of [0.5, 1, 5, 12, 40]) {
    const L = K.layout(S, 'score:loving-kindness', { min: min * 60, max: min * 60 }, K.BY_CHANCE);
    const bells = L.events.filter((e) => e.kind === 'bell').map((e) => e.t);
    const lines = L.events.filter((e) => e.kind === 'text').map((e) => e.t);
    assert.equal(lines.length, 6);
    // the five wishes, each from its line to the next bell, have the same time
    const shares = lines.slice(1).map((t) => (bells.find((b) => b > t) ?? 0) - t);
    assert.ok(Math.max(...shares) - Math.min(...shares) < 1e-6, `at ${min} min the wishes have ${shares.join(', ')} s`);
    for (const t of lines) assert.ok(bells.includes(t), `a bell at ${t} s`);
    assert.ok(Math.abs((bells.at(-1) ?? 0) - min * 60) < 1e-6);
  }
});

test('every listed practice says what it is in one short line, and how to do it after', () => {
  const S = K.createStore(builtins);
  for (const o of builtins.filter((x) => x.catalog && K.kindOf(S, x.id) === 'score' && !K.isPiece(S, x.id))) {
    const all = (K.resolve(S, o.id, 'notes') ?? '').split('\n');
    assert.ok(all.length >= 3, `${o.id}: ${all.length} lines`);
    assert.equal(K.firstLine(S, o.id), all[0]);
    assert.ok((all[0]?.length ?? 99) <= 30, `${o.id}: "${all[0]}" is long for a row`);
  }
});

test('the first line of notes: trimmed, and empty when there are none', () => {
  const S = K.createStore(builtins);
  const id = K.instantiate(S, 'score:sit');
  K.set(S, id, 'notes', '\n  Mine.\nMore of it.');
  assert.equal(K.firstLine(S, id), 'Mine.');
  K.set(S, id, 'notes', '');
  assert.equal(K.firstLine(S, id), '');
});

test('a practice of the library is quick (5 min), normal (12 min) or long (an hour or more)', () => {
  const S = K.createStore(builtins);
  for (const o of builtins.filter((x) => x.catalog && K.kindOf(S, x.id) === 'score' && !K.isPiece(S, x.id))) {
    const d = K.resolve(S, o.id, 'duration');
    if (typeof d !== 'object' || d === null) continue;
    assert.ok(d.min === d.max && (d.min === 5 * 60 || d.min === 12 * 60 || d.min >= 60 * 60), `${o.id}: ${d.min} s`);
  }
});

test('the practices with a line a minute: a bell and a line each minute, and the closing bell at the end', () => {
  const S = K.createStore(builtins);
  for (const id of ['score:passages', 'score:turning-words', 'score:micropractices']) {
    const want = K.resolve(S, id, 'duration');
    assert.deepEqual(want, { min: 720, max: 720 }, id);
    const L = K.layout(S, id, exactly(720), K.BY_CHANCE);
    const at = (kind: string): number[] => L.events.filter((e) => e.kind === kind).map((e) => e.t);
    const minutes = Array.from({ length: 12 }, (_, i) => i * 60);
    assert.deepEqual(at('text'), minutes, id);
    assert.deepEqual(at('bell'), [...minutes, 720], id);
  }
});
