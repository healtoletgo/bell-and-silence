// nearby: two devices joined by a press, carried here by a function, with a clock that is set.
import assert from 'node:assert/strict';
import test from 'node:test';
import type { Kept } from '../src/merge.ts';
import { ASKS, commitOf, derive, fresh, type Nearby, type NearbyHost, nearbyOf, type View } from '../src/nearby.ts';
import { nearbyEnded, nearbySaid } from '../src/studio/sync-state.ts';
import { answer, type Device, type Here, makeKey, mergeDevices, sync } from '../src/sync.ts';

const text = (b: Uint8Array): string => new TextDecoder().decode(b);
const json = (x: unknown): Uint8Array => new TextEncoder().encode(JSON.stringify(x));
const clock = { now: 1000 };

interface Side {
  n: Nearby;
  id: string;
  shown: boolean;
  joins: Uint8Array[];
  keys: number;
  notes: string[];
  /** every body it was asked and answered */
  wire: string[];
}
const net = new Map<string, (body: Uint8Array) => Promise<Uint8Array | null>>();
const sides = new Map<string, Side>();
type Carry = (to: string, body: Uint8Array) => Promise<Uint8Array>;
const direct: Carry = async (to, body) => {
  const at = net.get(to);
  if (!at) throw new Error('unreachable');
  const back = await at(body);
  sides.get(to)?.wire.push(text(body), back ? text(back) : '');
  if (!back) throw new Error('it answered 400');
  return back;
};
function side(id: string, name: string, carry: Carry = direct, more: Partial<NearbyHost> = {}): Side {
  const s = {
    id,
    shown: true,
    joins: [] as Uint8Array[],
    keys: 0,
    notes: [] as string[],
    wire: [] as string[],
  } as Side;
  s.n = nearbyOf({
    me: () => ({ id, name }),
    now: () => clock.now,
    onScreen: () => s.shown,
    // as the page is: + is gone once a join has its own screen
    adding: () => s.shown && !s.n.view().attempt,
    changed: () => undefined,
    post: (peer, body, start) => (start() ? carry(peer, body) : Promise.reject(new Error('no longer wanted'))),
    join: (_, token) => {
      s.joins.push(token);
      return Promise.resolve();
    },
    ensureKey: () => {
      s.keys++;
      return Promise.resolve();
    },
    note: (doing, err) => s.notes.push(`${doing}: ${String(err)}`),
    ...more,
  });
  sides.set(id, s);
  net.set(id, (body) => s.n.answer(body));
  return s;
}
/** Let what is under way run. */
const settle = async (): Promise<void> => {
  for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0));
};
const second = async (...all: Side[]): Promise<void> => {
  clock.now += 1000;
  for (const s of all) s.n.tick();
  await settle();
};
const shownOf = (s: Side): NonNullable<View['attempt']> => {
  const a = s.n.view().attempt;
  assert.ok(a, `${s.id} shows an attempt`);
  return a;
};
/** A has pressed B's name, and both show a number. */
async function asked(carry: Carry = direct): Promise<{ a: Side; b: Side }> {
  net.clear();
  const a = side('d-aaa', 'iPhone', carry);
  const b = side('d-bbb', 'iPad', carry);
  await a.n.press({ id: b.id, name: 'iPad' });
  await settle();
  return { a, b };
}
const askOf = async (id: string, to: string, mine?: string): Promise<Uint8Array> =>
  json({ ask: { id, name: 'Mac', to, commit: await commitOf(mine ?? (await fresh()).mine) } });

test('both sides show one number; both say Yes: one token, which only A joins with', async () => {
  const { a, b } = await asked();
  assert.equal(shownOf(a).number, shownOf(b).number);
  assert.match(shownOf(a).number ?? '', /^\d{3} \d{3}$/);
  assert.equal(shownOf(b).name, 'iPhone');
  assert.equal(b.n.token(), null, 'no token before any Yes');
  await a.n.yes();
  await second(a, b);
  assert.equal(b.n.token(), null, 'one Yes gives nothing');
  assert.equal(a.joins.length, 0);
  await b.n.yes();
  assert.equal(b.keys, 1, 'B has a key before its Yes');
  const token = b.n.token();
  assert.equal(token?.length, 16);
  await second(a, b);
  assert.deepEqual(a.joins, [token]);
  assert.equal(b.joins.length, 0);
  b.n.used();
  assert.equal(b.n.token(), null);
  assert.equal(b.n.view().attempt, null);
  assert.equal(a.n.view().said, null);
});

test('B first: A joins only once B has had A’s Yes', async () => {
  const { a, b } = await asked();
  await b.n.yes();
  await second(a, b);
  assert.equal(a.joins.length, 0, 'B’s Yes alone gives nothing');
  assert.equal(b.n.token(), null);
  await a.n.yes();
  await settle();
  assert.equal(a.joins.length, 1);
  assert.deepEqual(a.joins[0], b.n.token());
});

test('the same keys give the same token, key and number on both sides; other names, other ones', async () => {
  const [x, y] = [await fresh(), await fresh()];
  const said = { commit: await commitOf(x.mine), aId: 'd-a', aName: 'A', bId: 'd-b', bPublic: y.mine, aPublic: x.mine };
  const a = await derive(x.pair, y.mine, said);
  assert.deepEqual(a, await derive(y.pair, x.mine, said));
  assert.equal(a.token.length, 16);
  assert.equal(a.key.length, 32);
  assert.notDeepEqual((await derive(x.pair, y.mine, { ...said, aName: 'Other' })).token, a.token);
});

test('one in the middle gets each side a different number', async () => {
  net.clear();
  const a = side('d-aaa', 'iPhone', async (_, body) => direct('d-mmm', body));
  const b = side('d-bbb', 'iPad');
  // in the middle: answers A as B would, and asks B as A would, with keys of its own
  const toA = await fresh();
  net.set('d-mmm', (body) => Promise.resolve(json(text(body).startsWith('{"ask"') ? { public: toA.mine } : {})));
  await a.n.press({ id: b.id, name: 'iPad' });
  const toB = await fresh();
  const ask = { id: a.id, name: 'iPhone', to: b.id, commit: await commitOf(toB.mine) };
  assert.ok(await b.n.answer(json({ ask })));
  assert.ok(await b.n.answer(json({ public: toB.mine })));
  assert.ok(shownOf(a).number);
  assert.notEqual(shownOf(a).number, shownOf(b).number);
});

test('a key that is not the one committed to is refused, and one unrevealed ends', async () => {
  net.clear();
  const b = side('d-bbb', 'iPad');
  const [x, other] = [await fresh(), await fresh()];
  assert.ok(await b.n.answer(await askOf('d-aaa', b.id, x.mine)));
  assert.equal(await b.n.answer(json({ public: other.mine })), null);
  assert.equal(shownOf(b).number, null);
  assert.equal(nearbySaid(b.n.view()), null, 'nothing is shown before the key is');
  clock.now += 10_001;
  b.n.tick();
  assert.equal(b.n.view().attempt, null);
  assert.equal(await b.n.answer(json({ public: x.mine })), null, 'too late');
});

test('five asks are answered each time Sync is opened; a sixth is not', async () => {
  net.clear();
  const b = side('d-bbb', 'iPad');
  for (let i = 0; i < ASKS; i++) {
    assert.ok(await b.n.answer(await askOf('d-aaa', b.id)));
    clock.now += 10_001;
    b.n.tick();
  }
  assert.equal(await b.n.answer(await askOf('d-aaa', b.id)), null);
  assert.equal(b.n.view().said?.outcome, 'too-many');
  b.n.opened();
  assert.ok(await b.n.answer(await askOf('d-aaa', b.id)));
});

test('another ask while one is under way is told it is busy', async () => {
  const { b } = await asked();
  const back = await b.n.answer(await askOf('d-ccc', b.id));
  assert.deepEqual(JSON.parse(text(back as Uint8Array)), { busy: true });
});

test('a message sent back is not the other’s answer', async () => {
  const line: { echo: boolean } = { echo: false };
  let last: Uint8Array | null = null;
  const { a, b } = await asked(async (to, body) => {
    if (body[0] === 0x7b) return direct(to, body);
    if (line.echo) return body;
    last = await direct(to, body);
    return last;
  });
  await second(a);
  assert.ok(last);
  assert.equal(await b.n.answer(last), null, 'B does not take its own answer for A’s');
  line.echo = true;
  await a.n.yes();
  await settle();
  assert.equal(a.joins.length, 0);
  assert.equal(shownOf(a).joining, false);
});

test('both press at once: the lower id’s ask stands', async () => {
  net.clear();
  const a = side('d-aaa', 'iPhone');
  const b = side('d-bbb', 'iPad');
  await Promise.all([b.n.press({ id: a.id, name: 'iPhone' }), a.n.press({ id: b.id, name: 'iPad' })]);
  await settle();
  assert.equal(shownOf(a).role, 'a');
  assert.equal(shownOf(b).role, 'b');
  assert.equal(shownOf(a).number, shownOf(b).number);
});

test('a third device that asks during a join hears that it is busy, and changes nothing', async () => {
  const { a, b } = await asked();
  const number = shownOf(b).number;
  const c = side('d-ccc', 'Mac');
  await c.n.press({ id: b.id, name: 'iPad' });
  await settle();
  assert.equal(c.n.view().said?.outcome, 'busy');
  assert.equal(shownOf(b).number, number);
  assert.equal(shownOf(a).number, number);
});

test('No on either side ends both, and there is no token', async () => {
  for (const who of ['a', 'b'] as const) {
    const s = await asked();
    const other = who === 'a' ? s.b : s.a;
    await other.n.yes();
    s[who].n.cancel();
    await settle();
    await second(s.a, s.b);
    assert.equal(s[who].n.view().said?.outcome, 'no-here', who);
    assert.equal(other.n.view().said?.outcome, 'no-there', who);
    assert.equal(s.b.n.token(), null);
    assert.equal(s.a.joins.length, 0);
  }
});

test('leaving Sync says No', async () => {
  const { a, b } = await asked();
  await b.n.yes();
  await second(a, b);
  b.shown = false;
  assert.equal(b.n.token(), null, 'no token off the page');
  await a.n.yes();
  await settle();
  assert.equal(a.n.view().said?.outcome, 'no-there');
  assert.equal(a.joins.length, 0);
});

test('silence and age end an attempt', async () => {
  const line: { cut: boolean } = { cut: false };
  const { a, b } = await asked((to, body) => (line.cut ? Promise.reject(new Error('unreachable')) : direct(to, body)));
  line.cut = true;
  await b.n.yes();
  clock.now += 10_001;
  a.n.tick();
  b.n.tick();
  await settle();
  assert.equal(a.n.view().said?.outcome, 'silent');
  assert.equal(b.n.view().said?.outcome, 'silent');
  const again = await asked();
  for (let i = 0; i < 119; i++) await second(again.a, again.b);
  assert.ok(again.a.n.view().attempt, 'still there while both are heard');
  await second(again.a, again.b);
  await second(again.a, again.b);
  assert.equal(again.a.n.view().attempt, null);
  assert.equal(again.b.n.view().attempt, null);
});

test('an older build answers 400: it is not listed, and a press says it did not answer', async () => {
  net.clear();
  const a = side('d-aaa', 'iPhone', () => Promise.reject(new Error('it answered 400')));
  assert.equal(await a.n.look('d-bbb'), null);
  await a.n.press({ id: 'd-bbb', name: 'iPad' });
  assert.equal(a.n.view().said?.outcome, 'silent');
  assert.equal(a.notes.length, 2, 'both are in the log');
});

test('malformed and oversized bodies are not nearby’s', async () => {
  net.clear();
  const b = side('d-bbb', 'iPad');
  const ok = { id: 'd-aaa', name: 'iPhone', to: b.id, commit: await commitOf((await fresh()).mine) };
  const bad: unknown[] = [
    [],
    {},
    { look: 'd-other' },
    { ask: null },
    { ask: { ...ok, id: 'x' } },
    { ask: { ...ok, name: '' } },
    { ask: { ...ok, name: 'a\u0007b' } },
    { ask: { ...ok, name: 'n'.repeat(65) } },
    { ask: { ...ok, to: 'd-ccc' } },
    { ask: { ...ok, commit: 'AAAA' } },
    { public: 'AAAA' },
  ];
  for (const x of bad) assert.equal(await b.n.answer(json(x)), null, JSON.stringify(x));
  assert.equal(await b.n.answer(json({ look: b.id, pad: 'x'.repeat(4096) })), null);
  assert.equal(await b.n.answer(new TextEncoder().encode('{not json')), null);
  assert.equal(b.n.view().attempt, null);
});

test('nothing but ids, device names and keys crosses in the open', async () => {
  const { a, b } = await asked();
  // its name is given only on +, not while it joins
  assert.equal(await a.n.look(b.id), null);
  a.n.cancel();
  await second(a, b);
  assert.equal(await a.n.look(b.id), 'iPad');
  const keys = new Set<string>();
  const walk = (x: unknown): void => {
    if (typeof x !== 'object' || x === null) return;
    for (const [k, v] of Object.entries(x)) {
      keys.add(k);
      walk(v);
    }
  };
  for (const line of [...a.wire, ...b.wire]) if (line.startsWith('{')) walk(JSON.parse(line));
  assert.deepEqual([...keys].sort(), ['ask', 'commit', 'id', 'look', 'name', 'public', 'to']);
});

test('the words for each state', () => {
  const at = { role: 'a' as const, name: 'iPad', number: '042 917', yes: false, joining: false };
  const say = (a: Partial<NonNullable<View['attempt']>>) => nearbySaid({ attempt: { ...at, ...a }, said: null });
  assert.equal(say({ number: null })?.line, 'Asking iPad…');
  assert.deepEqual(say({}), { line: 'Does iPad show this number?', number: '042 917', press: ['yes', 'no'] });
  assert.equal(say({ role: 'b', name: 'iPhone' })?.line, 'iPhone wants to join. Does it show this number?');
  assert.deepEqual(say({ yes: true }), { line: 'Now press Yes on iPad.', number: '042 917', press: ['no'] });
  assert.deepEqual(say({ yes: true, joining: true })?.press, []);
  assert.equal(nearbySaid({ attempt: null, said: null }), null);
  assert.equal(
    nearbySaid({ attempt: null, said: { outcome: 'busy', name: 'iPad' } })?.line,
    'iPad is joining another device. Try again soon.',
  );
  assert.equal(nearbyEnded('no-there', 'iPad'), 'iPad did not join. Nothing was shared.');
});

// ---------- the whole join: what is agreed is all sync() needs ----------
/** A device in memory, as sync() sees one. */
function memory(id: string, name: string, token: () => Uint8Array | null, used: () => void) {
  const d = { key: null as Uint8Array | null, known: [] as Kept<Device>[], joined: [] as string[] };
  const me: Device = { id, name, kind: 'phone', addresses: ['10.0.0.1:8742'], met: 0 };
  const here: Here = {
    version: 7,
    now: () => clock.now,
    key: () => d.key,
    token,
    devices: () => [me, ...d.known.filter((k) => k.id !== id)],
    kept: () => Promise.resolve({ objects: [], sessions: [], files: new Map() }),
    takeIn: () => Promise.resolve(),
    meet: (ds) => {
      d.known = mergeDevices(d.known, ds);
    },
    left: () => Promise.resolve(),
    keepKey: (k) => {
      d.key = k;
      return Promise.resolve();
    },
    used,
    synced: () => undefined,
    joined: (x) => d.joined.push(x.name),
    refused: () => assert.fail('refused'),
    tooLarge: () => undefined,
  };
  return { d, here };
}

test('neither, one or both having a key, and other devices: both end with the right one', async () => {
  const other: Device = { id: 'd-ooo', name: 'Mac', kind: 'computer', addresses: [], met: 1 };
  const cases = [
    { a: false, b: false, keeps: 'b' },
    { a: true, b: false, keeps: 'a' },
    { a: false, b: true, keeps: 'b' },
    { a: true, b: true, keeps: 'a' },
  ] as const;
  for (const c of cases) {
    net.clear();
    const ma = memory(
      'd-aaa',
      'iPhone',
      () => null,
      () => undefined,
    );
    const b: Side = side('d-bbb', 'iPad', direct, {
      ensureKey: () => {
        mb.d.key ??= makeKey();
        return Promise.resolve();
      },
    });
    const mb = memory(
      b.id,
      'iPad',
      () => b.n.token(),
      () => b.n.used(),
    );
    net.set(b.id, async (body) => (await b.n.answer(body)) ?? answer(mb.here, body));
    const a: Side = side('d-aaa', 'iPhone', direct, {
      join: async (peer, token) => {
        assert.ok(await sync(ma.here, (body) => direct(peer, body), token));
      },
    });
    // the side with a key has met another device; where both have one, B knows only itself
    if (c.a) {
      ma.d.key = makeKey();
      ma.d.known = [other];
    }
    if (c.b) mb.d.key = makeKey();
    const want = c.keeps === 'a' ? ma.d.key : mb.d.key;
    await a.n.press({ id: b.id, name: 'iPad' });
    await a.n.yes();
    await b.n.yes();
    await second(a, b);
    await settle();
    assert.ok(mb.d.key, JSON.stringify(c));
    assert.deepEqual(ma.d.key, mb.d.key, JSON.stringify(c));
    if (want) assert.deepEqual(ma.d.key, want, JSON.stringify(c));
    assert.deepEqual(mb.d.joined, ['iPhone']);
    assert.equal(b.n.view().attempt, null);
    assert.equal(a.n.view().attempt, null);
  }
});
