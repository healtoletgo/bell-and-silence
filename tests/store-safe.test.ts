// One safe door to what is kept: no practice, session or file vanishes unseen. Two copies of store.ts
// over one localStorage are two tabs.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

registerHooks({
  resolve: (spec, ctx, next) =>
    spec.startsWith('virtual:')
      ? { url: 'data:text/javascript,export default ""', shortCircuit: true }
      : next(spec, ctx),
});

const kept = new Map<string, string>();
/** Room left for localStorage, in keys that may still be new or grow. */
let full = false;
const idb = new Map<string, unknown>();
const opened: FakeDb[] = [];
interface FakeDb {
  onclose?: () => void;
  onversionchange?: () => void;
  close(): void;
  transaction(): unknown;
}
/** As much of IndexedDB as the stores use: one object store, each request answered in a microtask. */
function fakeDb(): FakeDb {
  let shut = false;
  return {
    close: () => {
      shut = true;
    },
    transaction: () => {
      if (shut) throw new Error('the connection is closing');
      const t: { oncomplete?: () => void } = {};
      setTimeout(() => t.oncomplete?.(), 0);
      const req = (result: () => unknown) => {
        const r: { result?: unknown; onsuccess?: () => void } = {};
        queueMicrotask(() => {
          r.result = result();
          r.onsuccess?.();
        });
        return r;
      };
      return Object.assign(t, {
        objectStore: () => ({
          get: (id: string) => req(() => idb.get(id)),
          put: (v: { id: string }) => req(() => idb.set(v.id, v)),
          getAll: () => req(() => [...idb.values()]),
        }),
      });
    },
  };
}
/** What the tabs do when another writes; a browser tells every tab but the writer, who here finds its own words. */
const hearing: ((e: unknown) => void)[] = [];
const heard = async (): Promise<void> => {
  const before = kept.get('bellsilence.objects.v2');
  for (const f of hearing) f({ key: 'bellsilence.objects.v2' });
  assert.equal(kept.get('bellsilence.objects.v2'), before, 'hearing what another tab wrote writes nothing back');
  // the next write is later than this one
  await new Promise((r) => setTimeout(r, 2));
};
Object.assign(globalThis, {
  addEventListener: (type: string, f: (e: unknown) => void) => type === 'storage' && hearing.push(f),
  localStorage: {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (full) throw new Error('the quota has been exceeded');
      kept.set(k, v);
    },
    removeItem: (k: string) => kept.delete(k),
  },
  indexedDB: {
    open: () => {
      const r: { result?: FakeDb; onsuccess?: () => void } = {};
      queueMicrotask(() => {
        r.result = fakeDb();
        opened.push(r.result);
        r.onsuccess?.();
      });
      return r;
    },
  },
});

/** An element of no page: anything asked of it is another such. */
const nothing = (): unknown => {
  const made = new Map<PropertyKey, unknown>();
  const p: unknown = new Proxy(() => {}, {
    get: (_t, k) => (k === Symbol.toPrimitive ? () => '' : k === 'then' ? undefined : (made.get(k) ?? p)),
    set: (_t, k, v) => {
      made.set(k, v);
      return true;
    },
    apply: () => p,
  });
  return p;
};
/** Whatever a check for an element of some kind is asked, anything there is one. */
const Any = { [Symbol.hasInstance]: (v: unknown): boolean => !!v };
const page = nothing() as { getElementById: unknown };
page.getElementById = () => {
  const e = nothing() as { tagName: string };
  e.tagName = 'div';
  return e;
};
// dom.ts first, before there is a page for it to set up
await import('../src/dom.ts');
Object.assign(globalThis, {
  window: nothing(),
  requestAnimationFrame: () => 0,
  document: page,
  HTMLElement: Any,
  HTMLDivElement: Any,
  HTMLButtonElement: Any,
});

const KEY = 'bellsilence.objects.v2';
type Store = typeof import('../src/studio/store.ts');
let tabs = 0;
const tab = (): Promise<Store> => import(`../src/studio/store.ts?tab=${++tabs}`) as Promise<Store>;
const make = (s: Store, name: string): string =>
  s.mutate(() => {
    const id = `o:${name}`;
    s.S.user[id] = { id, proto: 'score:new-practice', own: { name }, catalog: true };
    return id;
  }) as string;
const stored = (): string[] =>
  Object.values((JSON.parse(kept.get(KEY) ?? '{}') as { user: Record<string, { own: { name: string } }> }).user)
    .map((o) => o.own.name)
    .sort();
const copies = (): string[] => [...kept].filter(([k]) => k.startsWith(`${KEY}.damaged`)).map(([, v]) => v);
const reset = (raw?: string): void => {
  kept.clear();
  hearing.length = 0;
  full = false;
  if (raw !== undefined) kept.set(KEY, raw);
};

test('A1: a tab never writes over what another kept, and Undo undoes its own change only', async () => {
  reset();
  const a = await tab();
  const b = await tab();
  make(a, 'Mine');
  make(b, 'Theirs');
  assert.deepEqual(stored(), ['Mine', 'Theirs']);
  a.mutate(() => {
    const o = a.S.user['o:Mine'];
    if (o) o.own.name = 'Renamed';
  });
  assert.deepEqual(stored(), ['Renamed', 'Theirs']);
  a.doUndo();
  assert.deepEqual(stored(), ['Mine', 'Theirs']);
  b.mutate(() => delete b.S.user['o:Theirs']);
  make(a, 'Third');
  assert.deepEqual(stored(), ['Mine', 'Third']);
});

test('A1: Undo leaves what another tab wrote in the same practice, and says so when it is the same words', async () => {
  reset();
  const a = await tab();
  const b = await tab();
  make(a, 'Mine');
  await heard();
  const own = (s: Store) => (s.S.user['o:Mine']?.own ?? {}) as { name?: string; notes?: string };
  make(b, 'Theirs');
  await heard();
  a.mutate(() => {
    own(a).name = 'Renamed';
  });
  await heard();
  b.mutate(() => {
    own(b).notes = 'kept';
  });
  await heard();
  a.doUndo();
  await heard();
  assert.equal(own(a).name, 'Mine');
  assert.match(kept.get(KEY) ?? '', /"notes":"kept"/);
  a.mutate(() => {
    own(a).name = 'Again';
  });
  await heard();
  b.mutate(() => {
    own(b).name = 'Later';
  });
  await heard();
  a.doUndo();
  await heard();
  assert.deepEqual(stored(), ['Later', 'Theirs']);
});

test('A1: a built-in opened in two tabs is written by each once, and not for ever', async () => {
  reset();
  const a = await tab();
  const b = await tab();
  for (const [s, id] of [
    [a, 'o:draft-a'],
    [b, 'o:draft-b'],
  ] as const) {
    s.S.user[id] = { id, proto: 'score:new-practice', own: {}, draft: true };
    s.doc.root = id;
    s.persist();
    await heard();
  }
  await heard();
});

test('A2: a newer store is never written over', async () => {
  const raw = JSON.stringify({ version: 99, user: {}, root: null });
  reset(raw);
  const a = await tab();
  make(a, 'Mine');
  assert.equal(kept.get(KEY), raw);
  assert.match(a.damageNote() ?? '', /Update Bell & Silence/);
});

test('A2: a damaged store is not written over when no copy can be kept', async () => {
  reset('{"version":7,');
  full = true;
  const a = await tab();
  full = false;
  make(a, 'Mine');
  assert.equal(kept.get(KEY), '{"version":7,');
  assert.match(a.damageNote() ?? '', /nothing will be written over/);
});

test('A2: each damage has its own copy', async () => {
  reset('first');
  make(await tab(), 'Mine');
  kept.set(KEY, 'second');
  make(await tab(), 'Mine');
  assert.deepEqual(copies(), ['first', 'second']);
});

test('A5: one bad object among good is counted, and the whole is copied', async () => {
  const good = { id: 'o:good', proto: 'score:new-practice', own: { name: 'Good' }, catalog: true };
  const raw = JSON.stringify({ version: 7, user: { 'o:good': good, 'o:bad': { id: 'o:bad' } }, root: null });
  reset(raw);
  const a = await tab();
  assert.match(a.damageNote() ?? '', /^1 kept thing could not be read/);
  assert.deepEqual(copies(), [raw]);
});

test('A6: a value a merge cannot keep is counted and copied', async () => {
  reset();
  const a = await tab();
  const bad = {
    id: 'o:x',
    proto: 'score:new-practice',
    own: { name: 'X', duration: 'long' },
    catalog: true,
    written: 1,
  };
  const t = a.takeMerged([bad as never]);
  assert.equal(t.dropped, 1);
  assert.match(copies().join(), /"duration":"long"/);
});

test('A7: Import says what it added and what it could not read', async () => {
  reset();
  idb.clear();
  const { importText } = await import('../src/studio/transfer.ts');
  const session = { id: 's1', of: 'o:good', stretches: [], played: {}, written: 5 };
  const words = await importText(
    JSON.stringify({
      format: 'bellsilence',
      version: 7,
      objects: [{ id: 'o:good', proto: 'score:new-practice', own: { name: 'Good' }, catalog: true }, { id: 'o:bad' }],
      sessions: [session, { id: 's2' }, null],
      assets: {},
    }),
  );
  assert.equal(words, 'Added 1 session and 1 practice. 1 thing and 2 sessions in the file could not be read.');
});

test('A8: a connection the browser closed is opened again at the next use', async () => {
  const { everything } = await import('../src/time/db.ts');
  await everything();
  const d = opened.at(-1);
  d?.close();
  d?.onclose?.();
  await everything();
  d?.onversionchange?.();
});

test('A9: a session owed to Health but not kept here is never sent as a deletion', async () => {
  const { toSend } = await import('../src/time/owed.ts');
  const gone = { id: 's2', deleted: 3 };
  const t = toSend(
    new Map([
      ['s1', 'set'],
      ['s2', 'set'],
    ] as const),
    new Map([['s2', gone]]) as never,
  );
  assert.deepEqual(t.send, [[gone, 'set']]);
  assert.deepEqual(t.lost, ['s1']);
});
