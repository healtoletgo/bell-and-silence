// join: one join at a time, by a code (two Yeses) or a number, between two stores talking through the
// real code (join.ts, nearby.ts, sync.ts), carried here by a function, with a clock that is set.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { encode } from 'uqr';
import { type Joiner, joinerOf, joinLink, joinOf, SITE } from '../src/join.ts';
import { type Bundle, FORMAT, type Kept, merge } from '../src/merge.ts';
import {
  chosenName,
  cleanName,
  type Device,
  isPrivate,
  makeKey,
  makeToken,
  mergeDevices,
  seal,
  tokenKey,
} from '../src/sync.ts';
import type { Session } from '../src/time/session.ts';

const clock = { now: 1000 };
const session = (id: string): Session => ({ id, written: 1 }) as unknown as Session;
const net = new Map<string, Side>();

interface Side {
  id: string;
  name: string;
  j: Joiner;
  shown: boolean;
  adding: boolean;
  token: Uint8Array | null;
  key: Uint8Array | null;
  keys: number;
  sessions: Kept<Session>[];
  known: Kept<Device>[];
  done: string[];
  failed: string[];
  /** every body it was asked */
  asked: number;
}
function side(id: string, name: string, sessions: string[] = []): Side {
  const s = {
    id,
    name,
    shown: true,
    adding: true,
    token: null,
    key: null,
    keys: 0,
    sessions: sessions.map(session),
    known: [],
    done: [],
    failed: [],
    asked: 0,
  } as unknown as Side;
  const me = (): Device => ({ id, name: s.name, kind: 'phone', addresses: ['10.0.0.2:8742'], met: 0 });
  s.j = joinerOf({
    here: {
      version: 7,
      now: () => clock.now,
      key: () => s.key,
      devices: () => [me(), ...s.known.filter((d) => d.id !== id)],
      kept: () => Promise.resolve({ objects: [], sessions: [...s.sessions], files: new Map() }),
      takeIn: (x) => {
        const b = x as Bundle;
        const before = s.sessions.length;
        s.sessions = merge({ format: FORMAT, version: 7, objects: [], sessions: s.sessions, assets: {} }, b).sessions;
        return Promise.resolve(s.sessions.length - before);
      },
      meet: (ds) => {
        s.known = mergeDevices(s.known, ds);
      },
      left: () => Promise.resolve(),
      keepKey: (k) => {
        s.key = k;
        return Promise.resolve();
      },
      synced: () => undefined,
      tooLarge: () => undefined,
    },
    me: () => ({ id, name: s.name }),
    now: () => clock.now,
    onScreen: () => s.shown,
    adding: () => s.adding,
    changed: () => undefined,
    showing: () => s.token,
    spent: () => {
      s.token = null;
    },
    reach: (to, _, f) =>
      f((body) => {
        const other = net.get(to);
        if (!other) return Promise.reject(new Error('unreachable'));
        other.asked++;
        return other.j.answer(body);
      }),
    ensureKey: () => {
      s.keys++;
      s.key ??= makeKey();
      return Promise.resolve();
    },
    joined: (o, came) => s.done.push(`${o.name} ${came}`),
    note: () => undefined,
    fail: (doing, err) => s.failed.push(`${doing}: ${String(err)}`),
  });
  net.set(id, s);
  return s;
}
const settle = async (): Promise<void> => {
  // long enough for the sealing and hashing under way, which run off this thread
  for (let i = 0; i < 40; i++) await new Promise((r) => setTimeout(r, 0));
};
const second = async (...all: Side[]): Promise<void> => {
  clock.now += 1000;
  for (const s of all) s.j.tick();
  await settle();
};
const stage = (s: Side): string => {
  const a = s.j.view().attempt;
  return a ? `${a.role} ${a.stage} ${a.name}` : `- ${s.j.view().said?.outcome ?? ''}`;
};
const linkOf = (s: Side, name = s.name): string => joinLink(['10.0.0.2:8742'], s.id, s.token ?? makeToken(), name);
/** B shows a code and A reads it. */
async function scan(): Promise<{ a: Side; b: Side }> {
  net.clear();
  const a = side('d-aaa', 'iPhone', ['s:1', 's:2']);
  const b = side('d-bbb', 'iPad', ['s:3']);
  b.token = makeToken();
  const link = joinOf(linkOf(b));
  assert.ok(link);
  a.j.arrived(link);
  await settle();
  return { a, b };
}

test('two Yeses, and nothing of anyone’s goes over before the second', async () => {
  const { a, b } = await scan();
  assert.equal(stage(a), 'scanned ask iPad', 'Join iPad?');
  assert.equal(b.asked, 0, 'reading a code calls no one');
  await a.j.yes();
  await settle();
  assert.equal(stage(b), 'showing ask iPhone', 'iPhone wants to join');
  for (let i = 0; i < 5; i++) await second(a, b);
  assert.equal(stage(a), 'scanned waiting iPad');
  assert.equal(a.sessions.length, 2);
  assert.equal(b.sessions.length, 1);
  assert.equal(a.key, null, 'no key before a Yes');
  assert.equal(b.keys, 0, 'nor on the shown one');
  await b.j.yes();
  await second(a, b);
  assert.equal(a.sessions.length, 3);
  assert.equal(b.sessions.length, 3);
  assert.deepEqual(a.done, ['iPad 1']);
  assert.deepEqual(b.done, ['iPhone 2']);
  assert.deepEqual([...(a.key ?? [])], [...(b.key ?? [])]);
  assert.equal(stage(a), '- ');
  assert.equal(stage(b), '- ');
  assert.equal(b.token, null, 'the code is used');
  assert.deepEqual([...a.failed, ...b.failed], []);
});

test('a join’s own request with the code’s token, sent before Yes, opens nothing', async () => {
  const { b } = await scan();
  const token = b.token ?? makeToken();
  const first = await seal(await tokenKey(token), {
    version: 7,
    devices: [{ id: 'd-aaa', name: 'iPhone', kind: 'phone', addresses: [], met: 0 }],
    have: { objects: {}, sessions: {}, files: [] },
  });
  await assert.rejects(b.j.answer(first), /did not open/);
  assert.equal(b.sessions.length, 1);
});

test('after a No, the code shown next asks anew', async () => {
  const { a, b } = await scan();
  await a.j.yes();
  await settle();
  b.j.no();
  await second(a, b);
  b.token = makeToken();
  const link = joinOf(linkOf(b));
  assert.ok(link);
  a.j.arrived(link);
  await a.j.yes();
  await settle();
  assert.equal(stage(b), 'showing ask iPhone');
});

test('No on the shown one, silence, time over: each a state, and nothing shared', async () => {
  let { a, b } = await scan();
  await a.j.yes();
  await settle();
  b.j.no();
  await second(a, b);
  assert.equal(stage(a), '- no-there');
  assert.equal(stage(b), '- no-here');
  assert.equal(b.token, null, 'a refused code is let go');

  ({ a, b } = await scan());
  await a.j.yes();
  await settle();
  net.delete(b.id);
  for (let i = 0; i < 12; i++) await second(a);
  assert.equal(stage(a), '- silent');

  ({ a, b } = await scan());
  await a.j.yes();
  await settle();
  for (let i = 0; i < 121; i++) await second(a, b);
  assert.match(stage(a), /^- (time|silent)$/);
  assert.match(stage(b), /^- (time|silent)$/);
  await b.j.yes();
  await second(a, b);
  assert.equal(a.sessions.length, 2, 'a Yes after the time is over joins nothing');
  assert.equal(b.sessions.length, 1);
  assert.equal(b.keys, 0);
});

test('the one that scanned says No, before or after asking', async () => {
  let { a, b } = await scan();
  a.j.no();
  await second(a, b);
  assert.equal(stage(a), '- no-here');
  assert.equal(b.asked, 0);
  ({ a, b } = await scan());
  await a.j.yes();
  await settle();
  a.j.no();
  await settle();
  assert.equal(stage(b), '- no-there');
});

test('one join at a time: a third device is told why, by code and by number', async () => {
  const { a, b } = await scan();
  await a.j.yes();
  await settle();
  const c = side('d-ccc', 'Mac');
  const link = joinOf(linkOf(b));
  assert.ok(link);
  c.j.arrived(link);
  await c.j.yes();
  await settle();
  assert.equal(stage(c), '- busy');
  assert.equal(stage(b), 'showing ask iPhone');
  await c.j.nearby.press({ id: b.id, name: 'iPad' });
  await settle();
  assert.equal(c.j.nearby.view().said?.outcome, 'busy');
});

test('by number: the same join, with what came said on both, and a code read ends a number quietly', async () => {
  net.clear();
  const a = side('d-aaa', 'iPhone', ['s:1']);
  const b = side('d-bbb', 'iPad', ['s:3', 's:4']);
  await a.j.nearby.press({ id: b.id, name: 'iPad' });
  await settle();
  assert.ok(a.j.nearby.view().attempt?.number);
  await a.j.yes();
  await b.j.yes();
  await second(a, b);
  await second(a, b);
  assert.deepEqual(a.done, ['iPad 2']);
  assert.deepEqual(b.done, ['iPhone 1']);
  assert.equal(b.sessions.length, 3);

  const c = side('d-ccc', 'Mac');
  await c.j.nearby.press({ id: a.id, name: 'iPhone' });
  await settle();
  c.j.arrived({ id: b.id, addresses: ['10.0.0.2:8742'], token: makeToken(), name: 'iPad' });
  assert.equal(c.j.nearby.view().attempt, null);
  assert.equal(c.j.nearby.view().said, null);
});

test('two sets of devices are not joined, and both say so', async () => {
  const { a, b } = await scan();
  for (const s of [a, b]) {
    s.key = makeKey();
    s.known = [{ id: `d-other${s.id.slice(2)}`, name: 'Other', kind: 'phone', addresses: [], met: 1 }];
  }
  await a.j.yes();
  await settle();
  await b.j.yes();
  await second(a, b);
  assert.equal(stage(a), '- two-sets');
  assert.equal(stage(b), '- two-sets');
  assert.equal(b.sessions.length, 1);
  assert.deepEqual([...a.done, ...b.done], []);
});

test('an older app’s code joins nothing and sends nothing; devices joined already still sync', async () => {
  const { a, b } = await scan();
  a.j.no();
  const token = Buffer.from(b.token ?? makeToken()).toString('base64url');
  const old = joinOf(`${SITE}#join=10.0.0.2/8742/d-bbb/${token}`);
  assert.equal(old?.name, '');
  assert.ok(old);
  a.j.arrived(old);
  await a.j.yes();
  for (let i = 0; i < 3; i++) await second(a, b);
  assert.equal(stage(a), '- old');
  assert.equal(b.asked, 0);
  assert.equal(a.sessions.length, 2);
  assert.equal(a.key, null);

  // joined before: the exchange with the shared key, as ever
  a.key = makeKey();
  b.key = a.key;
  const { sync } = await import('../src/sync.ts');
  await sync(a.j.here, (x) => b.j.answer(x));
  assert.equal(a.sessions.length, 3);
});

test('a code is never over 57 modules; the whole name comes with the first answer', async () => {
  const addresses = ['192.168.100.200:8742', '172.16.100.200:8742', '10.100.100.200:8742'];
  for (const name of ['Robin’s iPhone', 'x'.repeat(64), '漢'.repeat(64), '🌙'.repeat(32)])
    for (const n of [1, 2, 3]) {
      const link = joinLink(addresses.slice(0, n), 'd-0123456789', makeToken(), name);
      assert.ok(encode(link, { ecc: 'Q', border: 0 }).size <= 57, link);
      const read = joinOf(link)?.name ?? '';
      assert.ok(read === name || (read.endsWith('…') && name.startsWith(read.slice(0, -1))), read);
    }
  const { a, b } = await scan();
  b.name = 'Robin’s very long name for the iPad in the quiet room upstairs';
  const link = joinOf(linkOf(b));
  assert.ok(link?.name.endsWith('…'));
  assert.ok(link);
  a.j.arrived(link);
  await a.j.yes();
  await settle();
  assert.equal(a.j.view().attempt?.name, b.name);
});

test('a name from a code or the network is held to 64 characters with no control characters', async () => {
  const long = `A\u0000\u202e${'x'.repeat(10_000)}`;
  assert.equal(cleanName(long).length, 64);
  assert.doesNotMatch(cleanName(long), /[\p{Cc}\u202e]/u);
  assert.equal(cleanName('🌙'.repeat(100)).length, 64);
  assert.equal(chosenName('  ', 'iPhone'), null);
  assert.equal(chosenName('iPhone', 'iPhone'), null);
  assert.equal(chosenName(' Bell\nroom ', 'iPhone'), 'Bell room');
  const raw = Buffer.from(long).toString('base64url').slice(0, 500);
  assert.ok(
    (joinOf(`${joinLink(['10.0.0.2:8742'], 'd-bbb', makeToken(), 'x').replace(/[^/]*$/, '')}${raw}`)?.name.length ??
      0) <= 64,
  );

  const { a, b } = await scan();
  a.name = long;
  await a.j.yes();
  await settle();
  assert.equal(b.j.view().attempt?.name.length, 64);
  await b.j.yes();
  await second(a, b);
  assert.equal(b.known.find((d) => d.id === a.id && 'name' in d && d.name.length <= 64)?.id, a.id);
});

test('a link that is not another device’s code is not read', () => {
  const t = Buffer.from(makeToken()).toString('base64url');
  for (const x of [
    'https://example.com/join/#10.0.0.2/8742/d-a/x',
    `${SITE}join/#8.8.8.8/8742/d-a/${t}/aVBhZA`,
    `${SITE}join/#10.0.0.2/8742/d-a/short/aVBhZA`,
    `${SITE}play/#score:x`,
    'hello',
  ])
    assert.equal(joinOf(x), null, x);
  assert.equal(joinOf(`#join=10.0.0.2/8742/d-a/${t}/aVBhZA`)?.name, 'iPad');
});

test('a name is given and asked for only while + shows; an ask already standing goes on', async () => {
  net.clear();
  const a = side('d-aaa', 'iPhone');
  const b = side('d-bbb', 'iPad');
  b.adding = false;
  assert.equal(await a.j.nearby.look(b.id), null);
  await a.j.nearby.press({ id: b.id, name: 'iPad' });
  await settle();
  assert.equal(b.j.nearby.view().attempt, null);
  b.adding = true;
  b.token = makeToken();
  const link = joinOf(linkOf(b));
  assert.ok(link);
  b.adding = false;
  a.j.nearby.cancel();
  a.j.arrived(link);
  await a.j.yes();
  await settle();
  assert.equal(b.j.view().attempt, null);
  b.adding = true;
  await second(a);
  assert.equal(stage(b), 'showing ask iPhone');
  b.adding = false;
  await b.j.yes();
  await second(a, b);
  assert.deepEqual(b.done, ['iPhone 0']);
});

test('after Yes, knocks that never join end it, and the token is closed', async () => {
  const { a, b } = await scan();
  const token = b.token ?? makeToken();
  const knock = async (): Promise<Uint8Array> =>
    seal(await tokenKey(token), { knock: { from: a.id, name: 'iPhone', to: b.id } });
  await b.j.answer(await knock());
  await b.j.yes();
  for (let i = 0; i < 40; i++) {
    clock.now += 1000;
    // answered while it stands, refused once it has ended
    await b.j.answer(await knock()).catch(() => undefined);
    b.j.tick();
  }
  assert.equal(stage(b), '- silent');
  assert.equal(b.j.here.token(), null);
});

test('only a plain private address passes, in a code and in another device’s records', () => {
  for (const x of ['010.8.8.8', '0172.16.1.1', '10.0.0.01', '8.8.8.8', '10.0.0', '10.0.0.256', '0x0a.0.0.1'])
    assert.equal(isPrivate(`${x}:8742`), false, x);
  for (const x of ['10.0.0.2:8742', '172.31.255.255:1', '192.168.1.23']) assert.equal(isPrivate(x), true, x);
  const t = Buffer.from(makeToken()).toString('base64url');
  assert.equal(joinOf(`${SITE}join/#010.8.8.8,0172.16.1.1/8742/d-x/${t}/eA`), null);
});

// the shells are not run here: held by their source
test('every shell can stop being found, and stops looking when told to rest', () => {
  const text = (f: string): string => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  assert.match(text('src/studio/devices.ts'), /!key && keyKnown && !nearbyPage\.adding\(\)[^\n]*rest\(\)/);
  assert.match(text('android/app/src/main/java/com/healtoletgo/bellsilence/Devices.java'), /stopServiceDiscovery/);
  assert.match(text('ios/App/App/Devices.swift'), /didEnterBackgroundNotification[\s\S]{0,300}stopLooking/);
  assert.match(text('desktop/shell.ts'), /handle\('rest'/);
  assert.match(text('desktop/mdns.ts'), /host: /);
});
