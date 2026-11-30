// The catalog sheet and the property sheet. The sheet is Based on, Name, then the kind's
// properties as the kind table lists them (one editor per property), then the actions.

import { dynamic, fmtS, MALLET_LIST, malletName, noteName } from '../bells/format.ts';
import * as B from '../bells/index.ts';
import { $, el, reason, shown, slide, toast } from '../dom.ts';
import { measure } from '../engine/index.ts';
import { type IconName, iconButton } from '../icons.ts';
import type { Choice, Kind, Length, LengthForm, Media, PropKey, Range } from '../score/index.ts';
import * as K from '../score/index.ts';
import { renderList } from './catalog.ts';
import {
  addFromCatalog,
  deleteAt,
  deleteRoot,
  duplicateAt,
  duplicateRoot,
  openKept,
  restoreAll,
  saveAt,
} from './edit.ts';
import { firstFrame, imageMedia, mediaSource, soundMedia } from './media.ts';
import { glyphEl, laidOut, runsFit, skipped, titleAt } from './notation.ts';
import { playObject } from './player.ts';
import { drawScene, isDrawn, QUIET, sceneOf } from './scene.ts';
import { baseOf, doc, isDraft, mutate, root, S } from './store.ts';
import { render, sheetOpen, ui } from './ui.ts';

// ---------- the catalog ----------
const ORDER: readonly Kind[] = ['bell', 'silence', 'score', 'text', 'image', 'sound'];
/** Catalog prototypes by kind, built-ins before kept ones. */
export function catalogIds(): string[][] {
  const all = Object.values(S.builtin)
    .concat(Object.values(S.user))
    .filter((o) => o.catalog);
  const out: string[][] = [];
  for (const k of ORDER) {
    const ids = all.filter((o) => K.kindOf(S, o.id) === k).map((o) => o.id);
    ids.sort((a, b) => (S.user[a] ? 1 : 0) - (S.user[b] ? 1 : 0));
    if (ids.length) out.push(ids);
  }
  return out;
}
/** The scores the open score is made from, up its bases: never offered inside it. */
function lineage(id: string): Set<string> {
  const out = new Set<string>();
  for (let b: string | null = id; b && !out.has(b); b = K.basedOn(S, b)) out.add(b);
  return out;
}
const ADD_SECTIONS = ['bell', 'silence', 'piece', 'practice', 'breath', 'text', 'image', 'sound'] as const;
export function renderCatalog(): void {
  const cat = $('catalog');
  slide(cat, ui.panel === 'catalog');
  if (ui.panel !== 'catalog') {
    $('csearch').value = '';
    return;
  }
  const top = $('ctop');
  top.querySelector('.shead')?.remove();
  top.prepend(sheetHead(null, 'Add to the score'));
  renderCatalogList();
  // section titles stick just under the title and search, whatever their height
  cat.style.setProperty('--csec-top', `${top.offsetHeight}px`);
}
/** The + sheet's list: every section, filtered by the search box; a tap adds, a drag places. */
export function renderCatalogList(): void {
  renderList($('clist'), {
    sections: ADD_SECTIONS,
    tap: (id) => addFromCatalog(id),
    query: $('csearch').value,
    exclude: lineage(root()),
    draggable: true,
  });
}
export { addFromCatalog };

// ---------- the sheet ----------
/** Everything an editor needs: the object, how to change it, and where to put its row. */
interface Ctx {
  id: string;
  kind: Kind;
  path: number[];
  isRoot: boolean;
  /** change the object (reached by path, so shared objects are never written) */
  edit: (fn: (id: string) => void, label?: string) => void;
  /** add a row: a label, the keys it shows (for its • and Restore), a body, a value */
  row: (label: string, keys: readonly PropKey[], body: HTMLElement | null, value?: string) => HTMLDivElement;
  sheet: HTMLElement;
  /** where rows go now: the sheet's body, then its More fold */
  into: HTMLElement;
}
/** One editor per property key; the kind table says which a kind's sheet shows, in what order. */
const EDITORS: Partial<Record<PropKey, (c: Ctx) => void>> = {
  force: forceEditor,
  contact: malletEditor,
  pitch: pitchEditor,
  ring: ringEditor,
  length: lengthEditor,
  choices: choicesEditor,
  repeat: repeatEditor,
  inhale: phaseEditor('inhale', 'Breathe in'),
  holdIn: phaseEditor('holdIn', 'Hold, full'),
  exhale: phaseEditor('exhale', 'Breathe out'),
  holdOut: phaseEditor('holdOut', 'Hold, empty'),
  voice: voiceEditor,
};
/** How a breath is heard: Ocean (not a person) or Person (a breath, far off). */
function voiceEditor(c: Ctx): void {
  const v = K.resolve(S, c.id, 'voice') ?? 'ocean';
  const LABEL: Record<K.Voice, string> = { ocean: 'Ocean', person: 'Person' };
  const body = seg(
    K.VOICES.map((x) => [LABEL[x], x] as const),
    v,
    (x) => c.edit((oid) => K.set(S, oid, 'voice', x)),
  );
  c.row('Voice', ['voice'], body, v === 'ocean' ? 'A swell, like the sea' : 'A breath, far off');
}
/** One phase of a breath, in seconds: 0 to 20 in half seconds (a hold of 0 is no hold). */
function phaseEditor(key: 'inhale' | 'holdIn' | 'exhale' | 'holdOut', label: string): (c: Ctx) => void {
  return (c) => {
    const v = K.resolve(S, c.id, key) ?? 0;
    const text = (x: number): string => (x ? `${x} s` : 'none');
    sliderRow(c, label, key, text, [0, 20, 0.5], v, (x) => c.edit((oid) => K.set(S, oid, key, x)));
  };
}

/** A sheet's header, the same on every sheet: its glyph (if any), its title, and × to close it. */
export function sheetHead(glyph: Node | null, title: string, ...extra: HTMLElement[]): HTMLElement {
  const head = el('div', 'shead');
  const x = iconButton('close', 'Close', () => {
    ui.panel = 'none';
    render();
  });
  if (glyph) head.append(glyph);
  head.append(el('h3', null, title), ...extra, x);
  return head;
}

/** What the sheet showed last, to see when it turns to something else. */
let shownKey: string | null = null;
let shownPath: readonly number[] | null = null;
/** Whether path a comes after path b in the score. */
function after(a: readonly number[], b: readonly number[]): boolean {
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (x !== y) return x > y;
  }
  return a.length > b.length;
}
export function renderSheet(): void {
  const sh = $('sheet');
  slide(sh, sheetOpen());
  const path = ui.sel;
  if (!sheetOpen() || !path) return;
  const id = doc.root ? K.at(S, doc.root, path) : null;
  const kind = id && K.get(S, id) ? K.kindOf(S, id) : null;
  if (!id || !kind) {
    ui.sel = null;
    ui.panel = 'none';
    slide(sh, false);
    return;
  }
  // turned to another thing while open: its contents slide in from the side it lies on
  const key = `${doc.root}:${path.join('.')}`;
  const turned = shown(sh) && shownKey !== null && shownKey !== key;
  const later = shownPath !== null && after(path, shownPath);
  shownKey = key;
  shownPath = path;
  const scroll = turned ? 0 : sh.scrollTop;
  sh.textContent = '';
  sh.classList.remove('turned');
  if (turned) {
    sh.style.setProperty('--from', later ? '32px' : '-32px');
    void sh.offsetWidth;
    sh.classList.add('turned');
  }
  // the open score is titled as its header is: a draft by what it is a draft of, with the dot
  // while it has changes to save; yours by its name, with none (its changes are saved)
  const top = path.length === 0;
  const head = sheetHead(
    glyphEl(id),
    top ? K.resolve(S, baseOf(id), 'name') || titleAt(id, path) : titleAt(id, path),
    iconButton('play', 'Play', () => playObject(id)),
  );
  if (top ? isDraft(id) && K.isModified(S, id) : !S.builtin[id] && K.isModified(S, id)) {
    const dot = el('span', 'dirty');
    dot.title = 'Changed from what it is based on';
    head.querySelector('h3')?.after(dot);
  }
  sh.appendChild(head);
  const own = () => K.obj(S, id).own;
  const c: Ctx = {
    id,
    kind,
    path,
    isRoot: path.length === 0,
    sheet: sh,
    into: sh,
    edit: (fn, label) => {
      mutate(() => fn(K.reach(S, root(), path)), label);
    },
    row: (label, keys, body, value) => {
      const d = el('div', 'prop');
      const h = el('div', 'ph');
      h.appendChild(el('span', 'pl', label));
      // a changed value: one small undo arrow beside its label takes it back
      if (keys.some((k) => Object.hasOwn(own(), k)))
        h.appendChild(
          iconButton(
            'undo',
            'Back to how it was built',
            () =>
              c.edit((oid) => {
                for (const k of keys) K.restore(S, oid, k);
              }),
            'iconbtn restore',
          ),
        );
      if (value != null) h.appendChild(el('span', 'val', value));
      d.appendChild(h);
      if (body) d.appendChild(body);
      c.into.appendChild(d);
      return d;
    },
  };
  // the kind's own controls first; what it is based on, its name and its notes under More
  for (const key of K.KIND[kind].sheet) EDITORS[key]?.(c);
  if (kind === 'bell') {
    const note = el('p', 'hint', 'Brightness, shimmer, the room and the bell’s partials are in the Workshop.');
    note.style.margin = '10px 0 0';
    sh.appendChild(note);
  }
  if (kind === 'score') {
    const n = K.contents(S, id).length;
    sh.appendChild(
      el(
        'p',
        'hint',
        n
          ? `${n} inside. Tap one to change it; drag its grip to move it.`
          : 'Empty. Close this, then tap + to add inside.',
      ),
    );
  }
  const more = el('details', 'more');
  more.open = ui.moreOpen;
  more.addEventListener('toggle', () => {
    // opened by a tap (not by a redraw), it scrolls so what it holds is not under the actions
    if (more.open && !ui.moreOpen) sh.scrollTo({ top: sh.scrollHeight, behavior: 'smooth' });
    ui.moreOpen = more.open;
  });
  more.appendChild(el('summary', null, 'More'));
  // one of yours, open: its name is the first thing it has, not tucked under More
  const yours = c.isRoot && !!S.user[c.id]?.catalog;
  if (yours) nameRow(c);
  sh.appendChild(more);
  c.into = more;
  basedOnRow(c);
  // a draft is named when it is saved
  if (!yours && !(c.isRoot && isDraft(c.id))) nameRow(c);
  notesRow(c);
  c.into = sh;
  actions(c);
  sh.scrollTop = scroll;
}

function basedOnRow(c: Ctx): void {
  const sel = el('select');
  const base = K.basedOn(S, c.id);
  if (!base) {
    const o = el('option', null, '—');
    o.value = '';
    o.selected = true;
    sel.appendChild(o);
  }
  for (const p of catalogIds().flat()) {
    if (K.kindOf(S, p) !== c.kind || p === c.id) continue;
    const o = el('option', null, K.displayName(S, p));
    o.value = p;
    o.selected = p === base;
    sel.appendChild(o);
  }
  sel.addEventListener('change', () => {
    const v = sel.value;
    if (v) c.edit((oid) => K.rebase(S, oid, v), `Now based on ${K.displayName(S, v)}.`);
  });
  const d = c.row('Based on', [], sel);
  if (base && S.user[base]) {
    const links = el('div', 'links');
    // Open: the kept prototype itself, for the kinds that have an editor of their own
    if (c.kind === 'score' || c.kind === 'bell') {
      const open = el('button', 'quiet', `Open ${K.displayName(S, base)}`);
      open.type = 'button';
      open.title = 'Open your own itself; everything based on it changes with it';
      open.addEventListener('click', () => openKept(base));
      links.appendChild(open);
    }
    const rm = el('button', 'quiet', `Delete ${K.displayName(S, base)}`);
    rm.type = 'button';
    rm.title = 'Delete your own; what is based on it keeps a copy of it';
    rm.addEventListener('click', () =>
      mutate(() => K.removeFromCatalog(S, base), `Deleted ${K.displayName(S, base)}.`),
    );
    links.appendChild(rm);
    d.appendChild(links);
  }
}
function nameRow(c: Ctx): void {
  const inp = el('input');
  inp.type = 'text';
  inp.value = K.obj(S, c.id).own.name ?? '';
  inp.placeholder = K.derivedName(S, c.id);
  inp.setAttribute('aria-label', 'Name');
  // one of yours keeps a name of its own, and no other of its kind has it
  const yours = !!S.user[c.id]?.catalog;
  inp.addEventListener('change', () =>
    c.edit((oid) => {
      const v = inp.value.trim();
      if (yours) {
        const err = K.nameError(S, c.kind, v, oid);
        if (err) throw new Error(err);
      }
      if (v) K.set(S, oid, 'name', v);
      else K.restore(S, oid, 'name');
    }),
  );
  c.row('Name', yours ? [] : ['name'], inp);
}

function notesRow(c: Ctx): void {
  const inp = el('input');
  inp.type = 'text';
  inp.value = K.resolve(S, c.id, 'notes') ?? '';
  inp.placeholder = 'A line on what it is or does';
  inp.setAttribute('aria-label', 'Notes');
  inp.addEventListener('change', () =>
    c.edit((oid) => {
      const v = inp.value.trim();
      if (v) K.set(S, oid, 'notes', v);
      else K.restore(S, oid, 'notes');
    }),
  );
  c.row('Notes', ['notes'], inp);
}

function actions(c: Ctx): void {
  const acts = el('div', 'actions2');
  // the actions are icons, named on hover and for screen readers; Delete keeps its word
  const act = (icon: IconName, label: string, fn: () => void): void => {
    acts.appendChild(iconButton(icon, label, fn));
  };
  if (c.kind === 'bell') {
    const at = c.path.slice();
    const ws = el('button', 'quiet', 'Workshop');
    ws.type = 'button';
    ws.title = 'Shape this bell in the Workshop';
    ws.addEventListener('click', () =>
      B.workshop(K.patchOf(S, c.id), K.basePatchOf(S, c.id), (p) =>
        mutate(() => K.applyPatch(S, K.reach(S, root(), at), p)),
      ),
    );
    acts.appendChild(ws);
  }
  // the open score is one of yours (Duplicate, Restore, Delete; its changes save as they are
  // made) or a draft (Save asks for a name; Restore drops its changes); inside, Duplicate, Save,
  // Restore and Delete
  const draft = c.isRoot && isDraft(c.id);
  const yours = c.isRoot && !draft;
  if (!c.isRoot) act('copy', 'Duplicate', () => duplicateAt(c.path));
  if (yours) act('copy', 'Duplicate', duplicateRoot);
  if (!yours)
    act('save', 'Save as your own, under a name', () => {
      ui.keeping = !ui.keeping;
      render();
    });
  // Restore, the whole of it: back to what it is based on, as built (with Undo)
  const base = K.obj(S, c.id).proto;
  if (base && K.restorable(S, c.id))
    act('undo', `Restore: back to ${K.displayName(S, base)} as built`, () => restoreAll(c.path));
  if (!c.isRoot || yours) {
    const del = el('button', 'quiet danger', 'Delete');
    del.type = 'button';
    del.title = yours ? `Delete ${K.displayName(S, c.id)}` : 'Take it out';
    del.addEventListener('click', () => (c.isRoot ? deleteRoot() : deleteAt(c.path)));
    acts.append(el('span', 'spacer'), del);
  }
  c.sheet.appendChild(acts);
  if (ui.keeping && !yours) {
    const f = el('form', 'keepform');
    const inp = el('input');
    const ok = el('button', 'quiet', 'Save');
    const base = c.isRoot ? (K.resolve(S, baseOf(c.id), 'name') ?? '') : K.displayName(S, c.id);
    inp.value = K.freeName(S, c.kind, base);
    inp.setAttribute('aria-label', 'Name to save it as');
    f.append(inp, ok);
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      saveAt(c.path, inp.value);
    });
    c.sheet.appendChild(f);
    setTimeout(() => {
      inp.focus();
      inp.select();
    }, 0);
  }
}

// ---------- small controls ----------
export function seg<T extends string>(
  options: readonly (readonly [string, T])[],
  current: T,
  onPick: (v: T) => void,
): HTMLDivElement {
  const d = el('div', 'seg');
  for (const [label, value] of options) {
    const b = el('button', null, label);
    b.type = 'button';
    b.setAttribute('aria-pressed', String(value === current));
    b.addEventListener('click', () => onPick(value));
    d.appendChild(b);
  }
  return d;
}
/** What a length can be typed as, said when one cannot be read. */
export const LEN_HINT = 'Try "1 h 30 min", "5 min", "30 s" or "1:30:00".';
function timeInput(seconds: number, onSet: (v: number) => void, label = 'Length'): HTMLInputElement {
  const i = el('input');
  i.type = 'text';
  i.value = K.fmtLen(seconds);
  i.setAttribute('aria-label', label);
  i.addEventListener('change', () => {
    const v = K.parseLen(i.value);
    if (v == null || !Number.isFinite(v) || v < 0) {
      i.value = K.fmtLen(seconds);
      toast(LEN_HINT);
      return;
    }
    onSet(v);
  });
  return i;
}
/** The step for a length: five seconds under a minute, minutes under ten, five minutes under an hour, then a quarter hour. */
function lenStep(v: number, up: boolean): number {
  const step = (x: number): number => (x < 60 ? 5 : x < 600 ? 60 : x < 3600 ? 300 : 900);
  // stepping down from a boundary uses the smaller step
  return step(up ? v : Math.max(0, v - 1));
}
/** − value +: the one stepper, for lengths and repeat counts; `down` is null at the bottom. */
export function stepper(
  value: HTMLElement,
  down: (() => void) | null,
  up: () => void,
  words: readonly [string, string],
): HTMLDivElement {
  const d = el('div', 'stepper');
  const minus = iconButton('minus', words[0], () => down?.());
  minus.disabled = !down;
  d.append(minus, value, iconButton('plus', words[1], up));
  return d;
}
/** A length that steps, and can be typed. */
export function lenStepper(seconds: number, onSet: (v: number) => void, label = 'Length'): HTMLDivElement {
  return stepper(
    timeInput(seconds, onSet, label),
    seconds > 5 ? () => onSet(Math.max(5, seconds - lenStep(seconds, false))) : null,
    () => onSet(seconds + lenStep(seconds, true)),
    ['Shorter', 'Longer'],
  );
}
function slider(
  min: number,
  max: number,
  step: number,
  value: number,
  onInput: (v: number) => void,
  onChange: (v: number) => void,
): HTMLInputElement {
  const r = el('input');
  r.type = 'range';
  r.min = String(min);
  r.max = String(max);
  r.step = String(step);
  r.value = String(value);
  r.addEventListener('input', () => onInput(Number(r.value)));
  r.addEventListener('change', () => onChange(Number(r.value)));
  return r;
}
const valOf = (row: HTMLElement): HTMLElement | null => row.querySelector('.val');
/** A slider row whose value text follows the slider while it moves. */
function sliderRow(
  c: Ctx,
  label: string,
  key: PropKey,
  text: (x: number) => string,
  range: readonly [number, number, number],
  x0: number,
  commit: (x: number) => void,
): void {
  const row = c.row(label, [key], null, text(x0));
  const val = valOf(row);
  row.appendChild(
    slider(
      range[0],
      range[1],
      range[2],
      x0,
      (x) => {
        if (val) val.textContent = text(x);
      },
      commit,
    ),
  );
}

// ---------- property editors ----------
const isImpulse = (c: Ctx): boolean => K.resolve(S, c.id, 'bell')?.semantics.kind === 'impulse-response';
function forceEditor(c: Ctx): void {
  if (!isImpulse(c)) return;
  sliderRow(c, 'Force', 'force', dynamic, [-30, 6, 0.5], K.resolve(S, c.id, 'force') ?? 0, (v) =>
    c.edit((oid) => K.set(S, oid, 'force', v)),
  );
}
/** The mallet: one row for contact and shape, which inherit and restore as a pair here. */
function malletEditor(c: Ctx): void {
  if (!isImpulse(c)) return;
  const names = MALLET_LIST.map((x) => [x.label.toLowerCase(), x.label.toLowerCase()] as const);
  c.row(
    'Mallet',
    ['contact', 'shape'],
    seg(names, malletName(K.resolve(S, c.id, 'contact') ?? 0), (v) => {
      const m = MALLET_LIST.find((y) => y.label.toLowerCase() === v);
      if (m)
        c.edit((oid) => {
          K.set(S, oid, 'contact', m.contactDurationSeconds);
          K.set(S, oid, 'shape', m.shapeExponent);
        });
    }),
  );
}
function pitchEditor(c: Ctx): void {
  const bell = K.resolve(S, c.id, 'bell');
  if (!bell) return;
  const anchor = measure(bell).anchor;
  const pitch = K.resolve(S, c.id, 'pitch') || anchor;
  const hz = (st: number): number => anchor * 2 ** (st / 12);
  sliderRow(
    c,
    'Pitch',
    'pitch',
    (st) => noteName(hz(st)),
    [-12, 12, 0.1],
    12 * Math.log2(pitch / anchor),
    (st) => c.edit((oid) => K.set(S, oid, 'pitch', hz(st))),
  );
}
function ringEditor(c: Ctx): void {
  const bell = K.resolve(S, c.id, 'bell');
  if (!bell) return;
  const ring = K.resolve(S, c.id, 'ring') || measure(bell).ring;
  const toX = (s: number): number => (1000 * Math.log(s)) / Math.log(180);
  const fromX = (x: number): number => 180 ** (x / 1000);
  sliderRow(
    c,
    'Ring',
    'ring',
    (x) => `rings ${fmtS(fromX(x))}`,
    [0, 1000, 1],
    toX(ring),
    (x) => c.edit((oid) => K.set(S, oid, 'ring', fromX(x))),
  );
}
/** Length: exactly the forms the kind takes (exact, between, fill). The root's is in the header. */
function lengthEditor(c: Ctx): void {
  // the root's length is in the header; only a root score's form (exactly or fill) is chosen here
  if (c.isRoot && c.kind !== 'score') return;
  const forms = K.KIND[c.kind].lengths;
  const len = K.resolve(S, c.id, 'length');
  if (!len) return;
  const form = K.formOf(len);
  const body = el('div');
  const set = (v: Length): void => c.edit((oid) => K.set(S, oid, 'length', v));
  const LABEL: Record<LengthForm, string> = { exact: 'Exactly', between: 'Between', fill: 'Fill' };
  if (forms.length > 1)
    body.appendChild(
      seg(
        forms.map((f) => [LABEL[f], f] as const),
        form,
        (f) => {
          if (f === form) return;
          const cur: Range = len === 'fill' ? { min: 300, max: 300 } : len;
          set(
            f === 'fill'
              ? 'fill'
              : f === 'exact'
                ? { min: cur.min, max: cur.min }
                : { min: cur.min, max: Math.max(cur.max, cur.min * 2.5) },
          );
        },
      ),
    );
  const row = el('div', 'inline');
  if (len === 'fill')
    row.appendChild(
      el(
        'span',
        'hint',
        c.kind === 'score'
          ? 'Takes the time its place gives it: a piece, listed under Pieces.'
          : 'Takes whatever time is left.',
      ),
    );
  else if (form === 'exact') {
    // the root's own length is the header's
    if (!c.isRoot) row.appendChild(lenStepper(len.min, (v) => set({ min: v, max: v })));
    if (c.kind === 'score') row.appendChild(el('span', 'hint', 'Played whole: a practice, listed under Practices.'));
  } else {
    row.appendChild(lenStepper(len.min, (v) => set({ min: v, max: Math.max(v, len.max) }), 'Shortest'));
    row.appendChild(el('span', null, 'to'));
    row.appendChild(lenStepper(len.max, (v) => set({ min: Math.min(v, len.min), max: v }), 'Longest'));
    row.appendChild(el('span', 'hint', 'chosen by chance each time'));
  }
  body.appendChild(row);
  c.row('Length', ['length'], body);
}
/** Choices: the list one is chosen from each time. Texts are lines; images and sounds are files. */
function choicesEditor(c: Ctx): void {
  const list: readonly Choice[] = K.resolve(S, c.id, 'choices') ?? [];
  const setList = (next: Choice[]): void => c.edit((oid) => K.set(S, oid, 'choices', next));
  const without = (i: number): Choice[] => list.filter((_, j) => j !== i);
  const body = el('div');
  if (c.kind === 'text') {
    const t = el('textarea');
    t.value = list.filter((x): x is string => typeof x === 'string').join('\n');
    t.setAttribute('aria-label', 'Texts, one per line');
    t.addEventListener('change', () =>
      setList(
        t.value
          .split('\n')
          .map((x) => x.trim())
          .filter(Boolean),
      ),
    );
    body.appendChild(t);
  } else {
    const media = list.filter((x): x is Media => typeof x === 'object');
    if (c.kind === 'image') {
      const th = el('div', 'thumbs');
      media.forEach((m, i) => {
        const f = el('figure');
        f.append(
          thumb(m),
          removeButton(m, () => setList(without(i))),
        );
        th.appendChild(f);
      });
      body.appendChild(th);
    } else {
      const ul = el('ul', 'files');
      media.forEach((m, i) => {
        const li = el('li');
        li.append(
          el('span', null, m.name),
          el('span', 'hint', K.fmtLen(m.length ?? 0)),
          removeButton(m, () => setList(without(i))),
        );
        ul.appendChild(li);
      });
      if (!media.length) ul.appendChild(el('li', 'hint', 'No sounds yet. Add a recording from this device.'));
      body.appendChild(ul);
    }
    const read = c.kind === 'image' ? imageMedia : soundMedia;
    body.appendChild(
      fileButton(
        `Add ${K.KIND[c.kind].plural.toLowerCase()}`,
        c.kind === 'image' ? 'image/*,video/*' : 'audio/*',
        async (files) => {
          const added: Media[] = [];
          for (const file of files) {
            try {
              added.push(await read(file));
            } catch (err) {
              toast(`Could not read ${file.name}: ${reason(err)}.`);
            }
          }
          if (added.length) setList([...list, ...added]);
        },
      ),
    );
  }
  const d = c.row(K.KIND[c.kind].plural, ['choices'], body);
  const n = list.length;
  d.appendChild(
    el(
      'p',
      'hint',
      n > 1
        ? `One of these ${n} is chosen each time.`
        : c.kind === 'text'
          ? 'One per line. With several, one is chosen each time.'
          : 'With several, one is chosen each time.',
    ),
  );
}
function removeButton(m: Media, run: () => void): HTMLButtonElement {
  return iconButton('close', `Remove ${m.name || 'this'}`, run);
}
function fileButton(label: string, accept: string, onFiles: (files: File[]) => void): HTMLLabelElement {
  const lab = el('label', 'quiet', label);
  lab.style.display = 'inline-block';
  lab.style.marginTop = '8px';
  const inp = el('input');
  inp.type = 'file';
  inp.accept = accept;
  inp.multiple = true;
  inp.hidden = true;
  inp.addEventListener('change', () => {
    const f = [...(inp.files ?? [])];
    inp.value = '';
    if (f.length) onFiles(f);
  });
  lab.appendChild(inp);
  return lab;
}
/** The item a path names in a layout tree. */
function repeatEditor(c: Ctx): void {
  const rep = K.repeatOf(S, c.id);
  const set = (v: K.Repeat): void => c.edit((oid) => K.set(S, oid, 'repeat', v));
  const body = el('div', 'inline');
  // a count that steps (1× is no repeat, written as none), or as many as fit
  const n = typeof rep === 'number' ? rep : 1;
  if (rep !== 'all') {
    body.appendChild(
      stepper(el('span', 'count', `${n}×`), n > 1 ? () => set(n - 1 <= 1 ? null : n - 1) : null, () => set(n + 1), [
        'Fewer times',
        'More times',
      ]),
    );
  }
  const fit = el('label', 'switch');
  const box = el('input');
  box.type = 'checkbox';
  box.checked = rep === 'all';
  box.addEventListener('change', () => set(box.checked ? 'all' : null));
  fit.append(box, el('span', null, 'As many as fit'));
  body.appendChild(fit);
  // said as it will be: when the time it has holds fewer runs than asked, how many it does
  const laid = laidOut(c.path);
  const fits = laid ? runsFit(laid) : null;
  const times = (k: string): string => (k === '1' ? 'once' : k === '0' ? 'no times' : `${k} times`);
  const skip = laid ? skipped(laid) : false;
  const said = skip
    ? 'Doesn’t fit in the time it has: skipped'
    : rep === 'all'
      ? fits
        ? `As many as fit: ${times(fits.said)}`
        : 'As many times as fit'
      : n === 1
        ? 'Plays once'
        : fits && fits.most < n
          ? fits.most === 0
            ? `Set to ${n} times; none fit`
            : `Set to ${n} times; only ${times(fits.said)} fit${fits.said === '1' ? 's' : ''}`
          : `Plays ${n} times`;
  c.row('Repeat', ['repeat'], body, said);
}

/** An image choice, small: a picture's file (a video's first frame), or the scene drawn as it stands in the middle of a practice. */
function thumb(m: Media): HTMLElement {
  if (isDrawn(m)) {
    const cv = el('canvas');
    cv.width = 320;
    cv.height = 200;
    cv.setAttribute('role', 'img');
    cv.setAttribute('aria-label', m.name);
    const g = cv.getContext('2d');
    if (g) drawScene(g, sceneOf(m), { ...QUIET, progress: 0.4, W: 320, H: 200 });
    return cv;
  }
  const img = el('img');
  img.alt = m.name;
  // a video's thumbnail is its first frame
  void mediaSource(m).then(async ({ url, video }) => {
    img.src = video ? await firstFrame(url) : url;
  });
  return img;
}
