// The editing actions the studio's controls call: each is a kernel verb inside mutate(), and the
// selection follows the place it returns.
import * as B from '../bells/index.ts';
import { $ } from '../dom.ts';
import * as K from '../score/index.ts';
import { titleAt } from './notation.ts';
import { clearUndo, doc, mutate, persist, root, S } from './store.ts';
import { render, ui } from './ui.ts';

/** Run a verb; select the place it returns (or nothing), and follow a new root. */
function edit(fn: () => K.At, label?: string): K.At | undefined {
  const at = mutate(() => {
    const r = fn();
    doc.root = r.root;
    return r;
  }, label);
  if (at) {
    ui.sel = at.path;
    if (!at.path) ui.panel = ui.panel === 'sheet' ? 'none' : ui.panel;
    render();
  }
  return at;
}

/** Open a score in the editor: a working copy, or (direct) a kept score itself. */
export function openEditor(rootId: string, direct = false): void {
  doc.root = rootId;
  doc.direct = direct;
  ui.sel = null;
  ui.panel = 'none';
  ui.keeping = false;
  ui.view = 'editor';
  clearUndo();
  persist();
  render();
  $('canvas').scrollTo(0, 0);
}
/** Open a kept prototype itself: a score in the editor, a bell in the Workshop. Edits are live for everything based on it. */
export function openKept(id: string): void {
  const kind = K.kindOf(S, id);
  if (kind === 'score') openEditor(id, true);
  else if (kind === 'bell')
    B.workshop(K.patchOf(S, id), K.basePatchOf(S, id), (p) =>
      mutate(() => K.applyPatch(S, id, p), `Changed ${K.displayName(S, id)} everywhere it is used.`),
    );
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
export const deleteAt = (path: number[]): void => {
  edit(() => K.remove(S, root(), path), `Deleted ${nameAt(path)}.`);
};
export const duplicateAt = (path: number[]): void => {
  edit(() => K.duplicateAt(S, root(), path), `Duplicated ${nameAt(path)}.`);
};
export function keepAt(path: number[], name: string): void {
  if (edit(() => K.keepAt(S, root(), path, name), `Kept ${name}. It is in the catalog now.`)) {
    if (!path.length) doc.direct = false;
    ui.keeping = false;
    render();
  }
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
