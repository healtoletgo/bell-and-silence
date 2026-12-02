// merge: the one way two stores become one (DESIGN.md, "Records"). Import is a merge; a sync folder
// later is merges. Pure: commutative, associative and idempotent, so order and repeats never matter.
// What is kept is a thing (an object, a session) or its tombstone ({id, deleted}); by id, the later
// write wins whole: a thing's `written` against a tombstone's `deleted`. On equal stamps the
// tombstone wins, then the greater canonical JSON, so every device decides the same way.
import type { Obj, PropKey, Store } from './score/index.ts';
import * as K from './score/index.ts';
import type { Session, Tombstone } from './time/session.ts';

/** A thing, or what is left of it once deleted. */
export type Kept<T> = T | Tombstone;
export const isGone = <T>(k: Kept<T>): k is Tombstone => typeof k === 'object' && k !== null && 'deleted' in k;

/** The file's own name for itself, and the version of the store whose objects it carries. */
export const FORMAT = 'bellsilence';
/** A file's worth of what is kept: everything (Export everything), or one thing and what it uses. */
export interface Bundle {
  format: typeof FORMAT;
  /** the store's version (store.ts VERSION): its objects are read through the same migrations */
  version: number;
  objects: Kept<Obj>[];
  sessions: Kept<Session>[];
  /** files people added, by their ids: their type, and their bytes */
  assets: Record<string, Asset>;
}
/**
 * A file people added, as a bundle carries it: its type, and its bytes in base64 (a bundle that is
 * one file: Export); or none, when its bytes lie beside the bundle (a sync folder's files/<id>).
 */
export interface Asset {
  type: string;
  data?: string;
}

// ---------- the sync folder's names ----------
/** A device's bundle in the sync folder: named by the device, which alone writes it. */
export const deviceFile = (device: string): string => `${device}.json`;
/** Which of the folder's files are bundles to take in: every .json (another device's, a conflict copy, an export dropped in). */
export const isBundleName = (name: string): boolean => name.endsWith('.json');
/** A file as a bundle carries it, as bytes of its type: from the bundle (base64), or from beside it; null when it is in neither, or is no file. */
export async function blobOf(a: unknown, beside: () => Promise<Blob | null>): Promise<Blob | null> {
  if (!K.isObj(a) || typeof a['type'] !== 'string') return null;
  const type = a['type'];
  if (typeof a['data'] === 'string')
    return new Blob([Uint8Array.from(atob(a['data']), (c) => c.charCodeAt(0))], { type });
  const b = await beside();
  return b ? new Blob([b], { type }) : null;
}
/** Whether an id can name a file in the folder as it is (ids are letters and digits; one from elsewhere may not be). */
export const isFileId = (id: string): boolean => /^[A-Za-z0-9]{1,64}$/.test(id);

/** When it was last written: a thing's `written`, a tombstone's `deleted`; never written, 0. */
const stamp = (k: Kept<{ written?: number }>): number => (isGone(k) ? k.deleted : (k.written ?? 0));
/** JSON with its keys in order: the same value is the same text on every device. */
export function canonical(x: unknown): string {
  return JSON.stringify(x, (_k, v: unknown) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : 1)))
      : v,
  );
}
/** Of two kept under one id, the one that stays. */
export function later<T extends { id: string; written?: number }>(a: Kept<T>, b: Kept<T>): Kept<T> {
  const sa = stamp(a);
  const sb = stamp(b);
  if (sa !== sb) return sa > sb ? a : b;
  if (isGone(a) !== isGone(b)) return isGone(a) ? a : b;
  return canonical(a) >= canonical(b) ? a : b;
}
/** Two lists of what is kept, as one: by id, the later of each. In id order. */
export function mergeKept<T extends { id: string; written?: number }>(
  a: readonly Kept<T>[],
  b: readonly Kept<T>[],
): Kept<T>[] {
  const by = new Map<string, Kept<T>>();
  for (const k of [...a, ...b]) {
    const was = by.get(k.id);
    by.set(k.id, was ? later(was, k) : k);
  }
  return [...by.values()].sort((x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
}
/** Two bundles as one: objects and sessions by id, the later of each; files by union (an id is its bytes). */
export function merge(a: Bundle, b: Bundle): Bundle {
  const assets: Record<string, Asset> = {};
  for (const id of [...Object.keys(a.assets), ...Object.keys(b.assets)].sort()) {
    const x = a.assets[id];
    const y = b.assets[id];
    // the same id is the same file; should two ever differ, every device keeps the same one
    assets[id] = x && y ? (canonical(x) >= canonical(y) ? x : y) : ((x ?? y) as Asset);
  }
  return {
    format: FORMAT,
    version: Math.max(a.version, b.version),
    objects: mergeKept(a.objects, b.objects),
    sessions: mergeKept(a.sessions, b.sessions),
    assets,
  };
}

// ---------- Undo, over what a merge brought ----------
/** What an edit changed of a store's objects: each, as it was before (undefined: it was not there). */
export function changes(
  before: Readonly<Record<string, Obj>>,
  after: Readonly<Record<string, Obj>>,
): Map<string, Obj | undefined> {
  const out = new Map<string, Obj | undefined>();
  for (const id of new Set([...Object.keys(before), ...Object.keys(after)]))
    if (JSON.stringify(before[id]) !== JSON.stringify(after[id])) out.set(id, before[id]);
  return out;
}
/** Put back what an edit changed, over the objects as they are now: anything else (what a merge brought since) stays. */
export function putBack(user: Record<string, Obj>, was: ReadonlyMap<string, Obj | undefined>): void {
  for (const [id, o] of was)
    if (o) user[id] = structuredClone(o);
    else delete user[id];
}

// ---------- the one gate: what a store must be, after reading it and after a merge ----------
/** A name a merge gave way: what it was, and what it is now. */
export interface Rename {
  kind: K.Kind;
  from: string;
  to: string;
}
/** Newest first, then by id: the order every device fixes things in, so each makes the same fix. */
const newestFirst = (a: Obj, b: Obj): number =>
  (b.written ?? 0) - (a.written ?? 0) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
/** Whether `to` is reached from `from` through bases and contents. */
function reaches(S: Store, from: string, to: string, seen = new Set<string>()): boolean {
  if (from === to) return true;
  if (seen.has(from)) return false;
  seen.add(from);
  const o = K.get(S, from);
  if (!o) return false;
  return (!!o.proto && reaches(S, o.proto, to, seen)) || (o.own.contents ?? []).some((c) => reaches(S, c, to, seen));
}
/**
 * Make the store what it must be, the same way on every device: a place in a score that would hold
 * the score itself (two devices each put one inside the other) is let go, from the newest written;
 * then what cannot be read is dropped (a chain that does not end, a value its kind cannot have, a
 * place naming what is gone); then one draft per built-in (the newest stays the draft, any other
 * becomes yours, named apart: nothing is lost); then a name is one thing in its kind (the oldest
 * keeps it). Returns whether anything was dropped, and the names given way.
 */
export function admit(S: Store): { dropped: boolean; renames: Rename[] } {
  for (const o of Object.values(S.user).sort(newestFirst)) {
    const list = o.own.contents;
    if (list?.some((c) => reaches(S, c, o.id))) o.own.contents = list.filter((c) => !reaches(S, c, o.id));
  }
  const dropped = repair(S);
  const renames: Rename[] = [];
  const drafts = new Map<string, Obj[]>();
  for (const o of Object.values(S.user))
    if (o.draft && o.proto) drafts.set(o.proto, [...(drafts.get(o.proto) ?? []), o]);
  for (const [base, list] of drafts) {
    for (const o of list.sort(newestFirst).slice(1)) {
      const kind = K.kindOf(S, o.id);
      if (!kind) continue;
      const was = K.resolve(S, base, 'name') ?? K.displayName(S, base);
      delete o.draft;
      o.catalog = true;
      o.own.name = K.freeName(S, kind, was, o.id);
      renames.push({ kind, from: was, to: o.own.name });
    }
  }
  const oldestFirst = Object.values(S.user)
    .filter((o) => o.catalog)
    .sort((a, b) => -newestFirst(a, b));
  for (const o of oldestFirst) {
    const kind = K.kindOf(S, o.id);
    const name = kind ? K.resolve(S, o.id, 'name') : undefined;
    if (!kind || !name) continue;
    // taken by a built-in, or by one of yours kept longer
    const before = oldestFirst.slice(0, oldestFirst.indexOf(o)).map((x) => x.id);
    const taken = (n: string): boolean =>
      Object.values(S.builtin).some(
        (x) => x.catalog && K.kindOf(S, x.id) === kind && K.resolve(S, x.id, 'name') === n,
      ) || before.some((id) => K.kindOf(S, id) === kind && K.resolve(S, id, 'name') === n);
    if (!taken(name)) continue;
    const b = name.replace(/ \d+$/, '');
    let i = 2;
    while (taken(`${b} ${i}`) || K.nameTaken(S, kind, `${b} ${i}`, o.id)) i++;
    o.own.name = `${b} ${i}`;
    renames.push({ kind, from: name, to: o.own.name });
  }
  return { dropped, renames };
}
/**
 * Drop what cannot be read: objects whose chain does not end or that have no kind, values a kind
 * cannot have, and list entries naming objects that are gone.
 */
function repair(store: Store): boolean {
  let dropped = false;
  for (let changed = true; changed; ) {
    changed = false;
    for (const id of Object.keys(store.user).sort()) {
      let kind: K.Kind | null = null;
      try {
        kind = K.hasCycle(store, id) ? null : K.kindOf(store, id);
      } catch {
        // quiet: an object whose kind cannot be read is dropped, and the dropping is said
        kind = null;
      }
      const o = store.user[id];
      if (!kind || !o) {
        delete store.user[id];
        changed = dropped = true;
        continue;
      }
      for (const key of Object.keys(o.own) as PropKey[]) {
        if (K.propError(kind, key, o.own[key]) === null) continue;
        delete o.own[key];
        changed = dropped = true;
      }
      const list = o.own.contents;
      if (list?.some((c) => !K.get(store, c))) {
        o.own.contents = list.filter((c) => K.get(store, c));
        changed = dropped = true;
      }
    }
  }
  return dropped;
}
