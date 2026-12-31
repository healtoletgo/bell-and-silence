// Prototype objects and composition. The kernel is resolve, set, restore, rebase and instantiate;
// a score's list is localized (copied, children and all) on its first edit. DESIGN.md, v4.
import { Bug, Said } from '../errors.ts';
import { patternOf, propError } from './kinds.ts';
import { type Heart, KINDS, type Kind, type Obj, type Own, type PropKey, type Props, type Store } from './types.ts';

const has = (o: Own, key: PropKey): boolean => Object.hasOwn(o, key);
const MAX_CHAIN = 1000;

export function createStore(builtins: readonly Obj[], user: Record<string, Obj> = {}): Store {
  const S: Store = { builtin: {}, user };
  for (const o of builtins) S.builtin[o.id] = o;
  return S;
}
/**
 * A new object's id: `o:` and ten random base-36 characters (about 51 bits), so ids made on two
 * devices never meet when their stores are merged.
 */
export function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  return `o:${Array.from(bytes, (b) => (b % 36).toString(36)).join('')}`;
}

export const get = (S: Store, id: string | null | undefined): Obj | null =>
  id == null ? null : (S.user[id] ?? S.builtin[id] ?? null);

/** The object, which must exist. */
export function obj(S: Store, id: string): Obj {
  const o = get(S, id);
  if (!o) throw new Bug(`no object ${id}`);
  return o;
}
function writable(S: Store, id: string): Obj {
  const o = S.user[id];
  if (!o) throw new Bug(`cannot change a built-in object: ${id}`);
  return o;
}

// ---------- the kernel ----------
function* walk(S: Store, id: string): Generator<Obj> {
  let o = get(S, id);
  for (let n = 0; o; n++) {
    if (n === MAX_CHAIN) throw new Bug(`the prototype chain of ${id} does not end`);
    yield o;
    o = get(S, o.proto);
  }
}
export function resolve<K extends PropKey>(S: Store, id: string, key: K): Props[K] | undefined {
  for (const o of walk(S, id)) if (has(o.own, key)) return o.own[key];
  return undefined;
}
/** Which object on the chain supplies a key; null when nothing does. */
export function source(S: Store, id: string, key: PropKey): string | null {
  for (const o of walk(S, id)) if (has(o.own, key)) return o.id;
  return null;
}
/** Set a property. The kind must have it in that form; a value equal to what it inherits is a Restore. */
export function set<K extends PropKey>(S: Store, id: string, key: K, v: Props[K]): void {
  const o = writable(S, id);
  const kind = kindOf(S, id);
  if (!kind) throw new Bug(`${id} is not a kind of anything`);
  const err = propError(kind, key, v);
  if (err) throw new Bug(err);
  // a name typed is kept as typed (the shown name never falls back to a derived one)
  if (key !== 'name' && o.proto && same(resolve(S, o.proto, key), v)) delete o.own[key];
  else o.own[key] = v;
}
export function restore(S: Store, id: string, key: PropKey): void {
  delete writable(S, id).own[key];
}
/** What you write about a thing is yours: its name and its notes stay across a rebase, and on one of yours they are not changes. */
const OWN: readonly string[] = ['name', 'notes'];
/** Only what you wrote (OWN), of what it has of its own. */
const ownOnly = (own: Own): Own =>
  Object.fromEntries(Object.entries(own).filter(([k, v]) => OWN.includes(k) && v !== undefined)) as Own;
/** Restore everything: back to its prototype as built. One of yours keeps what you wrote (it is still yours). */
export function restoreAll(S: Store, id: string): void {
  const o = writable(S, id);
  o.own = o.catalog ? ownOnly(o.own) : {};
}
/** What Restore would undo: its changes, what you wrote on one of yours not counted. */
export const restorable = (S: Store, id: string): boolean =>
  changedKeys(S, id).some((k) => !OWN.includes(k) || !obj(S, id).catalog);
/**
 * Start an object afresh on another prototype of its own kind; nothing else decides a kind. A name
 * and notes you gave it stay (they are yours, OWN); ones it only inherited follow the new prototype.
 */
export function rebase(S: Store, id: string, protoId: string): void {
  const o = writable(S, id);
  const from = kindOf(S, id);
  const to = kindOf(S, protoId);
  if (from !== to) throw new Bug(`a ${from ?? 'nothing'} cannot be based on a ${to ?? 'nothing'}`);
  o.proto = protoId;
  o.own = ownOnly(o.own);
}
export function instantiate(S: Store, protoId: string | null): string {
  const id = newId();
  S.user[id] = { id, proto: protoId, own: {} };
  return id;
}

// ---------- reading ----------
export const chain = (S: Store, id: string): string[] => Array.from(walk(S, id), (o) => o.id);
export function kindOf(S: Store, id: string): Kind | null {
  const root = chain(S, id).pop();
  return KINDS.find((k) => k === root) ?? null;
}
export const isCatalog = (S: Store, id: string): boolean => !!get(S, id)?.catalog;
/** The nearest catalog prototype on the chain, skipping the object itself. */
export function basedOn(S: Store, id: string): string | null {
  return (
    chain(S, id)
      .slice(1)
      .find((c) => isCatalog(S, c)) ?? null
  );
}
export const contents = (S: Store, id: string): string[] => resolve(S, id, 'contents') ?? [];

export const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
// a contents list that is only a copy of the inherited one is unmodified
function sameTree(S: Store, a: string, b: string): boolean {
  if (a === b) return true;
  const x = get(S, a);
  const y = get(S, b);
  if (!x || !y) return false;
  // an instance of a part that sets nothing of its own is that part
  if (x.proto === b) {
    if (ownKeys(x.own).some((k) => k !== 'contents')) return false;
    if (!x.own.contents) return true;
    const la = contents(S, a);
    const lb = contents(S, b);
    return la.length === lb.length && la.every((c, i) => sameTree(S, c, lb[i] ?? ''));
  }
  if (x.proto !== y.proto) return false;
  const kx = ownKeys(x.own).filter((k) => k !== 'contents');
  const ky = ownKeys(y.own).filter((k) => k !== 'contents');
  if (kx.length !== ky.length || kx.some((k) => !same(x.own[k], y.own[k]))) return false;
  if (!x.own.contents && !y.own.contents) return true;
  const lx = contents(S, a);
  const ly = contents(S, b);
  return lx.length === ly.length && lx.every((c, i) => sameTree(S, c, ly[i] ?? ''));
}
const ownKeys = (o: Own): PropKey[] => Object.keys(o) as PropKey[];

/** The keys it changes: its own values, except a contents list that is only a copy of the inherited one. */
export function changedKeys(S: Store, id: string): PropKey[] {
  const o = obj(S, id);
  return ownKeys(o.own).filter((k) => {
    if (k !== 'contents') return true;
    const inherited = o.proto ? contents(S, o.proto) : [];
    const mine = o.own.contents ?? [];
    return mine.length !== inherited.length || mine.some((c, i) => !sameTree(S, c, inherited[i] ?? ''));
  });
}
/** Modified means it changes something, its name included. */
export const isModified = (S: Store, id: string): boolean => changedKeys(S, id).length > 0;

// ---------- composition ----------
/** A score's first edit gives it its own copy of the inherited list, children and all. */
export function localize(S: Store, id: string): string[] {
  const o = writable(S, id);
  // a built-in's part becomes an instance of that part as built, so only what is changed here is
  // its own (and restoring goes back to the built-in's); anything else is copied
  o.own.contents ??= contents(S, id).map((c) => (S.builtin[c] ? instantiate(S, c) : duplicate(S, c)));
  return o.own.contents;
}
/** The object at a path of list indices from a working root, localizing every score on the way. */
export function reach(S: Store, rootId: string, path: readonly number[]): string {
  let id = rootId;
  for (const i of path) {
    const next = localize(S, id)[i];
    if (!next) throw new Bug('no object at that path');
    id = next;
  }
  return id;
}
/** Read-only: the object at a path without localizing; null when there is none. */
export function at(S: Store, rootId: string, path: readonly number[]): string | null {
  let id: string | undefined = rootId;
  for (const i of path) {
    if (id === undefined) return null;
    id = contents(S, id)[i];
  }
  return id ?? null;
}
const clamp = (i: number, n: number): number => Math.max(0, Math.min(i, n));
/** What an edit leaves: the working root (Keep at the root replaces it), and the place of its result, if any. */
export interface At {
  root: string;
  path: number[] | null;
}
/** A new instance of a prototype, in a score at an index. */
export function insert(S: Store, rootId: string, scorePath: readonly number[], index: number, protoId: string): At {
  const sid = reach(S, rootId, scorePath);
  const list = localize(S, sid).slice();
  const i = clamp(index, list.length);
  list.splice(i, 0, instantiate(S, protoId));
  set(S, sid, 'contents', list);
  return { root: rootId, path: [...scorePath, i] };
}
/** Take an object out of its score. */
export function remove(S: Store, rootId: string, path: readonly number[]): At {
  if (!path.length) throw new Said('this is the practice itself. Delete it from its … menu');
  const sid = reach(S, rootId, path.slice(0, -1));
  const list = localize(S, sid).slice();
  list.splice(path[path.length - 1] ?? 0, 1);
  set(S, sid, 'contents', list);
  return { root: rootId, path: null };
}
/** A copy of an object, placed just after it. */
export function duplicateAt(S: Store, rootId: string, path: readonly number[]): At {
  if (!path.length) throw new Bug('the whole score cannot be duplicated into itself');
  const parent = path.slice(0, -1);
  const i = path[path.length - 1] ?? 0;
  const pid = reach(S, rootId, parent);
  const list = localize(S, pid).slice();
  const src = list[i];
  if (!src) throw new Bug('no object at that path');
  list.splice(i + 1, 0, duplicate(S, src));
  set(S, pid, 'contents', list);
  return { root: rootId, path: [...parent, i + 1] };
}
/** A breath object's pattern, resolved through its prototypes; null when it is no breathing. */
export const breathOf = (S: Store, id: string): ReturnType<typeof patternOf> =>
  patternOf({
    inhale: resolve(S, id, 'inhale'),
    holdIn: resolve(S, id, 'holdIn'),
    exhale: resolve(S, id, 'exhale'),
    holdOut: resolve(S, id, 'holdOut'),
  });

/** A heart object's settings, resolved through its prototypes; null when it is no heartbeat. */
export function heartOf(S: Store, id: string): Heart | null {
  // the one rule: a rate of 0 is no heartbeat
  const rate = resolve(S, id, 'rate') ?? 0;
  if (rate <= 0) return null;
  return { rate, variability: resolve(S, id, 'variability') ?? 0, coherence: resolve(S, id, 'coherence') ?? 0 };
}

// ---------- names: unique among a kind's catalog objects ----------
const norm = (name: string): string => name.trim().toLowerCase();
/** Whether a catalog object of this kind (built-in or yours, other than `except`) has the name. */
export function nameTaken(S: Store, kind: Kind, name: string, except?: string): boolean {
  const n = norm(name);
  for (const o of Object.values(S.builtin).concat(Object.values(S.user)))
    if (o.catalog && o.id !== except && kindOf(S, o.id) === kind && norm(resolve(S, o.id, 'name') ?? '') === n)
      return true;
  return false;
}
/** The first free name from `base`: base itself, else "base 2", "base 3", ... */
export function freeName(S: Store, kind: Kind, base: string, except?: string): string {
  const b = base.trim().replace(/ \d+$/, '') || 'Untitled';
  if (!nameTaken(S, kind, base, except) && base.trim()) return base.trim();
  for (let i = 2; ; i++) if (!nameTaken(S, kind, `${b} ${i}`, except)) return `${b} ${i}`;
}
/** Why a catalog object of this kind cannot have this name; null when it can. */
export function nameError(S: Store, kind: Kind, name: string, except?: string): string | null {
  if (!name.trim()) return 'It needs a name.';
  if (nameTaken(S, kind, name, except)) return `${name.trim()} is taken. Try ${freeName(S, kind, name, except)}.`;
  return null;
}

/**
 * Save under a name: the object becomes yours, a named catalog prototype. The whole score (a
 * draft) becomes it itself; something inside a score is saved as a new one, and its place gets an
 * instance of it.
 */
export function saveAt(S: Store, rootId: string, path: readonly number[], name: string): At {
  const target = reach(S, rootId, path);
  const kind = kindOf(S, target);
  if (!kind) throw new Bug('nothing to save');
  const err = nameError(S, kind, name);
  if (err) throw new Bug(err);
  if (!path.length) {
    const o = writable(S, target);
    o.own.name = name.trim();
    o.catalog = true;
    delete o.draft;
    return { root: target, path: [] };
  }
  const id = obj(S, target).catalog ? duplicate(S, target) : target;
  writable(S, id).own.name = name.trim();
  writable(S, id).catalog = true;
  const fresh = instantiate(S, id);
  const parent = path.slice(0, -1);
  const pid = reach(S, rootId, parent);
  const list = localize(S, pid).slice();
  list[path[path.length - 1] ?? 0] = fresh;
  set(S, pid, 'contents', list);
  return { root: rootId, path: path.slice() };
}
/** Duplicate one of yours: a new one of yours, with the first free name. */
export function duplicateYours(S: Store, id: string): string {
  const kind = kindOf(S, id);
  if (!kind || !S.user[id]?.catalog) throw new Bug('only your own can be duplicated this way');
  const nid = duplicate(S, id);
  const o = writable(S, nid);
  o.own.name = freeName(S, kind, resolve(S, id, 'name') ?? '');
  o.catalog = true;
  return nid;
}
const startsWith = (a: readonly number[], prefix: readonly number[]): boolean =>
  a.length >= prefix.length && prefix.every((v, i) => a[i] === v);
/** Move an object (by path) into a score (by path) at an index; it keeps its identity. Returns its new path. */
export function move(S: Store, rootId: string, from: readonly number[], toScore: readonly number[], index: number): At {
  const fromParent = from.slice(0, -1);
  const fi = from[from.length - 1] ?? 0;
  // moving into itself or its own descendants is meaningless
  if (startsWith(toScore, from)) throw new Said('A part cannot go inside itself.');
  const id = reach(S, rootId, from);
  const sid = reach(S, rootId, fromParent);
  const list = localize(S, sid).slice();
  list.splice(fi, 1);
  set(S, sid, 'contents', list);
  // indices after the removal point shift when the destination shares the parent
  const dest = toScore.slice();
  const d = dest[fromParent.length];
  if (dest.length > fromParent.length && startsWith(dest, fromParent) && d !== undefined && d > fi)
    dest[fromParent.length] = d - 1;
  const sameParent = dest.length === fromParent.length && startsWith(dest, fromParent);
  const idx = sameParent && index > fi ? index - 1 : index;
  const did = reach(S, rootId, dest);
  const dl = localize(S, did).slice();
  dl.splice(clamp(idx, dl.length), 0, id);
  set(S, did, 'contents', dl);
  return { root: rootId, path: dest.concat([clamp(idx, dl.length - 1)]) };
}
/** A new object with the same proto and a copy of own; owned children are duplicated too. */
export function duplicate(S: Store, id: string): string {
  const o = obj(S, id);
  const nid = instantiate(S, o.proto);
  const own = structuredClone(o.own);
  if (own.contents) own.contents = own.contents.map((c) => duplicate(S, c));
  obj(S, nid).own = own;
  return nid;
}
/** A cycle is a loop through proto and contents edges; edits that make one are refused. */
export function hasCycle(S: Store, rootId: string): boolean {
  const state = new Map<string, 1 | 2>();
  const visit = (id: string): boolean => {
    const st = state.get(id);
    if (st === 1) return true;
    const o = get(S, id);
    if (st === 2 || !o) return false;
    state.set(id, 1);
    if (o.proto && visit(o.proto)) return true;
    for (const c of o.own.contents ?? []) if (visit(c)) return true;
    state.set(id, 2);
    return false;
  };
  return visit(rootId);
}
/** Retire a kept prototype: each derivative is rebased onto its proto with its values merged in. */
export function removeFromCatalog(S: Store, id: string): void {
  const o = writable(S, id);
  for (const d of Object.values(S.user)) {
    if (d.proto !== id) continue;
    const own: Own = { ...structuredClone(o.own), ...d.own };
    // each derivative gets children of its own: nothing in a working tree is shared
    if (!d.own.contents && o.own.contents) own.contents = o.own.contents.map((c) => duplicate(S, c));
    delete own.name;
    if (d.own.name) own.name = d.own.name;
    else if (o.own.name && d.catalog) own.name = o.own.name;
    d.own = own;
    d.proto = o.proto;
  }
  delete S.user[id];
}
/** Garbage: user objects not reachable from any root given (catalog objects are roots). */
export function collect(S: Store, roots: readonly string[]): void {
  const keep = new Set<string>();
  const mark = (id: string | null): void => {
    const o = id == null ? undefined : S.user[id];
    if (!o || keep.has(o.id)) return;
    keep.add(o.id);
    mark(o.proto);
    for (const c of o.own.contents ?? []) mark(c);
  };
  for (const r of roots) mark(r);
  // yours are roots, and so are drafts with changes (an unchanged draft is nothing to keep)
  for (const o of Object.values(S.user)) if (o.catalog || (o.draft && Object.keys(o.own).length)) mark(o.id);
  for (const id of Object.keys(S.user)) if (!keep.has(id)) delete S.user[id];
}
