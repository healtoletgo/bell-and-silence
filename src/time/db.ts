// Where sessions are kept: this browser's IndexedDB (`bellsilence-time`, beside the assets' store),
// not localStorage, which is small and shared with the scores. Structured clone keeps ∞ (an open
// piece's duration) as it is.

import { canonical, later, written } from '../merge.ts';
import * as T from './session.ts';
import { type Kept, type Session, stale } from './session.ts';

const DB = 'bellsilence-time';
const STORE = 'sessions';
let dbp: Promise<IDBDatabase> | null = null;
function db(): Promise<IDBDatabase> {
  dbp ??= new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  // quiet: the caller hears the failure from dbp itself; here it is only forgotten, so the next use tries again
  dbp.catch(() => {
    dbp = null;
  });
  return dbp;
}
const done = (t: IDBTransaction): Promise<void> =>
  new Promise((res, rej) => {
    t.oncomplete = () => res();
    t.onerror = () => rej(t.error);
    // a full disk aborts without an error event
    t.onabort = () => rej(t.error ?? new Error('this browser has no room to remember the session'));
  });

/** Keep a session (or its tombstone), over what was kept under its id. */
export async function keep(k: Kept): Promise<void> {
  const t = (await db()).transaction(STORE, 'readwrite');
  const st = t.objectStore(STORE);
  let was: Kept | undefined;
  const r = st.get(k.id);
  r.onsuccess = () => {
    was = r.result as Kept | undefined;
    st.put(k);
  };
  await done(t);
  for (const f of hearing) f(k, was);
}
/**
 * Change a session as it is kept now, in one step (read, change, write): each writer changes only
 * what is its own (the player its stretches and how, Time its notes and rating), so neither undoes the other.
 * `f` is given what is kept (nothing when there is none, or it was deleted) and returns what to
 * keep, or null to keep nothing. What was kept is heard, as keep's is.
 */
export async function amend(id: string, f: (kept: Session | undefined) => Session | null): Promise<Session | null> {
  const t = (await db()).transaction(STORE, 'readwrite');
  const st = t.objectStore(STORE);
  let out: Session | null = null;
  let was: Kept | undefined;
  const r = st.get(id);
  r.onsuccess = () => {
    was = r.result as Kept | undefined;
    out = f(was && !T.isTombstone(was) ? was : undefined);
    if (out) st.put(out);
  };
  await done(t);
  const kept: Session | null = out;
  if (kept) for (const h of hearing) h(kept, was);
  return kept;
}
/**
 * Merge one kept session (or its tombstone) in, from elsewhere (Import, later a sync), against what
 * is kept here, tombstones too: the later stays (merge.ts `later`), in one step. Whether it changed
 * what is kept; what was kept is heard.
 */
export async function mergeIn(k: Kept): Promise<boolean> {
  const t = (await db()).transaction(STORE, 'readwrite');
  const st = t.objectStore(STORE);
  let out: Kept | null = null;
  let was: Kept | undefined;
  const r = st.get(k.id);
  r.onsuccess = () => {
    was = r.result as Kept | undefined;
    const win = was ? later<Session>(was, k, written) : k;
    if (win !== was && canonical(win) !== canonical(was)) {
      st.put(win);
      out = win;
    }
  };
  await done(t);
  const kept: Kept | null = out;
  if (kept) for (const h of hearing) h(kept, was);
  return !!kept;
}
const hearing = new Set<(k: Kept, was: Kept | undefined) => void>();
/** Hear each thing kept, once it is written (a session, a checkpoint of one, a tombstone), and what was kept under its id before. */
export const onKept = (f: (k: Kept, was: Kept | undefined) => void): void => {
  hearing.add(f);
};
/** Everything kept, tombstones included. */
export async function everything(): Promise<Kept[]> {
  const d = await db();
  return new Promise((res, rej) => {
    const r = d.transaction(STORE).objectStore(STORE).getAll();
    r.onsuccess = () => res(r.result as Kept[]);
    r.onerror = () => rej(r.error);
  });
}
/** The sessions, oldest first (no tombstones). */
export async function sessions(): Promise<Session[]> {
  return (await everything())
    .filter((k): k is Session => !T.isTombstone(k))
    .sort((a, b) => T.startedAt(a) - T.startedAt(b));
}
/** At launch: an open session not written for a while is not playing anywhere; it ends where it was last written. */
export async function interruptStale(now: number): Promise<void> {
  for (const s of await sessions()) {
    if (!stale(s, now)) continue;
    // it reached its end and was not closed (Done, Discard or Again never came): it is complete
    const c = T.close(s, s.written, T.reachedEnd(s) ? 'complete' : 'interrupted');
    // rule one: a stale play too short is not kept
    if (T.kept(c)) await keep(c);
    else await forget(s.id, now);
  }
}
/** Delete a session: its tombstone is kept in its place. */
export const forget = (id: string, now: number): Promise<void> => keep({ id, deleted: now });
