// merge: the one way two stores become one (DESIGN.md, "Records"). Import is a merge; a sync with
// another of your devices is merges (sync.ts). Pure: commutative, associative and idempotent, so order and repeats never matter.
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
/** A file people added, as a bundle carries it: its type, and its bytes in base64. */
export interface Asset {
  type: string;
  data: string;
}

/** Bytes as base64 (a file carried in a bundle, a sound passed to the shell, a sealed key). */
export function base64Of(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
/** Base64 as bytes: what base64Of made, back. */
export function bytesOf(s: string): Uint8Array<ArrayBuffer> {
  // a loop: Uint8Array.from would first make an array of a value per byte, more than a phone holds for a large file
  const raw = atob(s);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

/** A file as a bundle carries it, as bytes of its type; null when it is no file. */
export function blobOf(a: unknown): Blob | null {
  if (!K.isObj(a) || typeof a['type'] !== 'string' || typeof a['data'] !== 'string') return null;
  return new Blob([bytesOf(a['data'])], { type: a['type'] });
}

/** When a thing was last written (its `written`; never written, 0): the stamp things and sessions merge by (a device's is its `met`). */
export const written = (t: { written?: number }): number => t.written ?? 0;
/** When it was last written, by `on`: a thing's own stamp, a tombstone's `deleted`. */
const stamp = <T>(k: Kept<T>, on: (t: T) => number): number => (isGone(k) ? k.deleted : on(k));
/** JSON with its keys in order: the same value is the same text on every device. */
export function canonical(x: unknown): string {
  return JSON.stringify(x, (_k, v: unknown) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : 1)))
      : v,
  );
}
/** Of two kept under one id, the one that stays: the later by `on` (`written`; a device's `met`). */
export function later<T extends { id: string; written?: number }>(
  a: Kept<T>,
  b: Kept<T>,
  on: (t: T) => number,
): Kept<T> {
  const sa = stamp(a, on);
  const sb = stamp(b, on);
  if (sa !== sb) return sa > sb ? a : b;
  if (isGone(a) !== isGone(b)) return isGone(a) ? a : b;
  return canonical(a) >= canonical(b) ? a : b;
}
/** Two lists of what is kept, as one: by id, the later of each (by `on`). In id order. */
export function mergeKept<T extends { id: string; written?: number }>(
  a: readonly Kept<T>[],
  b: readonly Kept<T>[],
  on: (t: T) => number,
): Kept<T>[] {
  const by = new Map<string, Kept<T>>();
  for (const k of [...a, ...b]) {
    const was = by.get(k.id);
    by.set(k.id, was ? later(was, k, on) : k);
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
    objects: mergeKept(a.objects, b.objects, written),
    sessions: mergeKept(a.sessions, b.sessions, written),
    assets,
  };
}

// ---------- sync: what a device has, and what another lacks ----------
/**
 * What a device keeps, as two devices compare it (`have`): each thing's and session's id (tombstones
 * too) → the SHA-256 of its canonical JSON, its first 16 bytes in hex; and the ids of its files (an
 * id is its bytes, so the id is enough).
 */
export interface Digest {
  objects: Record<string, string>;
  sessions: Record<string, string>;
  files: string[];
}
const hex = (b: Uint8Array): string => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
const hashOf = async (k: unknown): Promise<string> =>
  hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical(k)))).subarray(0, 16));
/** The digest of what a device keeps: its things and sessions, and the ids of its files. */
export async function digest(kept: {
  objects: readonly Kept<{ id: string }>[];
  sessions: readonly Kept<{ id: string }>[];
  files: Iterable<string>;
}): Promise<Digest> {
  const of = async (list: readonly Kept<{ id: string }>[]): Promise<Record<string, string>> =>
    Object.fromEntries(await Promise.all(list.map(async (k) => [k.id, await hashOf(k)] as const)));
  return { objects: await of(kept.objects), sessions: await of(kept.sessions), files: [...kept.files].sort() };
}
/** What `mine` held, less `missing` (ids the other wanted and was not given). */
export function less(mine: Digest, missing: Iterable<string>): Digest {
  const out = { objects: { ...mine.objects }, sessions: { ...mine.sessions }, files: [...mine.files] };
  for (const id of missing) {
    delete out.objects[id];
    delete out.sessions[id];
    out.files = out.files.filter((f) => f !== id);
  }
  return out;
}

/**
 * Of two digests, what each side should send: `give`, the ids `mine` holds that `have` lacks or holds
 * differently; `want`, the ids `have` holds that `mine` lacks or holds differently. A thing held
 * differently is in both, so each side gets the other's and merge decides, the same way on both.
 */
export function lacking(mine: Digest, have: Digest): { give: string[]; want: string[] } {
  const give = new Set<string>();
  const want = new Set<string>();
  for (const part of ['objects', 'sessions'] as const) {
    const a = mine[part];
    const b = have[part];
    for (const [id, h] of Object.entries(a)) if (!Object.hasOwn(b, id) || b[id] !== h) give.add(id);
    for (const [id, h] of Object.entries(b)) if (!Object.hasOwn(a, id) || a[id] !== h) want.add(id);
  }
  const theirs = new Set(have.files);
  const ours = new Set(mine.files);
  for (const id of ours) if (!theirs.has(id)) give.add(id);
  for (const id of theirs) if (!ours.has(id)) want.add(id);
  return { give: [...give].sort(), want: [...want].sort() };
}

// ---------- Undo, over what a merge brought ----------
/** An object an edit changed: as it was, and as the edit left it (undefined: it was not there). */
export interface Change {
  was: Obj | undefined;
  left: Obj | undefined;
}
/** What an edit changed of a store's objects. */
export function changes(
  before: Readonly<Record<string, Obj>>,
  after: Readonly<Record<string, Obj>>,
): Map<string, Change> {
  const out = new Map<string, Change>();
  for (const id of new Set([...Object.keys(before), ...Object.keys(after)]))
    if (JSON.stringify(before[id]) !== JSON.stringify(after[id]))
      out.set(id, structuredClone({ was: before[id], left: after[id] }));
  return out;
}
const same = (a: unknown, b: unknown): boolean => canonical([a]) === canonical([b]);
type Values = Record<string, unknown>;
/** Put back, in `now`, each value that differs between `left` and `was`; how many have been changed by another since, and stay. */
function valuesBack(now: object, was: object, left: object): number {
  const [n, w, l] = [now, was, left] as [Values, Values, Values];
  let kept = 0;
  for (const key of new Set([...Object.keys(w), ...Object.keys(l)])) {
    if (key === 'own' || key === 'written' || same(w[key], l[key])) continue;
    if (!same(n[key], l[key])) kept++;
    else if (key in w) n[key] = structuredClone(w[key]);
    else delete n[key];
  }
  return kept;
}
/**
 * Undo an edit over the objects as they are now: each value it changed goes back, and everything else (what
 * a merge brought since, in the same object too) stays. Returns how many values another has changed since,
 * or things it has deleted: those are left as they are.
 */
export function putBack(user: Record<string, Obj>, edit: ReadonlyMap<string, Change>): number {
  let kept = 0;
  const made: string[] = [];
  for (const [id, { was, left }] of edit) {
    const now = user[id];
    if (!was) made.push(id);
    else if (!left) user[id] ??= structuredClone(was);
    else if (!now) kept++;
    else kept += valuesBack(now, was, left) + valuesBack(now.own, was.own, left.own);
  }
  // what it made goes, unless another has put it in something since
  for (const id of made) {
    const held = Object.values(user).some(
      (o) => !made.includes(o.id) && (o.proto === id || o.own.contents?.includes(id)),
    );
    if (held) kept++;
    else delete user[id];
  }
  return kept;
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
 * then what cannot be read is dropped, and counted (a chain that does not end, a value its kind cannot have, a
 * place naming what is gone); then one draft per built-in (the newest stays the draft, any other
 * becomes yours, named apart: nothing is lost); then a name is one thing in its kind (the oldest
 * keeps it). Returns how many things lost something, and the names given way.
 */
export function admit(S: Store): { dropped: number; renames: Rename[] } {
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
function repair(store: Store): number {
  const dropped = new Set<string>();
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
        dropped.add(id);
        changed = true;
        continue;
      }
      for (const key of Object.keys(o.own) as PropKey[]) {
        if (K.propError(kind, key, o.own[key]) === null) continue;
        delete o.own[key];
        dropped.add(id);
        changed = true;
      }
      const list = o.own.contents;
      if (list?.some((c) => !K.get(store, c))) {
        o.own.contents = list.filter((c) => K.get(store, c));
        dropped.add(id);
        changed = true;
      }
    }
  }
  return dropped.size;
}
