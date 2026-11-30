// The editing actions the studio's controls call: each is a kernel verb inside mutate(), and the
// selection follows the place it returns.
import * as B from '../bells/index.ts';
import { $, toast } from '../dom.ts';
import * as K from '../score/index.ts';
import { titleAt } from './notation.ts';
import { clearUndo, doc, draftOf, isDraft, mutate, persist, root, S } from './store.ts';
import { render, ui } from './ui.ts';

/** Run a verb; select the place it returns (or nothing), and follow a new root. */
function edit(fn: () => K.At, label?: string): K.At | undefined {
  const at = mutate(() => {
    const r = fn();
    doc.root = r.root;
    return r;
  }, label);
  if (at) {
    // the selection is a part or nothing: the open score is never selected (it is the page)
    ui.sel = at.path?.length ? at.path : null;
    if (!ui.sel) ui.panel = ui.panel === 'sheet' ? 'none' : ui.panel;
    render();
  }
  return at;
}

/** Open a score in the editor as it is: one of yours, or a draft. */
export function openEditor(rootId: string): void {
  doc.root = rootId;
  ui.sel = null;
  ui.panel = 'none';
  ui.view = 'editor';
  clearUndo();
  persist();
  render();
  $('canvas').scrollTo(0, 0);
}
/**
 * Open a score: one of yours opens itself (changes save as they are made); a built-in opens its
 * draft, the one there is or a new one, so changes to it are never lost by opening it again.
 */
export function openScore(id: string): void {
  if (S.user[id]?.catalog || isDraft(id)) {
    openEditor(id);
    return;
  }
  let d = draftOf(id);
  if (!d) {
    d = K.instantiate(S, id);
    const o = S.user[d];
    if (o) o.draft = true;
  }
  openEditor(d);
}
/** Open one of yours itself: a score in the editor, a bell in the Workshop (changes are live wherever it is used). */
export function openKept(id: string): void {
  const kind = K.kindOf(S, id);
  if (kind === 'score') openScore(id);
  else if (kind === 'bell') B.strikeBell(K.patchOf(S, id));
}

const selId = (): string | null => (ui.sel && doc.root ? K.at(S, doc.root, ui.sel) : null);
/** Where a tap adds: into the selected score, else the whole score; before its last bell, else at its end. */
function defaultInsert(): { scorePath: number[]; index: number } {
  const sid = selId();
  const scorePath = ui.sel?.length && sid && K.kindOf(S, sid) === 'score' ? ui.sel : [];
  const list = K.contents(S, K.at(S, root(), scorePath) ?? root());
  const last = list[list.length - 1];
  return { scorePath, index: last && K.kindOf(S, last) === 'bell' ? list.length - 1 : list.length };
}
/** Add a new instance of a catalog prototype: where tapping adds, or at a place. */
export function addFromCatalog(protoId: string, scorePath?: number[], index?: number): void {
  const where = scorePath && index !== undefined ? { scorePath, index } : defaultInsert();
  // adding keeps the selection where it was (a selected score keeps receiving)
  const keep = ui.sel;
  if (edit(() => K.insert(S, root(), where.scorePath, where.index, protoId))) {
    ui.sel = keep;
    render();
  }
}
/** The name of what is at a path, for a message about it. */
const nameAt = (path: number[]): string => {
  const id = K.at(S, root(), path);
  return id ? titleAt(id, path) : 'it';
};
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
  mutate(() => K.restoreAll(S, K.reach(S, root(), path)), `Restored to ${base ? K.displayName(S, base) : 'as built'}.`);
}
/** Leave the editor for Home. */
export function home(): void {
  ui.view = 'home';
  ui.sel = null;
  ui.panel = 'none';
  render();
}
/** Delete the open score, one of yours (scores using it keep a copy of it). */
export function deleteRoot(): void {
  const id = root();
  const name = K.displayName(S, id);
  const done = mutate(() => {
    K.removeFromCatalog(S, id);
    doc.root = null;
    return true;
  }, `Deleted ${name}.`);
  if (done) home();
}
/** Duplicate the open score (one of yours) and open the copy. */
export function duplicateRoot(): void {
  const id = mutate(() => {
    const nid = K.duplicateYours(S, root());
    doc.root = nid;
    return nid;
  });
  if (!id) return;
  openEditor(id);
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
