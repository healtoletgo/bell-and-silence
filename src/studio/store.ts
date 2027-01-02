// The studio's objects: where they are kept, the working score, and undo. Every change goes
// through mutate(). Saved objects are read through the property table and migrated once.

import { builtins } from '../catalog.ts';
import { fail, noteError, reason, saveFile, sentence, spoken, toast } from '../dom.ts';
import type { Patch } from '../engine/index.ts';
import { Bug, isInside, Said } from '../errors.ts';
import { ICONS } from '../icons.ts';
import {
  admit,
  type Change,
  canonical,
  changes,
  isGone,
  type Kept,
  mergeKept,
  putBack,
  type Rename,
  written,
} from '../merge.ts';
import type { Obj, Own } from '../score/index.ts';
import * as K from '../score/index.ts';
import { amend, sessions } from '../time/db.ts';
import type { Tombstone } from '../time/session.ts';
import { durationIn } from '../watch-catalog.ts';
import { render, ui } from './ui.ts';

/**
 * The key the objects are kept under; what an older build kept under the app's old name, bellsynth, is moved here before the first paint (head.html). Version 2 on
 * is kept under its own key, so an older build never misreads it (version 1 is left as it was).
 */
const STORE = 'bellsilence.objects.v2';
const STORE_V1 = 'bellsilence.objects.v1';
/** The saved format's version. A blob without one is version 1. */
export const VERSION = 7;
/** v3 kept bells, moved into the catalog once. */
const OLD_LIBRARY = 'bellsilence.library.v1';
/** How many steps Undo goes back: each keeps the objects its edit changed, so memory bounds it. */
const UNDO_DEPTH = 80;

interface Saved {
  version: number;
  user: Record<string, Obj>;
  root: string | null;
  /** what was deleted, and when (version 7 on): so a merge can tell deleted from never had */
  gone?: Tombstone[];
}

// ---------- reading what was kept ----------
/** What went wrong reading what was kept, as sentences; null when nothing did. */
let damage: string | null = null;
/** The text the card offers as a file: what could not be read, as it was. */
let unsaved: string | null = null;
/** Why nothing may be written over what is stored; null when it may be. */
let locked: string | null = null;
/** Whether the page is up: from then on, what cannot be read is said as it is found. */
let up = false;
/** Keep a copy under a name of its own (the same text is kept once); it throws when there is no room. */
function keepCopy(text: string): void {
  for (let i = 1; ; i++) {
    const key = i === 1 ? `${STORE}.damaged` : `${STORE}.damaged.${i}`;
    const was = localStorage.getItem(key);
    if (was === text) return;
    if (was === null) {
      localStorage.setItem(key, text);
      return;
    }
  }
}
function say(text: string, what: string): void {
  unsaved = text;
  damage = damage && damage !== what ? `${damage} ${what}` : what;
  if (up) sayDamage();
}
/** What cannot be read: copied, or, where no copy can be kept, never written over. */
function unread(text: string, what: string): void {
  try {
    keepCopy(text);
    say(text, `${what} A copy was kept in this browser.`);
  } catch (err) {
    locked = `${what} No copy could be kept (${reason(err)}), so nothing will be written over it and changes made now are not kept. Save the copy as a file, free some room in this browser, then reload.`;
    say(text, locked);
  }
}
/** The card for what could not be read, once the page is up. */
export function sayDamage(): void {
  up = true;
  const text = unsaved;
  if (damage === null || text === null) {
    if (damage !== null) fail('read everything kept here', damage);
    return;
  }
  fail('read everything kept here', damage, {
    label: 'Save the copy as a file',
    run: () => {
      const day = new Date().toISOString().slice(0, 10);
      saveFile(`Bell & Silence unread ${day}.json`, new Blob([text], { type: 'application/json' })).catch(
        (err: unknown) => fail('save the copy', err),
      );
    },
  });
}
/** Built-ins that were taken out, and the one each gave its place to. */
const RETIRED: Readonly<Record<string, string>> = {
  'image:meadow': 'image:hills',
  'image:horizons': 'image:mountains',
};
/** The id a thing goes by now: a retired built-in's is the one that took its place. */
export const currentId = (id: string): string => RETIRED[id] ?? id;
const isTombstone = (t: unknown): t is Tombstone =>
  K.isObj(t) && typeof t['id'] === 'string' && typeof t['deleted'] === 'number';
/**
 * Objects as a store of `version` kept them, read as this version keeps them: the one way objects
 * come in (what this browser kept, and a file imported). What cannot be an object is left out.
 */
export function readObjects(list: readonly unknown[], version: number): Record<string, Obj> {
  const user: Record<string, Obj> = {};
  // what was based on, or listed, a built-in that is gone now names the one that took its place
  const now = (id: string): string => RETIRED[id] ?? id;
  for (const o of list) {
    // left out here, and counted by whoever reads (readSaved, transfer.ts)
    if (!K.isObj(o) || typeof o['id'] !== 'string' || !K.isObj(o['own'])) continue;
    if (o['own']['contents'] !== undefined && !Array.isArray(o['own']['contents'])) continue;
    const v1 = version < 2 ? K.migrateOwn(o['own']) : o['own'];
    const v5 = version < 5 ? K.renameDuration(v1) : v1;
    const own = version < 6 ? K.fillRepeat(v5) : v5;
    const kept = o as unknown as Obj;
    const places = (own as Own).contents;
    user[kept.id] = {
      ...kept,
      proto: kept.proto === null ? null : now(kept.proto),
      own: (places ? { ...own, contents: places.map(now) } : own) as Own,
    };
  }
  return user;
}
/** A stored text as this version keeps it, or null when none of it can be read; what cannot is said. */
function readSaved(raw: string): Saved | null {
  try {
    const x = JSON.parse(raw) as unknown;
    if (!K.isObj(x) || !K.isObj(x['user'])) throw new Error('it is not what Bell & Silence writes');
    const version = typeof x['version'] === 'number' ? x['version'] : 1;
    if (version > VERSION) {
      // kept by a newer Bell & Silence: never written over, rather than misread
      const first = locked === null;
      locked =
        'Your scores were kept by a newer version of Bell & Silence; this one cannot read them. Nothing here will be written over them, so changes made now are not kept. Update Bell & Silence (on the web, reload the page).';
      if (first) say(raw, locked);
      return null;
    }
    const all = Object.values(x['user']);
    const user = readObjects(all, version);
    const stones = Array.isArray(x['gone']) ? (x['gone'] as unknown[]) : [];
    const gone = stones.filter(isTombstone);
    const lost = all.length - Object.keys(user).length + stones.length - gone.length;
    if (lost) unread(raw, `${lost} kept thing${lost === 1 ? '' : 's'} could not be read.`);
    return { version, user, root: typeof x['root'] === 'string' ? x['root'] : null, gone };
  } catch (err) {
    unread(raw, `Your kept scores could not be read: ${reason(err)}.`);
    return null;
  }
}
/** The one gate (merge.ts `admit`) over S, with what it cannot keep copied and said. A place naming
 * what was deleted is let go first: that is a deletion, not something unreadable. */
function gate(deleted: readonly Tombstone[]): { renames: Rename[]; dropped: number } {
  for (const o of Object.values(S.user)) {
    const list = o.own.contents;
    const left = list?.filter((c) => S.user[c] || !deleted.some((t) => t.id === c));
    if (!list || !left || left.length === list.length) continue;
    const name = o.own.name ?? 'A practice';
    noteError(`keep everything in ${name}`, new Error('it held something deleted elsewhere'));
    toast(`${name} lost a part: it was deleted in another tab or on another device.`);
    o.own.contents = left;
  }
  const before = new Map(Object.values(S.user).map((o) => [o.id, JSON.stringify(o)]));
  const out = admit(S);
  if (out.dropped) {
    const was = [...before].filter(([id, o]) => JSON.stringify(S.user[id]) !== o);
    const user = Object.fromEntries(was.map(([id, o]) => [id, JSON.parse(o) as Obj]));
    const n = `${out.dropped} thing${out.dropped === 1 ? '' : 's'}`;
    unread(JSON.stringify({ version: VERSION, user }), `${n} could not be read.`);
  }
  return out;
}
/** The stored text as this tab last read or wrote it: any other is another tab's writing. */
let lastText = localStorage.getItem(STORE);
const first = lastText ?? localStorage.getItem(STORE_V1);
const saved = first ? readSaved(first) : null;
export const S = K.createStore(builtins, saved?.user ?? {});
if ((saved?.version ?? VERSION) < 3) K.untimeMedia(S);
gate(saved?.gone ?? []);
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
      const { name: _name, ...own } = r.own;
      base.own = { ...base.own, ...own };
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

// ---------- what was written, and what was deleted, and when (for merge) ----------
/** What is deleted: each id, and when. */
let gone: Tombstone[] = saved?.gone ?? [];
/** Whether this id was deleted here, or on a device since synced (a tombstone says so). */
export const wasDeleted = (id: string): boolean => gone.some((t) => t.id === id);
/** An object as it was last kept, less when: what tells a change from none. */
const shapeOf = ({ written: _w, ...o }: Obj): string => JSON.stringify(o);
/** Each object as it was last kept. */
let keptShapes = new Map<string, string>();
/** What was kept for its own sake (yours, a draft): only these leave a tombstone when they go. A
 * part of a score is gone with its score's own write (merge takes the score whole), so no deleting
 * of it needs keeping, and the tombstones stay as few as the things you deleted. */
let keptRoots = new Set<string>();
const noteKept = (): void => {
  keptShapes = new Map(Object.values(S.user).map((o) => [o.id, shapeOf(o)]));
  keptRoots = new Set(
    Object.values(S.user)
      .filter((o) => o.catalog || o.draft)
      .map((o) => o.id),
  );
};
/**
 * Version 6 to 7: ids were counted on each device (o:5), so two devices made the same ones. Each is
 * renamed once to a random one, every reference with it (bases, places in scores, the open score);
 * the sessions that name one are renamed after (renameSessions), the map kept until they are, so
 * every step can be done again. Everything is stamped written now.
 */
const RENAMED = 'bellsilence.renamed.v7';
function newIds(): void {
  const map: Record<string, string> = JSON.parse(localStorage.getItem(RENAMED) ?? '{}') as Record<string, string>;
  const to = (id: string): string => map[id] ?? id;
  // a map kept from a run cut short is used again, so a session renamed by it still names its score
  for (const id of Object.keys(S.user)) if (/^o:[0-9a-z]{1,8}$/.test(id)) map[id] ??= K.newId();
  const now = Date.now();
  const user: Record<string, Obj> = {};
  for (const o of Object.values(S.user)) {
    const list = o.own.contents;
    user[to(o.id)] = {
      ...o,
      id: to(o.id),
      proto: o.proto === null ? null : to(o.proto),
      own: list ? { ...o.own, contents: list.map(to) } : o.own,
      written: now,
    };
  }
  S.user = user;
  if (doc.root) doc.root = to(doc.root);
  localStorage.setItem(RENAMED, JSON.stringify(map));
}
/** Sessions naming a score by an id it had before version 7 name it by its new one; then the map goes. */
export async function renameSessions(): Promise<void> {
  const raw = localStorage.getItem(RENAMED);
  if (!raw) return;
  // only once the store is kept under the new ids: else this runs again with the same map
  const keptAs = (JSON.parse(localStorage.getItem(STORE) ?? '{}') as { version?: number }).version;
  if (keptAs !== VERSION) return;
  const map = JSON.parse(raw) as Record<string, string>;
  for (const s of await sessions()) {
    const of = map[s.of];
    if (of) await amend(s.id, (k) => (k ? { ...k, of } : null));
  }
  localStorage.removeItem(RENAMED);
}
if (saved && saved.version < 7) newIds();
noteKept();
if (saved && saved.version < 7) persist();
/** The draft of a built-in, if there is one. */
export const draftOf = (base: string): string | null =>
  Object.values(S.user).find((o) => o.draft && o.proto === base)?.id ?? null;
export const isDraft = (id: string): boolean => !!S.user[id]?.draft;
/** What a draft is a draft of; for one of yours, itself. */
export const baseOf = (id: string): string => (S.user[id]?.draft ? (S.user[id]?.proto ?? id) : id);
/** The working root, which every editor path starts from. */
export function root(): string {
  if (!doc.root) throw new Bug('no score is open');
  return doc.root;
}
/** The duration a score is played for, as the whole (watch-catalog.ts, shared with the watch's built-ins). */
export const durationOf = (id: string): K.Range => durationIn(S, id);
/** The sentence for a score that does not fit its duration. */
export const needsText = (required: number): string => `needs at least ${K.fmtSeconds(Math.ceil(required))}`;

/**
 * Keep everything in this browser. What changed since it was last kept is stamped written now; what
 * is gone since leaves a tombstone (the one place either is decided: no edit says so itself).
 */
export function persist(): void {
  try {
    stamp();
    // another tab wrote since: merged in first, never written over
    const raw = localStorage.getItem(STORE);
    if (raw !== null && raw !== lastText) {
      const theirs = readSaved(raw);
      if (theirs) mergeStored(theirs);
    }
    if (locked !== null) throw new Said(locked);
    const text = JSON.stringify({ version: VERSION, user: S.user, root: doc.root, gone } satisfies Saved);
    localStorage.setItem(STORE, text);
    lastText = text;
  } catch (err) {
    fail('keep your practices on this device', err);
    return;
  }
  for (const f of persisted) f();
}
/** What changed since it was last kept is written now; what is gone since leaves a tombstone. */
function stamp(): void {
  K.collect(S, doc.root ? [doc.root] : []);
  const now = Date.now();
  for (const o of Object.values(S.user)) if (keptShapes.get(o.id) !== shapeOf(o)) o.written = now;
  const left = [...keptRoots].filter((id) => !S.user[id]);
  // back again (an Undo), its tombstone goes: it is written now, later than its deleting
  gone = [...gone.filter((t) => !S.user[t.id] && !left.includes(t.id)), ...left.map((id) => ({ id, deleted: now }))];
  noteKept();
}
/** A built-in only opened, nothing in it changed: the open tab's alone. Kept for another tab it would become a
 * practice there, and the two tabs would answer each other for ever. */
const untouched = (k: Kept<Obj>): boolean => !isGone(k) && !!k.draft && Object.keys(k.own).length === 0;
const thingsOf = (kept: Saved): Kept<Obj>[] =>
  [...Object.values(kept.user), ...(kept.gone ?? [])].filter((k) => !untouched(k));
const mergeStored = (theirs: Saved): void => {
  apply(mergeKept(keptObjects(), thingsOf(theirs), written));
};
/** Another tab kept something: taken in, and written back only when this tab has what it has not.
 * No word on it: it is what syncing devices do. */
function takeStored(): void {
  const raw = localStorage.getItem(STORE);
  if (raw === null || raw === lastText) return;
  stamp();
  const theirs = readSaved(raw);
  if (!theirs) return;
  mergeStored(theirs);
  lastText = raw;
  const sorted = (k: readonly Kept<Obj>[]): string => canonical(mergeKept(k, [], written));
  if (sorted(keptObjects().filter((k) => !untouched(k))) !== sorted(thingsOf(theirs))) persist();
  if (ui.sel && !validPath(ui.sel)) ui.sel = null;
  render();
}
// a node test has no window
globalThis.addEventListener?.('storage', (e) => {
  if ((e as StorageEvent).key !== STORE) return;
  try {
    takeStored();
  } catch (err) {
    fail('take in what another tab kept', err);
  }
});
const persisted = new Set<() => void>();
/** Hear each time your objects are kept (persist), as the sessions' are heard (time/db.ts onKept): your devices sync a few seconds after. */
export const onKeptObjects = (f: () => void): void => {
  persisted.add(f);
};

// ---------- merge: everything kept, as kept things, and a merge taken in ----------
/** Your objects and what was deleted, as merge takes them. */
export const keptObjects = (): Kept<Obj>[] => [...Object.values(S.user).map((o) => structuredClone(o)), ...gone];
/**
 * Take in what a merge made of your objects: the store becomes it, through the one gate (admit).
 * Undo keeps what came before (it puts back only what its own edit changed). Returns the names
 * given way, and how many things could not be kept.
 */
export function takeMerged(objects: readonly Kept<Obj>[]): { renames: Rename[]; dropped: number } {
  const out = apply(objects);
  persist();
  return out;
}
function apply(objects: readonly Kept<Obj>[]): { renames: Rename[]; dropped: number } {
  S.user = Object.fromEntries(objects.filter((k): k is Obj => !isGone(k)).map((o) => [o.id, o]));
  gone = objects.filter(isGone);
  // what came in is as it was written; what the gate changes is written now. What nothing here keeps
  // (another device's open score's parts) goes first, and leaves no tombstone
  noteKept();
  const out = gate(gone);
  K.collect(S, doc.root && S.user[doc.root] ? [doc.root] : []);
  keptRoots = new Set([...keptRoots].filter((id) => S.user[id]));
  if (doc.root && !S.user[doc.root] && !S.builtin[doc.root]) doc.root = null;
  return out;
}

// ---------- undo ----------
/**
 * Each change undoable, wherever it was made: what it was ("Deleted Evening sit."), when it was said,
 * and how to undo it. An edit's puts back the objects it changed; a session's Delete keeps it again.
 */
const undo: { label: string | null; undo: () => unknown }[] = [];
/** A change made outside the store (a session deleted) joins the one stack, and is offered at once. */
function push(label: string | null, undoIt: () => unknown): void {
  undo.push({ label, undo: undoIt });
  if (undo.length > UNDO_DEPTH) undo.shift();
}
export function pushUndo(label: string, undoIt: () => void): void {
  push(label, undoIt);
  render();
  toast(label, { label: 'Undo', run: () => doUndo('message') });
}
/** What Undo would undo now: null when there is nothing, '' when the change had no words. */
export const undoLabel = (): string | null => (undo.length ? (undo.at(-1)?.label ?? '') : null);
const snap = (): string => JSON.stringify({ user: S.user, root: doc.root });
function restoreSnap(j: string): void {
  const x = JSON.parse(j) as { user: Record<string, Obj>; root: string | null };
  S.user = x.user;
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
export function doUndo(by?: unknown): void {
  const last = undo.pop();
  if (!last) return;
  // false: something of it was changed since in another tab or on another device
  const whole = last.undo() !== false;
  if (ui.sel && !validPath(ui.sel)) ui.sel = null;
  render();
  const said = last.label ? `Undone: ${last.label.replace(/\.$/, '')}.` : 'Undone.';
  // Home's own Undo takes back a change in any practice, which Home does not show; everywhere else it is seen
  if (whole && !(ui.view === 'home' && by !== 'message')) spoken(said);
  else
    toast(whole ? said : 'Not all of it was undone: some had been changed since, in another tab or on another device.');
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
/** What an edit changed (merge.ts `changes`), and the score open before it. */
interface Before {
  objects: Map<string, Change>;
  root: string | null;
}
/**
 * Undo an edit: only the values it changed go back as they were (what a merge brought since stays, and is said),
 * then the one gate (a merge may have made a name or a place clash with what comes back), and they
 * are kept as written now: an Undo is a write, and wins as one.
 */
function undoEdit(was: Before): boolean {
  const kept = putBack(S.user, was.objects);
  doc.root = was.root && K.get(S, was.root) ? was.root : null;
  gate(gone);
  persist();
  return kept === 0;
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
    if (!isInside(err)) return refuse(sentence(reason(err)));
    // not the person's mistake: the change is taken back, and it is said as a failure
    restoreSnap(before);
    fail('make that change', err);
    render();
    return undefined;
  }
  if (doc.root && K.hasCycle(S, doc.root)) return refuse('A part cannot go inside itself.');
  const unplayable = doc.root && K.kindOf(S, doc.root) === 'score' ? layoutError(doc.root) : null;
  if (unplayable) {
    if (!isInside(unplayable)) return refuse(`That would not work: ${reason(unplayable)}.`);
    restoreSnap(before);
    fail('make that change', unplayable);
    render();
    return undefined;
  }
  if (snap() === before) {
    // nothing changed: nothing to undo
    render();
    return out;
  }
  // what this edit changed, taken before persist may merge another tab's writing in
  K.collect(S, doc.root ? [doc.root] : []);
  const was = JSON.parse(before) as { user: Record<string, Obj>; root: string | null };
  const objects = changes(was.user, S.user);
  persist();
  push(label ?? null, () => undoEdit({ objects, root: was.root }));
  render();
  if (label) toast(label, { label: 'Undo', run: () => doUndo('message') });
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
if (!saved && damage === null) {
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
