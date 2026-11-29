// The studio's objects, where they are kept, and undo. Every change goes through mutate().
import { builtins, glyph } from '../catalog.ts';
import { toast } from '../dom.ts';
import { DEFAULT_SHAPING, type Patch, SHAPING_KEYS, type Shaping, type ShapingKey } from '../engine/index.ts';
import type { Obj, Own } from '../score/index.ts';
import * as K from '../score/index.ts';

/** The key the objects are kept under; the name stays so saved scores keep opening. */
const STORE = 'bellsynth.objects.v1';
/** v3 kept bells, moved into the catalog once. */
const OLD_LIBRARY = 'bellsynth.library.v1';

interface Saved {
  user: Record<string, Obj>;
  root: string | null;
}
/** What was kept, untouched, when it could not all be read: nothing is thrown away silently. */
function keepDamaged(raw: string): void {
  try {
    localStorage.setItem(`${STORE}.damaged`, raw);
  } catch {
    // nowhere to put it
  }
}
let damaged = false;
function readSaved(): Saved | null {
  const raw = localStorage.getItem(STORE);
  try {
    const x = JSON.parse(raw ?? 'null') as Partial<Saved> | null;
    if (!x || typeof x.user !== 'object' || x.user === null) {
      if (raw) throw new Error('not a store');
      return null;
    }
    const user: Record<string, Obj> = {};
    for (const [id, o] of Object.entries(x.user))
      if (o && typeof o === 'object' && o.id === id && typeof o.own === 'object' && o.own !== null) user[id] = o;
    return { user, root: typeof x.root === 'string' ? x.root : null };
  } catch {
    if (raw) {
      keepDamaged(raw);
      damaged = true;
    }
    return null;
  }
}
/** Drop kept objects that cannot be read (a chain that does not end, or no kind), and every list entry naming one. */
function repair(S: K.Store): boolean {
  let dropped = false;
  for (let changed = true; changed; ) {
    changed = false;
    for (const id of Object.keys(S.user)) {
      let ok: boolean;
      try {
        ok = !K.hasCycle(S, id) && K.kindOf(S, id) !== null;
      } catch {
        ok = false;
      }
      if (!ok) {
        delete S.user[id];
        changed = dropped = true;
      }
    }
    for (const o of Object.values(S.user)) {
      const list = o.own.contents;
      if (list?.some((c) => !K.get(S, c))) {
        o.own.contents = list.filter((c) => K.get(S, c));
        changed = dropped = true;
      }
    }
  }
  return dropped;
}

const saved = readSaved();
export const S = K.createStore(builtins, saved?.user ?? {});
if (repair(S)) {
  keepDamaged(localStorage.getItem(STORE) ?? '');
  damaged = true;
}
/** Whether some of what was kept could not be read (a copy is kept beside it). */
export const wasDamaged = (): boolean => damaged;

export type View = 'home' | 'editor';
export const st = {
  view: 'home' as View,
  /** the working score */
  root: (saved?.root && K.get(S, saved.root) ? saved.root : null) as string | null,
  /** a kept score opened directly, not a working copy */
  direct: false,
  /** the selected object's path from the root */
  sel: null as number[] | null,
  sheet: false,
  catalog: false,
  keeping: false,
};

let redraw: () => void = () => {};
/** The studio's render, called after every change. */
export const setRender = (f: () => void): void => {
  redraw = f;
};
export const render = (): void => redraw();

export function persist(): void {
  try {
    K.collect(S, st.root ? [st.root] : []);
    localStorage.setItem(STORE, JSON.stringify({ user: S.user, root: st.root } satisfies Saved));
  } catch {
    toast('This browser would not keep your scores.');
  }
}

let undo: string[] = [];
export const clearUndo = (): void => {
  undo = [];
};
const snap = (): string => JSON.stringify({ user: S.user, seq: S.seq, root: st.root });
function restoreSnap(j: string): void {
  const x = JSON.parse(j) as { user: Record<string, Obj>; seq: number; root: string | null };
  S.user = x.user;
  // ids are never handed out twice, even across an undo
  S.seq = Math.max(S.seq, x.seq);
  st.root = x.root;
}
/** The object at a path from the root, if there is one. */
export function validPath(path: readonly number[]): boolean {
  if (!st.root) return false;
  const id = K.at(S, st.root, path);
  return !!(id && K.get(S, id));
}
export function doUndo(): void {
  const j = undo.pop();
  if (!j) return;
  restoreSnap(j);
  persist();
  if (st.sel && !validPath(st.sel)) st.sel = null;
  render();
}
/** Why a score cannot be laid out, or null when it can. */
export function layoutError(id: string): string | null {
  try {
    K.layout(S, id, K.secondsOf(S, id));
    return null;
  } catch (err) {
    return err instanceof Error ? err.message : String(err);
  }
}
/** Snapshot, change, refuse cycles, keep, redraw; `label` offers Undo. */
export function mutate<T>(fn: () => T, label?: string): T | undefined {
  const before = snap();
  let out: T;
  try {
    out = fn();
  } catch (err) {
    restoreSnap(before);
    toast(err instanceof Error ? err.message : String(err));
    render();
    return undefined;
  }
  if (st.root && K.hasCycle(S, st.root)) {
    restoreSnap(before);
    toast('That would put a score inside itself.');
    render();
    return undefined;
  }
  const unplayable = st.root ? layoutError(st.root) : null;
  if (unplayable) {
    restoreSnap(before);
    toast(`That would make a score that cannot be laid out: ${unplayable}`);
    render();
    return undefined;
  }
  if (snap() === before) {
    // nothing changed: nothing to undo
    render();
    return out;
  }
  undo.push(before);
  if (undo.length > 80) undo.shift();
  persist();
  render();
  if (label) toast(label, { label: 'Undo', run: doUndo });
  return out;
}

/** The working root, which every editor path starts from. */
export function root(): string {
  if (!st.root) throw new Error('no score is open');
  return st.root;
}

// ---------- bells as patches ----------
/** A bell object as the instrument plays it. */
export function patchOf(id: string): Patch {
  const b = K.resolve(S, id, 'bell');
  if (!b) throw new Error(`${K.displayName(S, id)} has no bell`);
  const bell = structuredClone(b);
  bell.name = K.displayName(S, id);
  const shaping: Record<string, unknown> = {};
  for (const k of SHAPING_KEYS) shaping[k] = K.resolve(S, id, k) ?? DEFAULT_SHAPING[k];
  const m = K.resolve(S, id, 'mallet');
  return {
    bell,
    shaping: shaping as Partial<Shaping>,
    mallet: m
      ? {
          strengthDb: K.resolve(S, id, 'force') ?? 0,
          contactDurationSeconds: m.contactDurationSeconds,
          shapeExponent: m.shapeExponent,
        }
      : null,
  };
}
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
/** Write a patch back as overrides: only what differs from the object's effective value. */
export function applyPatch(id: string, p: Patch): void {
  const cur = patchOf(id);
  const unnamed = (b: Patch['bell']) => ({ ...b, name: '' });
  if (!same(unnamed(p.bell), unnamed(cur.bell)))
    K.set(S, id, 'bell', { ...structuredClone(p.bell), name: cur.bell.name });
  if (p.bell.name && p.bell.name !== cur.bell.name) K.set(S, id, 'name', p.bell.name);
  for (const k of SHAPING_KEYS) if (!same(p.shaping[k], cur.shaping[k])) copyShaping(id, k, p.shaping);
  if (p.mallet && cur.mallet) {
    if (p.mallet.strengthDb !== cur.mallet.strengthDb) K.set(S, id, 'force', p.mallet.strengthDb);
    if (
      p.mallet.contactDurationSeconds !== cur.mallet.contactDurationSeconds ||
      p.mallet.shapeExponent !== cur.mallet.shapeExponent
    )
      K.set(S, id, 'mallet', {
        contactDurationSeconds: p.mallet.contactDurationSeconds,
        shapeExponent: p.mallet.shapeExponent,
      });
  }
}
function copyShaping<Key extends ShapingKey>(id: string, k: Key, from: Partial<Shaping>): void {
  const v = from[k];
  if (v === undefined) K.restore(S, id, k);
  // Props extends Shaping, so Props[Key] is Shaping[Key]; TypeScript cannot see that through Key
  else K.set(S, id, k, v as K.Props[Key]);
}
/** A kept (catalog) bell made from a patch. */
export function bellFromPatch(p: Patch): string {
  const id = K.instantiate(S, 'bell');
  const own: Own = { bell: structuredClone(p.bell), name: p.bell.name, icon: glyph(p.bell.metadata.family ?? '') };
  for (const k of SHAPING_KEYS) {
    const v = p.shaping[k];
    if (v != null) Object.assign(own, { [k]: v });
  }
  if (p.mallet) {
    own.force = p.mallet.strengthDb;
    own.mallet = { contactDurationSeconds: p.mallet.contactDurationSeconds, shapeExponent: p.mallet.shapeExponent };
  } else own.mallet = null;
  const o = K.obj(S, id);
  o.own = own;
  o.catalog = true;
  return id;
}
/** The instrument's kept bells are the catalog's kept bells: one table. */
export const library = {
  list: (): Patch[] =>
    Object.values(S.user)
      .filter((o) => o.catalog && K.kindOf(S, o.id) === 'bell')
      .map((o) => {
        const p = patchOf(o.id);
        p.bell.id = o.id;
        return p;
      }),
  keep: (p: Patch): boolean => {
    mutate(() => {
      const id = bellFromPatch(p);
      if (S.user[p.bell.id]?.catalog) K.removeFromCatalog(S, p.bell.id);
      return id;
    });
    return true;
  },
  remove: (p: Patch): void => {
    if (S.user[p.bell.id]) mutate(() => K.removeFromCatalog(S, p.bell.id));
  },
};

// v3 kept bells move into the catalog once
if (!saved) {
  try {
    const old = JSON.parse(localStorage.getItem(OLD_LIBRARY) ?? '[]') as Patch[];
    for (const p of old) bellFromPatch(p);
    if (old.length) persist();
  } catch {
    // nothing to move
  }
}

/** Open a score in the editor: a working copy, or (direct) a kept score itself. */
export function openEditor(rootId: string, direct = false): void {
  st.root = rootId;
  st.direct = direct;
  st.sel = null;
  st.sheet = false;
  st.catalog = false;
  st.view = 'editor';
  clearUndo();
  persist();
  render();
  document.getElementById('canvas')?.scrollTo(0, 0);
}
