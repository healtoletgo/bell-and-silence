// Prototype objects and composition. The kernel is resolve, set, restore, rebase and instantiate;
// a score's list is localized (copied, children and all) on its first edit. DESIGN.md, v4.
import { KINDS, type Kind, type Obj, type Own, type PropKey, type Props, type Store } from './types.ts';

const has = (o: Own, key: PropKey): boolean => Object.hasOwn(o, key);
const MAX_CHAIN = 1000;

export function createStore(builtins: readonly Obj[], user: Record<string, Obj> = {}): Store {
  const S: Store = { builtin: {}, user, seq: 0 };
  for (const o of builtins) S.builtin[o.id] = o;
  for (const id of Object.keys(user)) {
    const n = Number.parseInt(id.split(':').pop() ?? '', 36);
    if (n >= S.seq) S.seq = n + 1;
  }
  return S;
}

export const get = (S: Store, id: string | null | undefined): Obj | null =>
  id == null ? null : (S.user[id] ?? S.builtin[id] ?? null);
export const isBuiltin = (S: Store, id: string): boolean => !S.user[id] && !!S.builtin[id];

/** The object, which must exist. */
export function obj(S: Store, id: string): Obj {
  const o = get(S, id);
  if (!o) throw new Error(`no object ${id}`);
  return o;
}
function writable(S: Store, id: string): Obj {
  const o = S.user[id];
  if (!o) throw new Error(`cannot change a built-in object: ${id}`);
  return o;
}

// ---------- the kernel ----------
function* walk(S: Store, id: string): Generator<Obj> {
  let o = get(S, id);
  for (let n = 0; o; n++) {
    if (n === MAX_CHAIN) throw new Error(`the prototype chain of ${id} does not end`);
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
export function set<K extends PropKey>(S: Store, id: string, key: K, v: Props[K]): void {
  writable(S, id).own[key] = v;
}
export function restore(S: Store, id: string, key: PropKey): void {
  delete writable(S, id).own[key];
}
/** Start an object afresh on another prototype of its own kind; nothing else decides a kind. */
export function rebase(S: Store, id: string, protoId: string): void {
  const o = writable(S, id);
  const from = kindOf(S, id);
  const to = kindOf(S, protoId);
  if (from !== to) throw new Error(`a ${from ?? 'nothing'} cannot be based on a ${to ?? 'nothing'}`);
  o.proto = protoId;
  o.own = {};
}
export function instantiate(S: Store, protoId: string | null): string {
  const id = `o:${(S.seq++).toString(36)}`;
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

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
// a contents list that is only a copy of the inherited one is unmodified
function sameTree(S: Store, a: string, b: string): boolean {
  if (a === b) return true;
  const x = get(S, a);
  const y = get(S, b);
  if (!x || !y || x.proto !== y.proto) return false;
  const kx = ownKeys(x.own).filter((k) => k !== 'contents');
  const ky = ownKeys(y.own).filter((k) => k !== 'contents');
  if (kx.length !== ky.length || kx.some((k) => !same(x.own[k], y.own[k]))) return false;
  if (!x.own.contents && !y.own.contents) return true;
  const lx = contents(S, a);
  const ly = contents(S, b);
  return lx.length === ly.length && lx.every((c, i) => sameTree(S, c, ly[i] ?? ''));
}
export const ownKeys = (o: Own): PropKey[] => Object.keys(o) as PropKey[];

export function isModified(S: Store, id: string): boolean {
  const o = obj(S, id);
  for (const k of ownKeys(o.own)) {
    if (k !== 'contents') return true;
    const inherited = o.proto ? contents(S, o.proto) : [];
    const mine = o.own.contents ?? [];
    if (mine.length !== inherited.length || mine.some((c, i) => !sameTree(S, c, inherited[i] ?? ''))) return true;
  }
  return false;
}
export function changedKeys(S: Store, id: string): PropKey[] {
  return ownKeys(obj(S, id).own).filter((k) => k !== 'name' && (k !== 'contents' || isModified(S, id)));
}

// ---------- composition ----------
/** A score's first edit gives it its own copy of the inherited list, children and all. */
export function localize(S: Store, id: string): string[] {
  const o = writable(S, id);
  if (!o.own.contents) o.own.contents = contents(S, id).map((c) => duplicate(S, c));
  return o.own.contents;
}
/** The object at a path of list indices from a working root, localizing every score on the way. */
export function reach(S: Store, rootId: string, path: readonly number[]): string {
  let id = rootId;
  for (const i of path) {
    const next = localize(S, id)[i];
    if (!next) throw new Error('no object at that path');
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
export function insert(S: Store, rootId: string, scorePath: readonly number[], index: number, protoId: string): string {
  const sid = reach(S, rootId, scorePath);
  const list = localize(S, sid).slice();
  const id = instantiate(S, protoId);
  list.splice(clamp(index, list.length), 0, id);
  set(S, sid, 'contents', list);
  return id;
}
export function remove(S: Store, rootId: string, path: readonly number[]): string | undefined {
  const sid = reach(S, rootId, path.slice(0, -1));
  const list = localize(S, sid).slice();
  const [id] = list.splice(path[path.length - 1] ?? 0, 1);
  set(S, sid, 'contents', list);
  return id;
}
const startsWith = (a: readonly number[], prefix: readonly number[]): boolean =>
  a.length >= prefix.length && prefix.every((v, i) => a[i] === v);
/** Move an object (by path) into a score (by path) at an index; it keeps its identity. Returns its new path. */
export function move(
  S: Store,
  rootId: string,
  from: readonly number[],
  toScore: readonly number[],
  index: number,
): number[] | null {
  const fromParent = from.slice(0, -1);
  const fi = from[from.length - 1] ?? 0;
  // moving into itself or its own descendants is meaningless
  if (startsWith(toScore, from)) return null;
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
  return dest.concat([clamp(idx, dl.length - 1)]);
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
  for (const o of Object.values(S.user)) if (o.catalog) mark(o.id);
  for (const id of Object.keys(S.user)) if (!keep.has(id)) delete S.user[id];
}
