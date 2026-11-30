// The studio's objects: where they are kept, the working score, and undo. Every change goes
// through mutate(). Saved objects are read through the property table and migrated once.
import type { BellCatalog, CatalogEntry } from '../bells/index.ts';
import { builtins } from '../catalog.ts';
import { reason, sentence, toast } from '../dom.ts';
import type { Patch } from '../engine/index.ts';
import type { Obj, Own, PropKey } from '../score/index.ts';
import * as K from '../score/index.ts';
import { render, ui } from './ui.ts';

/** The key the objects are kept under; the name stays so saved scores keep opening. */
/** Version 2 is kept under its own key, so an older build never misreads it (version 1 is left as it was). */
const STORE = 'bellsynth.objects.v2';
const STORE_V1 = 'bellsynth.objects.v1';
/** The saved format's version. A blob without one is version 1. */
const VERSION = 4;
/** v3 kept bells, moved into the catalog once. */
const OLD_LIBRARY = 'bellsynth.library.v1';
/** How many steps Undo goes back: whole-store snapshots, so memory bounds it. */
const UNDO_DEPTH = 80;

interface Saved {
  version: number;
  user: Record<string, Obj>;
  root: string | null;
}

// ---------- reading what was kept ----------
let damaged = false;
/** What was kept, untouched, when it could not all be read: nothing is thrown away silently. */
function keepDamaged(raw: string | null): void {
  damaged = true;
  try {
    if (raw) localStorage.setItem(`${STORE}.damaged`, raw);
  } catch {
    // nowhere to put it
  }
}
/** Built-ins that were taken out, and the one each gave its place to. */
const RETIRED: Readonly<Record<string, string>> = {
  'image:meadow': 'image:hills',
  'image:horizons': 'image:mountains',
};
function readSaved(): Saved | null {
  const raw = localStorage.getItem(STORE) ?? localStorage.getItem(STORE_V1);
  if (!raw) return null;
  try {
    const x = JSON.parse(raw) as unknown;
    if (!K.isObj(x) || !K.isObj(x['user'])) throw new Error('not a store');
    const version = typeof x['version'] === 'number' ? x['version'] : 1;
    if (version > VERSION) {
      // kept by a newer Bell & Silence: leave it alone rather than misread it
      keepDamaged(raw);
      toast('Your scores were kept by a newer version of Bell & Silence; this one cannot read them.');
      return null;
    }
    const user: Record<string, Obj> = {};
    // what was based on, or listed, a built-in that is gone now names the one that took its place
    const now = (id: string): string => RETIRED[id] ?? id;
    for (const [id, o] of Object.entries(x['user'])) {
      if (!K.isObj(o) || o['id'] !== id || !K.isObj(o['own'])) continue;
      const own = version < 2 ? K.migrateOwn(o['own']) : o['own'];
      const kept = o as unknown as Obj;
      const list = (own as Own).contents;
      user[id] = {
        ...kept,
        proto: kept.proto === null ? null : now(kept.proto),
        own: (list ? { ...own, contents: list.map(now) } : own) as Own,
      };
    }
    return { version, user, root: typeof x['root'] === 'string' ? x['root'] : null };
  } catch {
    keepDamaged(raw);
    return null;
  }
}
/**
 * Drop what cannot be read: objects whose chain does not end or that have no kind, values a kind
 * cannot have, and list entries naming objects that are gone.
 */
function repair(S: K.Store): boolean {
  let dropped = false;
  for (let changed = true; changed; ) {
    changed = false;
    for (const id of Object.keys(S.user)) {
      let kind: K.Kind | null = null;
      try {
        kind = K.hasCycle(S, id) ? null : K.kindOf(S, id);
      } catch {
        kind = null;
      }
      const o = S.user[id];
      if (!kind || !o) {
        delete S.user[id];
        changed = dropped = true;
        continue;
      }
      for (const key of Object.keys(o.own) as PropKey[]) {
        if (K.propError(kind, key, o.own[key]) === null) continue;
        delete o.own[key];
        changed = dropped = true;
      }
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
if ((saved?.version ?? VERSION) < 3) K.untimeMedia(S);
if (repair(S)) keepDamaged(localStorage.getItem(STORE));
/** Whether some of what was kept could not be read (a copy is kept beside it). */
export const wasDamaged = (): boolean => damaged;

// ---------- the working score ----------
export const doc = {
  /** the score being edited: one of yours, or a draft of a built-in */
  root: (saved?.root && K.get(S, saved.root) ? saved.root : null) as string | null,
};
/**
 * Version 3 to 4: the open score was a working copy of something. A copy of one of yours becomes
 * that one, its changes folded in (yours now change in place); a copy of a built-in becomes its
 * draft. Names that two of yours share get a number, so every name is one thing.
 */
function toDrafts(): void {
  const r = doc.root ? S.user[doc.root] : undefined;
  if (r && !r.catalog) {
    const base = r.proto ? S.user[r.proto] : undefined;
    if (base?.catalog) {
      const { name: _name, ...changes } = r.own;
      base.own = { ...base.own, ...changes };
      delete S.user[r.id];
      doc.root = base.id;
    } else r.draft = true;
  }
  for (const o of Object.values(S.user)) {
    const kind = o.catalog ? K.kindOf(S, o.id) : null;
    const name = kind ? K.resolve(S, o.id, 'name') : undefined;
    if (kind && name && K.nameTaken(S, kind, name, o.id)) o.own.name = K.freeName(S, kind, name, o.id);
  }
}
if (saved && saved.version < 4) toDrafts();
/** The draft of a built-in, if there is one. */
export const draftOf = (base: string): string | null =>
  Object.values(S.user).find((o) => o.draft && o.proto === base)?.id ?? null;
export const isDraft = (id: string): boolean => !!S.user[id]?.draft;
/** What a draft is a draft of; for one of yours, itself. */
export const baseOf = (id: string): string => (S.user[id]?.draft ? (S.user[id]?.proto ?? id) : id);
/** The working root, which every editor path starts from. */
export function root(): string {
  if (!doc.root) throw new Error('no score is open');
  return doc.root;
}
/** A score's allotment in seconds when it is played as the whole. */
export const lengthOf = (id: string): number => K.exactOf(S, id) ?? 0;
/** The sentence for a score that does not fit its length. */
export const needsText = (required: number): string => `needs at least ${K.fmtLen(Math.ceil(required))}`;

export function persist(): void {
  try {
    K.collect(S, doc.root ? [doc.root] : []);
    localStorage.setItem(STORE, JSON.stringify({ version: VERSION, user: S.user, root: doc.root } satisfies Saved));
  } catch {
    toast('Could not keep your scores in this browser.');
  }
}

// ---------- undo ----------
let undo: string[] = [];
export const clearUndo = (): void => {
  undo = [];
};
const snap = (): string => JSON.stringify({ user: S.user, seq: S.seq, root: doc.root });
function restoreSnap(j: string): void {
  const x = JSON.parse(j) as { user: Record<string, Obj>; seq: number; root: string | null };
  S.user = x.user;
  // ids are never handed out twice, even across an undo
  S.seq = Math.max(S.seq, x.seq);
  doc.root = x.root;
}
/** The object at a path from the root, if there is one. */
export function validPath(path: readonly number[]): boolean {
  if (!doc.root) return false;
  const id = K.at(S, doc.root, path);
  return !!(id && K.get(S, id));
}
export function doUndo(): void {
  const j = undo.pop();
  if (!j) return;
  restoreSnap(j);
  persist();
  if (ui.sel && !validPath(ui.sel)) ui.sel = null;
  render();
}
/** Why a score cannot be laid out, or null when it can. */
export function layoutError(id: string): string | null {
  try {
    K.layout(S, id, lengthOf(id));
    return null;
  } catch (err) {
    return err instanceof Error ? err.message : String(err);
  }
}
/** Try an edit, let `draw` show the result, then put everything back: the drop preview. False when refused. */
export function preview(fn: () => K.At, draw: (at: K.At) => void): boolean {
  const before = snap();
  try {
    const at = fn();
    doc.root = at.root;
    if (doc.root && K.hasCycle(S, doc.root)) return false;
    draw(at);
    return true;
  } catch {
    return false;
  } finally {
    restoreSnap(before);
  }
}
/** Snapshot, change, refuse cycles and unplayable scores, keep, redraw; `label` offers Undo. */
export function mutate<T>(fn: () => T, label?: string): T | undefined {
  const before = snap();
  const refuse = (msg: string): undefined => {
    restoreSnap(before);
    toast(msg);
    render();
    return undefined;
  };
  let out: T;
  try {
    out = fn();
  } catch (err) {
    return refuse(sentence(reason(err)));
  }
  if (doc.root && K.hasCycle(S, doc.root)) return refuse('That would put a score inside itself.');
  const unplayable = doc.root && K.kindOf(S, doc.root) === 'score' ? layoutError(doc.root) : null;
  if (unplayable) return refuse(`That would make a score that cannot be laid out: ${reason(unplayable)}.`);
  if (snap() === before) {
    // nothing changed: nothing to undo
    render();
    return out;
  }
  undo.push(before);
  if (undo.length > UNDO_DEPTH) undo.shift();
  persist();
  render();
  if (label) toast(label, { label: 'Undo', run: doUndo });
  return out;
}

// ---------- the bells' view of the catalog ----------
/** A new bell prototype from a patch (Keep in the Workshop). */
function keepBell(p: Patch, name: string): string {
  const named = K.nameError(S, 'bell', name);
  if (named) throw new Error(named);
  const own = K.ownOfPatch(p, name.trim());
  const err = K.ownError('bell', own);
  if (err) throw new Error(`${name} cannot be kept: ${err}`);
  const id = K.instantiate(S, 'bell');
  const o = K.obj(S, id);
  o.own = own;
  o.catalog = true;
  return id;
}
/** The instrument's bells are the catalog's bells: one table, one id. */
export const bellCatalog: BellCatalog = {
  list: (): CatalogEntry[] =>
    Object.values(S.builtin)
      .concat(Object.values(S.user))
      .filter((o) => o.catalog && K.kindOf(S, o.id) === 'bell')
      .map((o) => ({ id: o.id, patch: K.patchOf(S, o.id), base: K.basePatchOf(S, o.id), kept: !!S.user[o.id] })),
  keep: (p, name) => mutate(() => keepBell(p, name), `Saved ${name.trim()}.`) ?? null,
  freeName: (name) => K.freeName(S, 'bell', name),
  remove: (id) => {
    if (S.user[id]) mutate(() => K.removeFromCatalog(S, id), `Deleted ${K.displayName(S, id)}.`);
  },
};

// v3 kept bells move into the catalog once
if (!saved) {
  try {
    const old = JSON.parse(localStorage.getItem(OLD_LIBRARY) ?? '[]') as Patch[];
    for (const p of old) {
      try {
        keepBell(p, K.freeName(S, 'bell', p.bell.name));
      } catch {
        // one unreadable bell does not stop the rest
      }
    }
    if (old.length) persist();
  } catch {
    // nothing to move
  }
}
