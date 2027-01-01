// sync: two devices in step through the one exchange, carried here by a function; what each keeps is
// a bundle in memory. Digest and lacking are pure; sealing is AES-256-GCM; a join agrees one key.
import assert from 'node:assert/strict';
import test from 'node:test';
import { type Bundle, canonical, type Digest, digest, FORMAT, type Kept, lacking, merge } from '../src/merge.ts';
import type { Obj } from '../src/score/index.ts';
import {
  agreed,
  answer,
  BUDGET,
  type Device,
  type Here,
  isPrivate,
  LARGEST,
  makeKey,
  makeToken,
  mergeDevices,
  open,
  seal,
  sync,
  tell,
  tokenKey,
} from '../src/sync.ts';
import type { Session } from '../src/time/session.ts';

const obj = (id: string, written: number, name = id): Obj => ({
  id,
  proto: 'score:new-practice',
  own: { name },
  catalog: true,
  written,
});
/** A session, as far as merging needs one. */
const session = (id: string, written: number): Session => ({ id, written }) as unknown as Session;

/** A device in memory: what it keeps, its key and token, the devices it knows, and what it said. */
function device(id: string, version = 7, migrate: (o: Obj) => Obj = (o) => o) {
  const d = {
    now: 1000,
    objects: [] as Kept<Obj>[],
    sessions: [] as Kept<Session>[],
    files: new Map<string, Blob>(),
    key: null as Uint8Array | null,
    token: null as Uint8Array | null,
    known: [] as Kept<Device>[],
    said: [] as string[],
    synced: new Map<string, { version: number; had: Digest | undefined }>(),
  };
  const me: Device = { id, name: `Device ${id}`, kind: 'computer', addresses: [`10.0.0.${id.length}:8742`], met: 0 };
  const here: Here = {
    version,
    now: () => d.now,
    key: () => d.key,
    token: () => d.token,
    devices: () => {
      const mine = d.known.find((k) => k.id === me.id);
      return [{ ...me, met: mine && 'met' in mine ? mine.met : 0 }, ...d.known.filter((k) => k.id !== me.id)];
    },
    kept: () => Promise.resolve({ objects: [...d.objects], sessions: [...d.sessions], files: new Map(d.files) }),
    takeIn: (x) => {
      const b = x as Bundle;
      if (b.version > version) return Promise.reject(new Error('newer'));
      // read through this version's migrations, as bundleFrom does
      const objects = b.objects.map((k) => ('own' in k ? migrate(k) : k));
      const m = merge(
        { format: FORMAT, version, objects: d.objects, sessions: d.sessions, assets: {} },
        { ...b, objects },
      );
      d.objects = m.objects;
      d.sessions = m.sessions;
      for (const [fid, a] of Object.entries(b.assets))
        if (!d.files.has(fid) && a.data) d.files.set(fid, new Blob([Buffer.from(a.data, 'base64')], { type: a.type }));
      return Promise.resolve();
    },
    meet: (ds) => {
      d.known = mergeDevices(d.known, ds);
    },
    left: () => {
      d.said.push('left');
      d.key = null;
      d.known = [];
      d.synced.clear();
      me.id = `${me.id}+`;
      return Promise.resolve();
    },
    keepKey: (k) => {
      d.key = k;
      return Promise.resolve();
    },
    used: () => {
      d.token = null;
    },
    synced: (peer, v, had) => {
      if (v > version) d.said.push('newer');
      d.synced.set(peer, { version: v, had });
    },
    joined: (x) => d.said.push(`${x.name} joined`),
    refused: () => d.said.push('refused'),
    tooLarge: (bytes) => d.said.push(`too large: ${bytes}`),
  };
  return { d, here, carrier: (body: Uint8Array) => answer(here, body) };
}
const digestOf = async (x: ReturnType<typeof device>): Promise<Digest> =>
  digest({ objects: x.d.objects, sessions: x.d.sessions, files: x.d.files.keys() });
/** Two devices that share a key. */
function pair(va = 7, vb = 7) {
  const a = device('a', va);
  const b = device('bb', vb);
  const k = makeKey();
  a.d.key = k;
  b.d.key = k;
  return { a, b };
}

test('digest and lacking: what one lacks or holds differently is given; what the other does is wanted', async () => {
  const mine = await digest({ objects: [obj('o:a', 1), obj('o:b', 1)], sessions: [session('s:1', 1)], files: ['f1'] });
  const have = await digest({
    objects: [obj('o:b', 2), { id: 'o:c', deleted: 3 }],
    sessions: [session('s:1', 1)],
    files: ['f2'],
  });
  assert.equal(String(mine.objects['o:a']).length, 32, 'the first 16 bytes of a SHA-256, in hex');
  assert.equal(mine.sessions['s:1'], have.sessions['s:1'], 'the same thing hashes the same');
  assert.deepEqual(lacking(mine, have), { give: ['f1', 'o:a', 'o:b'], want: ['f2', 'o:b', 'o:c'] });
  assert.deepEqual(lacking(mine, mine), { give: [], want: [] });
});

test('another device’s records keep only plain private addresses', async () => {
  const { a, b } = pair();
  const theirs: Device = {
    id: 'c',
    name: 'C',
    kind: 'phone',
    addresses: ['010.8.8.8:80', '8.8.8.8:80', '10.0.0.9:8742'],
    met: 5,
  };
  a.d.known = [theirs];
  await sync(a.here, b.carrier);
  const kept = b.d.known.find((d) => d.id === 'c');
  assert.deepEqual(kept && 'addresses' in kept ? kept.addresses : null, ['10.0.0.9:8742']);
});

test('seal and open: a body opens only with its key, and is never the same twice', async () => {
  const k = makeKey();
  const x = { version: 7, devices: [], have: { objects: {}, sessions: {}, files: [] } };
  const s1 = await seal(k, x);
  const s2 = await seal(k, x);
  assert.notDeepEqual(s1, s2, 'a random IV each time');
  assert.deepEqual(await open(k, s1), x);
  await assert.rejects(open(makeKey(), s1), 'another key');
  const changed = new Uint8Array(s1);
  changed[20] = (changed[20] ?? 0) ^ 1;
  await assert.rejects(open(k, changed), 'changed on the way');
  const t = makeToken();
  assert.equal(t.length, 16, '128 bits');
  assert.deepEqual(await tokenKey(t), await tokenKey(t), 'HKDF of the token: the same on both sides');
  assert.equal((await tokenKey(t)).length, 32);
});

test('two devices sync: each ends with the merge of both, changed both ways; again changes nothing', async () => {
  const { a, b } = pair();
  a.d.objects = [obj('o:a', 1, 'Mine'), obj('o:both', 5, 'Later on a'), { id: 'o:gone', deleted: 9 }];
  b.d.objects = [obj('o:b', 1, 'Theirs'), obj('o:both', 2, 'Earlier on b'), obj('o:gone', 3)];
  a.d.sessions = [session('s:a', 1)];
  b.d.sessions = [session('s:b', 1), { id: 's:a2', deleted: 4 }];
  a.d.files.set('fa', new Blob(['aaa'], { type: 'image/png' }));
  b.d.files.set('fb', new Blob(['bbb'], { type: 'audio/wav' }));
  await sync(a.here, b.carrier);
  assert.deepEqual(await digestOf(a), await digestOf(b), 'the same on both');
  const names = Object.fromEntries(a.d.objects.map((k) => [k.id, 'own' in k ? k.own.name : 'gone']));
  assert.deepEqual(names, { 'o:a': 'Mine', 'o:b': 'Theirs', 'o:both': 'Later on a', 'o:gone': 'gone' });
  assert.equal(await b.d.files.get('fa')?.text(), 'aaa');
  assert.equal(b.d.files.get('fa')?.type, 'image/png');
  assert.equal(await a.d.files.get('fb')?.text(), 'bbb');
  const before = canonical([a.d.objects, b.d.objects, a.d.sessions, b.d.sessions]);
  await sync(b.here, a.carrier);
  await sync(a.here, b.carrier);
  assert.equal(canonical([a.d.objects, b.d.objects, a.d.sessions, b.d.sessions]), before, 'again: nothing changes');
});

test('a repeated request changes nothing: merge already holds what it offers', async () => {
  const { a, b } = pair();
  a.d.objects = [obj('o:a', 1)];
  const sent: Uint8Array[] = [];
  await sync(a.here, (body) => {
    sent.push(body);
    return answer(b.here, body);
  });
  const after = canonical(b.d.objects);
  for (const body of sent) await answer(b.here, body);
  assert.equal(canonical(b.d.objects), after);
});

test('a body that does not open is refused, and nothing is taken in', async () => {
  const { a, b } = pair();
  a.d.key = makeKey();
  a.d.objects = [obj('o:a', 1)];
  await assert.rejects(sync(a.here, b.carrier));
  assert.equal(b.d.objects.length, 0);
});

test('versions differ: the newer takes from the older and gives nothing; the older says so', async () => {
  for (const callerNewer of [true, false]) {
    const { a, b } = callerNewer ? pair(8, 7) : pair(7, 8);
    a.d.objects = [obj('o:a', 1)];
    b.d.objects = [obj('o:b', 1)];
    await sync(a.here, b.carrier);
    const [newer, older] = callerNewer ? [a, b] : [b, a];
    assert.deepEqual(
      newer.d.objects.map((k) => k.id),
      ['o:a', 'o:b'],
    );
    assert.deepEqual(
      older.d.objects.map((k) => k.id),
      [callerNewer ? 'o:b' : 'o:a'],
      'the older is given nothing',
    );
    assert.deepEqual(older.d.said, ['newer']);
    assert.deepEqual(newer.d.said, []);
  }
});

test('files are given up to the budget; the rest stay wanted and come next time', async () => {
  const { a, b } = pair();
  b.d.files.set('f1', new Blob(['1'.repeat(BUDGET - 100)], { type: 'video/mp4' }));
  b.d.files.set('f2', new Blob(['2'.repeat(200)]));
  b.d.files.set('f3', new Blob(['3'.repeat(50)]));
  await sync(a.here, b.carrier);
  assert.deepEqual([...a.d.files.keys()].sort(), ['f1', 'f3'], 'what fits in the budget, in id order');
  await sync(a.here, b.carrier);
  assert.deepEqual([...a.d.files.keys()].sort(), ['f1', 'f2', 'f3'], 'the rest next time');
  // what is wanted is given the same way; a file larger than the budget still goes, alone
  const c = device('c');
  c.d.key = a.d.key;
  c.d.files.set('huge', new Blob(['x'.repeat(BUDGET + 10)]));
  c.d.files.set('small', new Blob(['s']));
  await sync(c.here, a.carrier);
  assert.ok(a.d.files.has('huge') && !a.d.files.has('small'));
  await sync(c.here, a.carrier);
  assert.ok(a.d.files.has('small'));
});

test('a file over the largest is not given: its holder says so, and what comes after it still syncs', async () => {
  for (const holder of ['caller', 'callee'] as const) {
    const { a, b } = pair();
    const has = holder === 'caller' ? a : b;
    const lacks = holder === 'caller' ? b : a;
    has.d.files.set('f1', new Blob([new Uint8Array(LARGEST + 1)]));
    has.d.files.set('f2', new Blob(['small']));
    await sync(a.here, (body) => answer(b.here, body));
    assert.deepEqual([...lacks.d.files.keys()], ['f2']);
    assert.deepEqual(has.d.said, [`too large: ${LARGEST + 1}`]);
    assert.deepEqual(lacks.d.said, []);
  }
});

test('device records: every message carries them, and they merge by mergeKept on met', async () => {
  const { a, b } = pair();
  const old: Device = { id: 'phone', name: 'iPhone', kind: 'phone', addresses: ['10.0.0.9:8742'], met: 100 };
  const fresh: Device = { ...old, addresses: ['10.0.0.7:8742'], met: 200 };
  a.d.known = [old];
  b.d.known = [fresh, { id: 'browser', name: 'Safari on iPhone', kind: 'browser', addresses: [], met: 50 }];
  a.d.now = 5000;
  b.d.now = 5000;
  await sync(a.here, b.carrier);
  for (const x of [a, b]) {
    const ids = x.here.devices().map((d) => d.id);
    assert.equal(ids[0], x === a ? 'a' : 'bb', 'itself first');
    assert.deepEqual(ids.slice(1).sort(), [x === a ? 'bb' : 'a', 'browser', 'phone'].sort());
    const phone = x.d.known.find((d) => d.id === 'phone');
    assert.deepEqual(phone, fresh, 'the one met latest');
    for (const id of ['a', 'bb']) {
      const met = x.d.known.find((d) => d.id === id);
      assert.ok(met && 'met' in met && met.met === 5000, 'both met now');
    }
  }
  assert.deepEqual(mergeDevices([{ ...old, met: 5 }], [{ id: 'phone', deleted: 6 }]), [{ id: 'phone', deleted: 6 }]);
});

test('joining with a token: the newcomer takes the key, the token is used once, and the newcomer is listed', async () => {
  const shown = device('mac');
  const newcomer = device('phone');
  shown.d.key = makeKey();
  shown.d.objects = [obj('o:m', 1)];
  newcomer.d.objects = [obj('o:p', 1)];
  const token = makeToken();
  shown.d.token = token;
  await sync(newcomer.here, shown.carrier, token);
  assert.deepEqual(newcomer.d.key, shown.d.key, 'the key given');
  assert.equal(shown.d.token, null, 'used');
  assert.deepEqual(shown.d.said, ['Device phone joined']);
  assert.deepEqual(await digestOf(newcomer), await digestOf(shown));
  // used once: the same token again does not open
  await assert.rejects(sync(device('other').here, shown.carrier, token));
  // a newcomer with a key of its own that has met no other device takes the shown device's
  const again = device('cleared');
  again.d.key = makeKey();
  shown.d.token = makeToken();
  await sync(again.here, shown.carrier, shown.d.token);
  assert.deepEqual(again.d.key, shown.d.key);
});

test('joining with two different keys, each shared with other devices, is refused, and said on both sides', async () => {
  const shown = device('mac');
  const newcomer = device('phone');
  shown.d.key = makeKey();
  newcomer.d.key = makeKey();
  const other: Device = { id: 'x', name: 'X', kind: 'computer', addresses: [], met: 1 };
  shown.d.known = [other];
  newcomer.d.known = [{ ...other, id: 'y' }];
  newcomer.d.objects = [obj('o:p', 1)];
  shown.d.token = makeToken();
  const keys = [shown.d.key, newcomer.d.key];
  assert.equal(
    await sync(newcomer.here, shown.carrier, shown.d.token),
    false,
    'refused: the caller is told it did not join',
  );
  assert.deepEqual([shown.d.key, newcomer.d.key], keys, 'neither key changed');
  assert.equal(shown.d.objects.length, 0, 'nothing exchanged');
  assert.deepEqual(shown.d.said, ['refused']);
  assert.deepEqual(newcomer.d.said, ['refused']);
});

test('agreed: which key a join keeps', () => {
  const k1 = makeKey();
  const k2 = makeKey();
  assert.equal(agreed({ key: k1, alone: false }, { key: null, alone: true }), k1);
  assert.equal(agreed({ key: k1, alone: true }, { key: k2, alone: true }), k1, "the shown device's");
  assert.equal(agreed({ key: k1, alone: true }, { key: k2, alone: false }), k2);
  assert.equal(agreed({ key: k1, alone: false }, { key: k2, alone: false }), null);
});

test("a join's shown device takes the newcomer's key when it has met no other device, end to end", async () => {
  const shown = device('mac');
  const newcomer = device('phone');
  shown.d.key = makeKey();
  newcomer.d.key = makeKey();
  newcomer.d.known = [{ id: 'x', name: 'X', kind: 'computer', addresses: [], met: 1 }];
  newcomer.d.objects = [obj('o:p', 1)];
  shown.d.token = makeToken();
  const theirs = newcomer.d.key;
  await sync(newcomer.here, shown.carrier, shown.d.token);
  assert.deepEqual(shown.d.key, theirs);
  assert.deepEqual(newcomer.d.key, theirs);
  assert.deepEqual(
    shown.d.objects.map((k) => k.id),
    ['o:p'],
  );
});

test('the token opens only the first request of a join: a give sealed with it is refused', async () => {
  const shown = device('mac');
  shown.d.key = makeKey();
  const token = makeToken();
  shown.d.token = token;
  const give = { format: FORMAT, version: 7, objects: [obj('o:x', 1)], sessions: [], assets: {} };
  const devices = [{ id: 'stranger', name: 'Stranger', kind: 'computer', addresses: [], met: 0 }];
  await assert.rejects(answer(shown.here, await seal(await tokenKey(token), { version: 7, devices, give })));
  assert.equal(shown.d.objects.length, 0, 'nothing taken in');
  assert.equal(shown.d.known.length, 0, 'nobody listed');
  assert.deepEqual(shown.d.token, token, 'the token still unused');
});

test('a join whose answer carries no key of 32 bytes is refused, and nothing is kept', async () => {
  const newcomer = device('phone');
  const token = makeToken();
  const tk = await tokenKey(token);
  const lying = async (body: Uint8Array): Promise<Uint8Array> => {
    await open(tk, body);
    return seal(tk, { version: 7, devices: [], key: btoa('short') });
  };
  await sync(newcomer.here, lying, token);
  assert.equal(newcomer.d.key, null);
  assert.deepEqual(newcomer.d.said, ['refused']);
});

test('a thing the newer version reads differently is sent again each time, and changes nothing more', async () => {
  // the newer reads an older thing through a migration: their hashes stay apart, merge still decides
  const a = device('a', 7);
  const b = device('bb', 8, (o) => ({ ...o, own: { ...o.own, notes: 'migrated' } }));
  const k = makeKey();
  a.d.key = k;
  b.d.key = k;
  a.d.objects = [obj('o:a', 1)];
  await sync(a.here, b.carrier);
  const once = canonical([a.d.objects, b.d.objects]);
  await sync(a.here, b.carrier);
  await sync(b.here, a.carrier);
  assert.equal(canonical([a.d.objects, b.d.objects]), once);
});

// ---------- removing a device ----------
type Dev = ReturnType<typeof device>;
/** Three devices that have met each other, each with a session of its own. */
async function three() {
  const [a, b, c] = [device('a'), device('bb'), device('ccc')];
  const k = makeKey();
  for (const x of [a, b, c]) {
    x.d.key = k;
    x.d.sessions = [session(`s:${x.here.devices()[0]?.id}`, 1)];
  }
  await sync(a.here, b.carrier);
  await sync(a.here, c.carrier);
  await sync(b.here, c.carrier);
  await sync(a.here, b.carrier);
  return { a, b, c };
}
const idOf = (x: Dev): string => x.here.devices()[0]?.id ?? '';
const gone = (x: Dev, id: string): boolean => x.here.devices().some((d) => d.id === id && 'deleted' in d);
const remove = (x: Dev, id: string): void => {
  x.d.known = mergeDevices(x.d.known, [{ id, deleted: x.d.now }]);
};
const sessionsOf = (x: Dev): string[] => x.d.sessions.map((s) => s.id).sort();

test('a removed device stays removed however late it is met, in every order of merging', () => {
  const live = (met: number): Device => ({ id: 'b', name: 'B', kind: 'tablet', addresses: [], met });
  const tomb = { id: 'b', deleted: 10 };
  const lists = [[live(5)], [tomb], [live(1e15)]];
  for (const [x, y, z] of [
    [0, 1, 2],
    [0, 2, 1],
    [1, 0, 2],
    [1, 2, 0],
    [2, 0, 1],
    [2, 1, 0],
  ] as const) {
    const [p, q, r] = [lists[x] ?? [], lists[y] ?? [], lists[z] ?? []];
    assert.deepEqual(mergeDevices(mergeDevices(p, q), r), [tomb]);
    assert.deepEqual(mergeDevices(p, mergeDevices(q, r)), [tomb]);
  }
});

const orders = <T>(list: readonly T[]): T[][] =>
  list.length < 2 ? [[...list]] : list.flatMap((x, i) => orders(list.filter((_, j) => j !== i)).map((o) => [x, ...o]));

test('A removes B: in every order of hearing, A and C keep it removed, B leaves, and nothing is lost', async () => {
  for (const order of orders(['ac', 'ba', 'bc', 'cb', 'tell'] as const)) {
    const { a, b, c } = await three();
    const old = idOf(b);
    const had = [a, b, c].map(sessionsOf);
    a.d.now = 2000;
    remove(a, old);
    // what a device does: it calls none it has removed, and one that has left has no key
    const call = async (x: Dev, y: Dev): Promise<void> => {
      if (x.d.key && y.d.key && !gone(x, idOf(y))) await sync(x.here, y.carrier);
    };
    const events = {
      ac: () => call(a, c),
      ba: () => call(b, a),
      bc: () => call(b, c),
      cb: () => call(c, b),
      tell: async () => {
        if (b.d.key) await tell(a.here, b.carrier);
      },
    };
    for (const e of order) await events[e]();
    await call(a, c);
    await call(b, a);
    await call(b, c);
    const said = order.join(' ');
    assert.ok(gone(a, old) && gone(c, old), `removed on A and C: ${said}`);
    assert.deepEqual(b.d.said.filter((s) => s === 'left').length, 1, `B left once: ${said}`);
    assert.equal(b.d.key, null, said);
    assert.notEqual(idOf(b), old, said);
    for (const [i, x] of [a, b, c].entries())
      for (const s of had[i] ?? []) assert.ok(sessionsOf(x).includes(s), `${s} kept: ${said}`);
  }
});

test('the removed one, away and back: it is given the device list only, takes nothing, gives nothing', async () => {
  for (const first of ['a', 'c'] as const) {
    const { a, b, c } = await three();
    const old = idOf(b);
    remove(a, old);
    await sync(c.here, a.carrier);
    a.d.sessions.push(session('s:later-a', 5));
    c.d.sessions.push(session('s:later-c', 5));
    b.d.sessions.push(session('s:later-b', 5));
    const before = canonical([a.d.sessions, c.d.sessions]);
    const mine = sessionsOf(b);
    await sync(b.here, (first === 'a' ? a : c).carrier);
    assert.deepEqual(b.d.said, ['left']);
    assert.deepEqual(sessionsOf(b), mine);
    assert.equal(canonical([a.d.sessions, c.d.sessions]), before);
    assert.ok(gone(a, old) && gone(c, old));
  }
});

test('one that has not heard still syncs with the removed one, and relays, until it hears', async () => {
  const { a, b, c } = await three();
  const old = idOf(b);
  remove(a, old);
  b.d.sessions.push(session('s:late', 3));
  await sync(b.here, c.carrier);
  await sync(c.here, a.carrier);
  assert.ok(sessionsOf(a).includes('s:late'), 'relayed');
  assert.ok(gone(a, old) && gone(c, old), 'and C has heard');
});

test('a removed device joins again with the code, under its new id, and syncs', async () => {
  const { a, b, c } = await three();
  const old = idOf(b);
  remove(a, old);
  await tell(a.here, b.carrier);
  assert.deepEqual(b.d.said, ['left']);
  b.d.sessions.push(session('s:while-out', 4));
  a.d.token = makeToken();
  assert.equal(await sync(b.here, a.carrier, a.d.token), true);
  assert.deepEqual(b.d.key, a.d.key);
  assert.ok(sessionsOf(a).includes('s:while-out'));
  await sync(a.here, c.carrier);
  assert.ok(gone(c, old));
  assert.ok(c.here.devices().some((d) => d.id === idOf(b) && 'met' in d));
});

test('a removed device that has not heard scans the code: it hears, and the code stays unused', async () => {
  const { a, b } = await three();
  remove(a, idOf(b));
  const token = makeToken();
  a.d.token = token;
  b.d.sessions.push(session('s:not-given', 4));
  assert.equal(await sync(b.here, a.carrier, token), false);
  assert.deepEqual(b.d.said, ['left'], 'no refusal said');
  assert.deepEqual(a.d.token, token);
  assert.ok(!sessionsOf(a).includes('s:not-given'));
  assert.equal(await sync(b.here, a.carrier, token), true);
});

test('an older build, removed: its messages get the device list only, and nothing fails', async () => {
  const { a, b } = await three();
  const k = a.d.key;
  assert.ok(k);
  const old = idOf(b);
  remove(a, old);
  // an older build says itself live, met now, even after being told
  const self: Device = { id: old, name: 'Old', kind: 'tablet', addresses: [], met: 9e12 };
  const ask = async (x: object): Promise<Record<string, unknown>> =>
    (await open(k, await answer(a.here, await seal(k, { version: 7, devices: [self], ...x })))) as Record<
      string,
      unknown
    >;
  const before = canonical([a.d.sessions, a.d.known]);
  const first = await ask({ have: { objects: {}, sessions: {}, files: [] } });
  assert.deepEqual(Object.keys(first).sort(), ['devices', 'version']);
  const give = { format: FORMAT, version: 7, objects: [], sessions: [session('s:old', 8)], assets: {} };
  assert.deepEqual(Object.keys(await ask({ give })).sort(), ['devices', 'version']);
  assert.deepEqual(Object.keys(await ask({})).sort(), ['devices', 'version']);
  assert.equal(canonical([a.d.sessions, a.d.known]), before);
});

test('an older build that relays the removed one as live does not bring it back', async () => {
  const { a, b, c } = await three();
  const old = idOf(b);
  remove(a, old);
  c.d.known = [{ id: old, name: 'B', kind: 'computer', addresses: [], met: 9e12 }];
  await sync(c.here, a.carrier);
  await sync(a.here, c.carrier);
  assert.ok(gone(a, old) && gone(c, old));
});

test('only a private address, as a URL reads it, is one of your devices’', () => {
  for (const a of ['10.0.0.1', '10.8.8.8:52345', '172.16.0.1', '172.31.255.255:1', '192.168.1.20:80'])
    assert.ok(isPrivate(a), a);
  const others = ['8.8.8.8', '172.32.0.1', '192.169.1.1', '010.8.8.8', '010.8.8.8:80', '0172.16.1.1', '10.08.1.1'];
  for (const a of [
    ...others,
    '10.1.2',
    '10.256.1.1',
    '0xa.1.1.1',
    '10.1.1.1.evil.example',
    '10.1.1.1@8.8.8.8',
    '10',
    '',
  ])
    assert.ok(!isPrivate(a), a);
  // what passes is called where it says
  for (const a of ['10.8.8.8', '172.16.0.1', '192.168.1.20']) assert.equal(new URL(`http://${a}:80/`).hostname, a);
});
