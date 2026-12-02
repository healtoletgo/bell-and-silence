// merge: commutative, associative and idempotent; the later write wins; the gate fixes every device alike.
import assert from 'node:assert/strict';
import test from 'node:test';
import { builtins } from '../src/catalog.ts';
import {
  admit,
  type Bundle,
  blobOf,
  canonical,
  changes,
  deviceFile,
  FORMAT,
  isBundleName,
  isFileId,
  type Kept,
  merge,
  mergeKept,
  putBack,
  written,
} from '../src/merge.ts';
import type { Obj } from '../src/score/index.ts';
import * as K from '../src/score/index.ts';

const obj = (id: string, at: number, name = id): Obj => ({
  id,
  proto: 'score:new-practice',
  own: { name },
  catalog: true,
  written: at,
});
const bundle = (objects: Kept<Obj>[]): Bundle => ({ format: FORMAT, version: 7, objects, sessions: [], assets: {} });
/** A small random bundle over a few ids, so the laws are tried on many cases. */
function random(seed: number): Bundle {
  let x = seed;
  const r = (n: number): number => {
    x = (x * 1103515245 + 12345) % 2 ** 31;
    return x % n;
  };
  const objects: Kept<Obj>[] = [];
  for (const id of ['o:a', 'o:b', 'o:c', 'o:d']) {
    const c = r(4);
    if (c === 0) continue;
    // equal stamps on purpose: the ties must not depend on order
    objects.push(c === 1 ? { id, deleted: r(3) } : obj(id, r(3), `${id}-${r(2)}`));
  }
  return bundle(objects);
}

test('merge: the same whichever way round, grouped, or repeated', () => {
  for (let i = 1; i < 300; i++) {
    const a = random(i);
    const b = random(i * 7 + 3);
    const c = random(i * 13 + 5);
    assert.equal(canonical(merge(a, b)), canonical(merge(b, a)), 'commutative');
    assert.equal(canonical(merge(merge(a, b), c)), canonical(merge(a, merge(b, c))), 'associative');
    assert.equal(canonical(merge(a, a)), canonical(merge(a, bundle([...a.objects]))), 'idempotent');
    assert.equal(canonical(merge(merge(a, b), b)), canonical(merge(a, b)), 'a repeat changes nothing');
  }
});

test('merge: the later write wins; a delete is kept as a tombstone, and an edit after it wins', () => {
  const m = merge(bundle([obj('o:a', 10, 'Old')]), bundle([obj('o:a', 20, 'New')]));
  assert.equal((m.objects[0] as Obj).own.name, 'New');
  const gone = merge(bundle([obj('o:a', 10)]), bundle([{ id: 'o:a', deleted: 15 }]));
  assert.deepEqual(gone.objects, [{ id: 'o:a', deleted: 15 }]);
  const back = merge(gone, bundle([obj('o:a', 30, 'Again')]));
  assert.equal((back.objects[0] as Obj).own.name, 'Again', 'written after its deleting, it comes back');
  const tie = merge(bundle([obj('o:a', 15)]), bundle([{ id: 'o:a', deleted: 15 }]));
  assert.deepEqual(tie.objects, [{ id: 'o:a', deleted: 15 }], 'on a tie, the tombstone');
});

test('the gate: one draft per built-in, the other kept as yours; a name is one thing; a cycle let go', () => {
  const S = K.createStore(builtins, {});
  // two devices each changed Sit: two drafts of it
  S.user['o:x'] = { id: 'o:x', proto: 'score:sit', own: { duration: { min: 600, max: 600 } }, draft: true, written: 5 };
  S.user['o:y'] = { id: 'o:y', proto: 'score:sit', own: { duration: { min: 900, max: 900 } }, draft: true, written: 9 };
  // two devices each made an Evening
  S.user['o:e1'] = obj('o:e1', 1, 'Evening');
  S.user['o:e2'] = obj('o:e2', 2, 'Evening');
  // and each put one inside the other
  S.user['o:p'] = { ...obj('o:p', 3, 'P'), own: { name: 'P', contents: ['o:q'] } };
  S.user['o:q'] = { ...obj('o:q', 4, 'Q'), own: { name: 'Q', contents: ['o:p'] } };
  const { renames } = admit(S);
  assert.ok(K.obj(S, 'o:y').draft, 'the newest stays the draft');
  assert.ok(K.obj(S, 'o:x').catalog && !K.obj(S, 'o:x').draft, 'the other is yours');
  assert.equal(K.obj(S, 'o:x').own.name, 'Sit 2');
  assert.equal(K.obj(S, 'o:e1').own.name, 'Evening', 'the oldest keeps its name');
  assert.equal(K.obj(S, 'o:e2').own.name, 'Evening 2');
  assert.deepEqual(K.obj(S, 'o:q').own.contents, [], 'the newest lets go of the place that closed the circle');
  assert.deepEqual(K.obj(S, 'o:p').own.contents, ['o:q']);
  assert.deepEqual(
    renames.map((r) => `${r.from}→${r.to}`),
    ['Sit→Sit 2', 'Evening→Evening 2'],
  );
});

test('new ids are random: two stores never make the same one', () => {
  const seen = new Set<string>();
  for (let i = 0; i < 2000; i++) seen.add(K.newId());
  assert.equal(seen.size, 2000);
  assert.match(K.newId(), /^o:[0-9a-z]{10}$/);
});

test('Undo after a merge: only what the edit changed goes back; what came in stays', () => {
  const before: Record<string, Obj> = { 'o:a': obj('o:a', 1, 'Evening'), 'o:b': obj('o:b', 1, 'Morning') };
  // the edit: Evening renamed, a new one made
  const after: Record<string, Obj> = { ...structuredClone(before), 'o:c': obj('o:c', 2, 'Noon') };
  after['o:a'] = obj('o:a', 2, 'Dusk');
  const was = changes(before, after);
  assert.deepEqual([...was.keys()].sort(), ['o:a', 'o:c']);
  // then a merge brings a change to Morning and a new thing from another device
  const now = structuredClone(after);
  now['o:b'] = obj('o:b', 3, 'Dawn');
  now['o:d'] = obj('o:d', 3, 'Night');
  putBack(now, was);
  assert.deepEqual(
    Object.values(now)
      .map((o) => `${o.id}:${o.own.name}`)
      .sort(),
    ['o:a:Evening', 'o:b:Dawn', 'o:d:Night'],
  );
});

test('a sync folder: every device that takes in every bundle there ends with the same, in any order', () => {
  const devices = [1, 2, 3, 4].map((i) => random(i * 31 + 7));
  const all = devices.reduce(merge);
  // each device takes the others in, in its own order, some twice
  for (const [i, own] of devices.entries()) {
    const others = [...devices.slice(i + 1), ...devices.slice(0, i)].reverse();
    const seen = [...others, others[0] as Bundle].reduce(merge, own);
    assert.equal(canonical(seen), canonical(all));
  }
  // and a device that writes back what it took in changes nothing for the others
  assert.equal(canonical(merge(devices[0] as Bundle, all)), canonical(all));
});

test('a delete on one device stays deleted on all, though the others still hold the thing', () => {
  const a = bundle([obj('o:a', 10, 'Evening')]);
  const b = bundle([obj('o:a', 10, 'Evening')]);
  const aDeleted = bundle([{ id: 'o:a', deleted: 20 }]);
  for (const order of [
    [a, b, aDeleted],
    [aDeleted, b, a],
    [b, aDeleted, a, b],
  ])
    assert.deepEqual(order.reduce(merge).objects, [{ id: 'o:a', deleted: 20 }]);
});

test("the folder's names: a device's bundle, which files are bundles, which ids name files", () => {
  assert.equal(deviceFile('d-abc'), 'd-abc.json');
  assert.ok(
    isBundleName('d-abc.json') && isBundleName('Bell & Silence 2026-12-01.json') && isBundleName('d-abc 2.json'),
  );
  assert.ok(!isBundleName('d-abc.json.crswap') && !isBundleName('files'));
  assert.ok(isFileId('a1b2C3') && !isFileId('../x') && !isFileId('a/b') && !isFileId(''));
  assert.deepEqual(
    mergeKept([obj('o:b', 1), obj('o:a', 1)], [], written).map((k) => k.id),
    ['o:a', 'o:b'],
    'a bundle is written in id order, so the same things are the same text',
  );
});

test('a file comes in from the bundle (an export) or from beside it (a sync folder), as its bundle types it', async () => {
  const inBundle = await blobOf({ type: 'image/jpeg', data: btoa('abc') }, async () => null);
  assert.equal(inBundle?.type, 'image/jpeg');
  assert.equal(await inBundle?.text(), 'abc');
  const besideIt = await blobOf({ type: 'audio/webm;codecs=opus' }, async () => new Blob(['xyz']));
  assert.equal(besideIt?.type, 'audio/webm;codecs=opus');
  assert.equal(await besideIt?.text(), 'xyz');
  assert.equal(await blobOf({ type: 'image/png' }, async () => null), null, 'in neither: missing');
  assert.equal(await blobOf({ data: 'abc' }, async () => new Blob(['x'])), null, 'no type: not a file');
});
