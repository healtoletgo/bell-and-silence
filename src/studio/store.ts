// The studio's objects: where they are kept, the working score, and undo. Every change goes
// through mutate(). Saved objects are read through the property table and migrated once.
import { builtins } from '../catalog.ts';
import { fail, reason, sentence, toast } from '../dom.ts';
import type { Patch } from '../engine/index.ts';
import { ICONS } from '../icons.ts';
import type { Obj, Own, PropKey } from '../score/index.ts';
import * as K from '../score/index.ts';
import { render, ui } from './ui.ts';

/**
 * The key the objects are kept under; what an older build kept under the app's old name, bellsynth, is moved here before the first paint (head.html). Version 2 on
 * is kept under its own key, so an older build never misreads it (version 1 is left as it was).
 */
const STORE = 'bellsilence.objects.v2';
const STORE_V1 = 'bellsilence.objects.v1';
/** The saved format's version. A blob without one is version 1. */
const VERSION = 6;
/** v3 kept bells, moved into the catalog once. */
const OLD_LIBRARY = 'bellsilence.library.v1';
/** How many steps Undo goes back: whole-store snapshots, so memory bounds it. */
const UNDO_DEPTH = 80;

interface Saved {
  version: number;
  user: Record<string, Obj>;
  root: string | null;
}

// ---------- reading what was kept ----------
/** What went wrong reading what was kept, said once the page is up; null when nothing did. */
let damage: string | null = null;
/** What was kept, untouched, when it could not all be read: nothing is thrown away silently. */
function keepDamaged(raw: string | null, what: string): void {
  try {
    if (raw) localStorage.setItem(`${STORE}.damaged`, raw);
    damage = `${what} A copy of everything was kept in this browser.`;
  } catch (err) {
    damage = `${what} No copy could be kept: ${reason(err)}.`;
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
      keepDamaged(raw, 'Your scores were kept by a newer version of Bell & Silence; this one cannot read them.');
      return null;
    }
    const user: Record<string, Obj> = {};
    // what was based on, or listed, a built-in that is gone now names the one that took its place
    const now = (id: string): string => RETIRED[id] ?? id;
    for (const [id, o] of Object.entries(x['user'])) {
      if (!K.isObj(o) || o['id'] !== id || !K.isObj(o['own'])) continue;
      const v1 = version < 2 ? K.migrateOwn(o['own']) : o['own'];
      const v5 = version < 5 ? K.renameDuration(v1) : v1;
      const own = version < 6 ? K.fillRepeat(v5) : v5;
      const kept = o as unknown as Obj;
      const list = (own as Own).contents;
      user[id] = {
        ...kept,
        proto: kept.proto === null ? null : now(kept.proto),
        own: (list ? { ...own, contents: list.map(now) } : own) as Own,
      };
    }
    return { version, user, root: typeof x['root'] === 'string' ? x['root'] : null };
  } catch (err) {
    keepDamaged(raw, `Your kept scores could not be read: ${reason(err)}.`);
    return null;
  }
}
/**
 * Drop what cannot be read: objects whose chain does not end or that have no kind, values a kind
 * cannot have, and list entries naming objects that are gone.
 */
function repair(store: K.Store): boolean {
  let dropped = false;
  for (let changed = true; changed; ) {
    changed = false;
    for (const id of Object.keys(store.user)) {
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

const saved = readSaved();
export const S = K.createStore(builtins, saved?.user ?? {});
if ((saved?.version ?? VERSION) < 3) K.untimeMedia(S);
if (repair(S)) keepDamaged(localStorage.getItem(STORE), 'Some kept scores could not be read.');
/** What could not be read of what was kept, as sentences to show; null when all of it was read. */
export const damageNote = (): string | null => damage;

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
/** The duration a score is given when it is played as the whole: its own (exact or a range); 0 for a piece. */
/** The duration it is played for, as the whole: fill alone has no end (forever: it plays until it is stopped). */
export const durationOf = (id: string): K.Range => {
  const v = K.resolve(S, id, 'duration');
  if (v === 'fill') return { min: Number.POSITIVE_INFINITY, max: Number.POSITIVE_INFINITY };
  return v ?? { min: 0, max: 0 };
};
/** The sentence for a score that does not fit its duration. */
export const needsText = (required: number): string => `needs at least ${K.fmtSeconds(Math.ceil(required))}`;

/** Objects kept while this page is open though nothing names them (a practice set for one run, while it may play or be resumed); not after. */
export const held = new Set<string>();
export function persist(): void {
  try {
    K.collect(S, [...(doc.root ? [doc.root] : []), ...held]);
    localStorage.setItem(STORE, JSON.stringify({ version: VERSION, user: S.user, root: doc.root } satisfies Saved));
  } catch (err) {
    fail('keep your scores in this browser', err);
  }
}

// ---------- undo ----------
/**
 * Each change undoable, wherever it was made: what it was ("Deleted Evening sit."), when it was said,
 * and how to undo it. An edit's puts the store back as it was; a session's Delete keeps it again.
 */
const undo: { label: string | null; undo: () => void }[] = [];
/** A change made outside the store (a session deleted) joins the one stack, and is offered at once. */
function push(label: string | null, undoIt: () => void): void {
  undo.push({ label, undo: undoIt });
  if (undo.length > UNDO_DEPTH) undo.shift();
}
export function pushUndo(label: string, undoIt: () => void): void {
  push(label, undoIt);
  render();
  toast(label, { label: 'Undo', run: doUndo });
}
/** What Undo would undo now: null when there is nothing, '' when the change had no words. */
export const undoLabel = (): string | null => (undo.length ? (undo.at(-1)?.label ?? '') : null);
const snap = (): string => JSON.stringify({ user: S.user, seq: S.seq, root: doc.root });
function restoreSnap(j: string): void {
  const x = JSON.parse(j) as { user: Record<string, Obj>; seq: number; root: string | null };
  S.user = x.user;
  // ids are never handed out twice, even across an undo
  S.seq = Math.max(S.seq, x.seq);
  doc.root = x.root;
}
/** The object at a path from the root, if there is one. */
function validPath(path: readonly number[]): boolean {
  if (!doc.root) return false;
  const id = K.at(S, doc.root, path);
  return !!(id && K.get(S, id));
}
/** An Undo button: what it would undo in its title, greyed when there is nothing to undo. */
export function paintUndo(b: HTMLButtonElement): void {
  const what = undoLabel();
  b.innerHTML = ICONS.undo;
  b.disabled = what === null;
  b.classList.toggle('vacant', what === null);
  const said = what === null ? 'Nothing to undo' : what ? `Undo: ${what.replace(/\.$/, '')}` : 'Undo the last change';
  b.title = `${said} (⌘Z)`;
  b.setAttribute('aria-label', said);
}

/** Undo the last change, wherever it was made, and say what was undone. */
export function doUndo(): void {
  const last = undo.pop();
  if (!last) return;
  last.undo();
  if (ui.sel && !validPath(ui.sel)) ui.sel = null;
  render();
  toast(last.label ? `Undone: ${last.label.replace(/\.$/, '')}.` : 'Undone.');
}
/** A score laid out at its own duration, as it is drawn and played; or why it cannot be. */
export function tryLayout(id: string): { L: K.Layout; error: null } | { L: null; error: string } {
  try {
    return { L: K.layout(S, id, durationOf(id)), error: null };
  } catch (err) {
    return { L: null, error: reason(err) };
  }
}
/** Why a score cannot be laid out, or null when it can. */
export const layoutError = (id: string): string | null => tryLayout(id).error;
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
    // quiet: a probe of whether a drop would be taken; one refused shows nothing and does nothing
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
  push(label ?? null, () => {
    restoreSnap(before);
    persist();
  });
  persist();
  render();
  if (label) toast(label, { label: 'Undo', run: doUndo });
  return out;
}

// ---------- bells from files ----------
/** A new bell of yours from a patch (a bell file, imported). */
export function keepBell(p: Patch, name: string): string {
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
// v3 kept bells move into the catalog once
if (!saved) {
  try {
    const old = JSON.parse(localStorage.getItem(OLD_LIBRARY) ?? '[]') as Patch[];
    const lost: string[] = [];
    for (const p of old) {
      // one unreadable bell does not stop the rest; it is named below
      try {
        keepBell(p, K.freeName(S, 'bell', p.bell.name));
      } catch (err) {
        // what was kept may not be a whole bell
        lost.push(`${(p as Partial<Patch>).bell?.name ?? 'a bell'} (${reason(err)})`);
      }
    }
    if (old.length) persist();
    if (lost.length) damage = `Some of your kept bells could not be moved: ${lost.join(', ')}.`;
  } catch (err) {
    damage = `Your kept bells could not be read: ${reason(err)}.`;
  }
}
