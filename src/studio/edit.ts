// The editing actions the studio's controls call: each is a kernel verb inside mutate(), and the
// selection follows the place it returns.
import { $, toast } from '../dom.ts';
import * as K from '../score/index.ts';
import { go } from './nav.ts';
import { titleAt } from './notation.ts';
import { doc, draftOf, isDraft, mutate, persist, root, S } from './store.ts';
import { render, selectable, ui } from './ui.ts';

/** Run a verb; select the place it returns (or nothing), and follow a new root. */
function edit(fn: () => K.At, label?: string): K.At | undefined {
  const at = mutate(() => {
    const r = fn();
    doc.root = r.root;
    return r;
  }, label);
  if (at) {
    // the selection is a part or nothing: the open score is never selected (it is the page)
    ui.sel = selectable(at.path);
    if (!ui.sel) ui.panel = ui.panel === 'sheet' ? 'none' : ui.panel;
    render();
  }
  return at;
}

/** Open a score in the editor as it is (one of yours, or a draft): a place gone to (Back returns). */
export const openEditor = (rootId: string): void => go({ view: 'editor', root: rootId });
/** Show the practice page or the editor on a thing (its place, shown). */
export function showOpen(view: 'practice' | 'editor', rootId: string): void {
  doc.root = rootId;
  ui.sel = null;
  ui.panel = 'none';
  ui.view = view;
  persist();
  render();
  $('canvas').scrollTo(0, 0);
  $('practice').scrollTo(0, 0);
}
/**
 * Open a thing: a score on the practice page (what it is, Play, Edit), a bell as its page. One of yours
 * opens itself (changes save as they are made); a built-in opens its draft, the one there is or a
 * new one, so changes to it are never lost by opening it again.
 */
export function open(id: string): void {
  const own = editable(id);
  if (K.kindOf(S, own) === 'score') go({ view: 'practice', root: own });
  else openEditor(own);
}
/** A new practice: its editor at once, there being nothing to read yet. */
export const openNew = (): void => openEditor(editable('score:new-practice'));
/** What is opened for a thing: itself (yours, a draft), or a built-in's draft. */
function editable(id: string): string {
  if (S.user[id]?.catalog || isDraft(id)) return id;
  let d = draftOf(id);
  if (!d) {
    d = K.instantiate(S, id);
    const o = S.user[d];
    if (o) o.draft = true;
  }
  return d;
}

/** The name of what is at a path, for a message about it. */
const nameAt = (path: number[]): string => {
  const id = K.at(S, root(), path);
  return id ? titleAt(id, path) : 'it';
};
/**
 * Where new things go: right after the selection, at its own level (after a selected group, not
 * into it); with nothing selected, before the closing bell, or at the end.
 */
function whereNew(): { scorePath: number[]; index: number } {
  const sel = ui.sel;
  if (sel?.length && K.at(S, root(), sel)) return { scorePath: sel.slice(0, -1), index: (sel.at(-1) ?? 0) + 1 };
  const list = K.contents(S, root());
  const last = list.at(-1);
  return { scorePath: [], index: last && K.kindOf(S, last) === 'bell' ? list.length - 1 : list.length };
}
/** Where something put at index `i` of the score at `scorePath` will stand, said from its neighbours as they are now. */
function placeSaid(scorePath: number[], i: number): string {
  const list = K.contents(S, K.at(S, root(), scorePath) ?? root());
  const inside = scorePath.length ? ` in ${nameAt(scorePath)}` : '';
  if (i > 0) {
    const before = [...scorePath, i - 1];
    const id = K.at(S, root(), before);
    // a silence is named by its length, which alone would read as a time: "after 19m 48s"
    const silence = id && K.kindOf(S, id) === 'silence';
    return `after ${silence ? `the ${nameAt(before)} silence` : nameAt(before)}${inside}`;
  }
  if (list.length) return `before ${nameAt([...scorePath, 0])}${inside}`;
  return scorePath.length ? `into ${nameAt(scorePath)}` : 'to the practice';
}
/** Add a new instance of a catalog prototype: where new things go, or at a place; it is selected, and where it went is said. */
export function addFromCatalog(protoId: string, scorePath?: number[], index?: number): void {
  const where = scorePath && index !== undefined ? { scorePath, index } : whereNew();
  edit(
    () => K.insert(S, root(), where.scorePath, where.index, protoId),
    `Added ${K.displayName(S, protoId)} ${placeSaid(where.scorePath, where.index)}.`,
  );
}
/** Delete it: something in the score is taken out; the open score itself (yours) is deleted. */
export const deleteAt = (path: number[]): void => {
  if (!path.length) deleteRoot();
  else edit(() => K.remove(S, root(), path), `Deleted ${nameAt(path)}.`);
};
/** A copy of it: beside it in the score; of the open score (yours), a new one, opened. */
export const duplicateAt = (path: number[]): void => {
  if (!path.length) duplicateRoot();
  else edit(() => K.duplicateAt(S, root(), path), `Duplicated ${nameAt(path)}.`);
};
/** Save under a name: it becomes yours (see K.saveAt). */
export function saveAt(path: number[], name: string): void {
  if (edit(() => K.saveAt(S, root(), path, name), `Saved ${name.trim()}.`)) render();
}
/** Restore the whole of it (the open score, or something in it) to what it is based on, as built. */
export function restoreAll(path: number[]): void {
  const base = K.obj(S, K.at(S, root(), path) ?? root()).proto;
  mutate(() => K.restoreAll(S, K.reach(S, root(), path)), `Back to how ${base ? K.displayName(S, base) : 'it'} came.`);
}

/** Delete the open score, one of yours (scores using it keep a copy of it). */
function deleteRoot(): void {
  const id = root();
  const name = K.displayName(S, id);
  const done = mutate(() => {
    K.removeFromCatalog(S, id);
    doc.root = null;
    return true;
  }, `Deleted ${name}.`);
  // what was open is gone: the drawing leaves its page (render)
  if (done) render();
}
/** Duplicate the open score (one of yours) and open the copy, on the page it was asked for on. */
function duplicateRoot(): void {
  const id = mutate(() => {
    const nid = K.duplicateYours(S, root());
    doc.root = nid;
    return nid;
  });
  if (!id) return;
  go({ view: ui.view === 'practice' ? 'practice' : 'editor', root: id });
  toast(`This is ${K.displayName(S, id)}, a copy. The original is as it was.`);
}
export function moveTo(from: number[], toScore: number[], index: number): void {
  const wasSel = ui.sel?.join('.') === from.join('.');
  const keep = ui.sel;
  // a move says so, with Undo, like every other change
  const at = edit(() => K.move(S, root(), from, toScore, index), `Moved ${nameAt(from)}.`);
  if (at && !wasSel) {
    ui.sel = keep;
    render();
  }
}
