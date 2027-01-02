// The catalog sheet and the property sheet. The sheet is Based on, Name, then the kind's
// properties as the kind table lists them (one editor per property), then the actions.

import { exportSound, parsePatchFile } from '../bells/files.ts';
import { dynamic, fmtS, MALLET_LIST, nearestMallet, noteName } from '../bells/format.ts';
import * as B from '../bells/index.ts';
import { $, el, fail, fieldError, shown, slide, timeEl } from '../dom.ts';
import type { Patch } from '../engine/index.ts';
import { measure } from '../engine/index.ts';
import { iconButton } from '../icons.ts';
import { canWriteTags, writeTag } from '../native-ways.ts';
import { focusTitle, nameField, page, type Rename } from '../pages.ts';
import { pill } from '../pill.ts';
import type { Choice, Duration, Kind, Media, PropKey } from '../score/index.ts';
import * as K from '../score/index.ts';
import { circleAt, theme } from '../theme.ts';
import { practiceIds, renderList, type Section, sectionTitle } from './catalog.ts';
import { addFromCatalog, deleteAt, duplicateAt, open, restoreAll, saveAt } from './edit.ts';
import { firstFrame, imageMedia, mediaSource, soundMedia } from './media.ts';
import { moonPhase } from './moon.ts';
import { glyphEl, laidOut, layOut, runsFit, titleAt } from './notation.ts';
import { previewButton, soundButton } from './player.ts';
import { drawScene, isDrawn, QUIET, sceneOf } from './scene.ts';
import { baseOf, doc, doUndo, isDraft, keepBell, mutate, paintUndo, root, S } from './store.ts';
import { exportDefinition } from './transfer.ts';
import { render, sheetOpen, ui } from './ui.ts';

// ---------- the catalog ----------
const ORDER: readonly Kind[] = ['bell', 'silence', 'score', 'text', 'image', 'sound'];
/** Catalog prototypes by kind, built-ins before kept ones. */
function catalogIds(): string[][] {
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
const ADD_SECTIONS = ['bell', 'silence', 'piece', 'practice', 'breath', 'heart', 'text', 'image', 'sound'] as const;
export function renderCatalog(): void {
  const cat = $('catalog');
  slide(cat, ui.panel === 'catalog');
  if (ui.panel !== 'catalog') {
    $('csearch').value = '';
    ui.narrow = null;
    return;
  }
  const top = $('ctop');
  top.querySelector('.shead')?.remove();
  top.prepend(sheetHead(null, 'Add'));
  renderCatalogList();
  // section titles stick just under the title and search, whatever their height
  cat.style.setProperty('--csec-top', `${top.offsetHeight}px`);
}
/** The + sheet's list: every section (or the one it is narrowed to), filtered by the search box; a tap adds, a drag places. */
export function renderCatalogList(): void {
  renderChip();
  renderList($('clist'), {
    sections: ADD_SECTIONS,
    tap: (id) => addFromCatalog(id),
    query: $('csearch').value,
    exclude: lineage(root()),
    draggable: true,
    narrow: { to: ui.narrow, tap: narrowTo },
    plus: {
      bell: { title: 'A bell from a file', tap: () => importBell(addFromCatalog) },
      silence: { title: 'A new silence', tap: () => addFromCatalog('silence') },
      piece: { title: 'A new piece, here', tap: () => addFromCatalog('score:new-piece') },
      practice: { title: 'A new practice, here', tap: () => addFromCatalog('score:new-practice') },
      breath: { title: 'A new breath', tap: () => addFromCatalog('breath') },
      heart: { title: 'A new heart', tap: () => addFromCatalog('heart') },
      text: { title: 'Your own text', tap: () => addFromCatalog('text') },
      image: { title: 'Your own images', tap: () => addFromCatalog('image') },
      sound: { title: 'Your own sound', tap: () => addFromCatalog('sound') },
    },
  });
}
/** Narrow the + sheet to one section (null: all of them again). */
export function narrowTo(s: Section | null): void {
  ui.narrow = s;
  renderCatalogList();
  $('clist').scrollTop = 0;
  $('csearch').focus();
}
/** The section the search is narrowed to, as a chip in the field: × widens it again. */
function renderChip(): void {
  const top = $('ctop');
  top.querySelector('.cchip')?.remove();
  const s = ui.narrow;
  $('csearch').placeholder = s ? `Find in ${sectionTitle(s).toLowerCase()}` : 'Find by name or notes';
  if (!s) {
    $('csearch').style.paddingLeft = '';
    return;
  }
  const chip = el('span', 'cchip', sectionTitle(s));
  chip.appendChild(iconButton('close', 'Show everything', () => narrowTo(null), 'cchipx'));
  $('csearch').before(chip);
  // the text starts after the chip
  const pad = (): void => {
    $('csearch').style.paddingLeft = `${chip.offsetWidth + 14}px`;
  };
  pad();
  requestAnimationFrame(pad);
}
/** The Bells +: a bell file becomes a bell of yours, then `then` has it (the editor adds it; Home opens it). */
export function importBell(then: (id: string) => void): void {
  const f = el('input');
  f.type = 'file';
  f.accept = '.json,application/json';
  f.addEventListener('change', async () => {
    const file = f.files?.[0];
    if (!file) return;
    let p: Patch;
    try {
      p = parsePatchFile(await file.text());
    } catch (e) {
      fail(['import', file.name], e);
      return;
    }
    const id = mutate(
      () => keepBell(p, K.freeName(S, 'bell', p.bell.name || 'Bell')),
      `Imported ${p.bell.name || 'the bell'}.`,
    );
    if (id) then(id);
  });
  f.click();
}

export { addFromCatalog };

// ---------- the sheet ----------
/** Everything an editor needs: the object, how to change it, and where to put its row. */
interface Ctx {
  id: string;
  kind: Kind;
  path: number[];
  /** change the object (reached by path, so shared objects are never written) */
  edit: (fn: (id: string) => void, label?: string) => void;
  /** add a row: a label, the keys it shows (for its • and Restore), a body, a value */
  row: (label: string, keys: readonly PropKey[], body: HTMLElement | null, value?: string) => HTMLDivElement;
  /** where its rows go */
  into: HTMLElement;
  /** the changed dot for these keys (null when none is changed): a tap restores them */
  dot: (keys: readonly PropKey[]) => HTMLButtonElement | null;
}
/** One editor per property key; the kind table says which a kind's sheet shows, in what order. */
const EDITORS: Partial<Record<PropKey, (c: Ctx) => void>> = {
  force: forceEditor,
  contact: malletEditor,
  pitch: pitchEditor,
  ring: ringEditor,
  duration: durationEditor,
  choices: choicesEditor,
  repeat: repeatEditor,
  inhale: phaseEditor('inhale', 'Breathe in'),
  holdIn: phaseEditor('holdIn', 'Hold, full'),
  exhale: phaseEditor('exhale', 'Breathe out'),
  holdOut: phaseEditor('holdOut', 'Hold, empty'),
  voice: voiceEditor,
  // a heart's rate: 40 to 130 a minute; all the way down (39 on the slider, never stored) is 0, no
  // heartbeat, as the built-in No heartbeat is
  rate: (c) => {
    const v = K.resolve(S, c.id, 'rate') ?? 0;
    const text = (x: number): string => (x < 40 ? 'none' : `${x}/min`);
    sliderRow(c, 'Rate', 'rate', text, [39, 130, 1], v < 40 ? 39 : v, (x) =>
      c.edit((oid) => K.set(S, oid, 'rate', x < 40 ? 0 : x)),
    );
  },
  variability: (c) => {
    const v = K.resolve(S, c.id, 'variability') ?? 0;
    sliderRow(
      c,
      'Variability',
      'variability',
      (x) => (x ? `${x} ms` : 'none'),
      [0, 100, 1],
      v,
      (x) => c.edit((oid) => K.set(S, oid, 'variability', x)),
    );
  },
  coherence: (c) => {
    const v = K.resolve(S, c.id, 'coherence') ?? 0;
    sliderRow(
      c,
      'With the breath',
      'coherence',
      (x) => `${Math.round(x * 100)}%`,
      [0, 1, 0.05],
      v,
      // kept in twentieths, so the 0.05 steps leave no float noise in the store
      (x) => c.edit((oid) => K.set(S, oid, 'coherence', Math.round(x * 20) / 20)),
    );
  },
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
  const TITLE: Record<K.Voice, string> = { ocean: 'A swell, like the sea', person: 'A breath, far off' };
  body.querySelectorAll('button').forEach((b, i) => {
    const x = K.VOICES[i];
    if (x) b.title = TITLE[x];
  });
  c.row('Voice', ['voice'], body).classList.add('line');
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
/** The context an editor works in: the object at `path`, and where its rows go. */
/** A change to the thing at a path in the open score, through the one change pipeline. */
const editAt =
  (path: number[]): Ctx['edit'] =>
  (fn, label) => {
    mutate(() => fn(K.reach(S, root(), path)), label);
  };
function makeCtx(id: string, kind: Kind, path: number[], into: HTMLElement, edit: Ctx['edit']): Ctx {
  const own = () => K.obj(S, id).own;
  const c: Ctx = {
    id,
    kind,
    path,
    into,
    edit,
    row: (label, keys, body, value) => {
      const d = el('div', 'prop');
      if (value) d.title = value;
      const h = el('div', 'ph');
      h.appendChild(el('span', 'pl', label));
      const dot = changedDot(keys);
      if (dot) h.appendChild(dot);
      d.appendChild(h);
      if (body) d.appendChild(body);
      c.into.appendChild(d);
      return d;
    },
    dot: (keys) => changedDot(keys),
  };
  /** A changed property's dot: it says it changed, and a tap takes it back to how it was built. */
  function changedDot(keys: readonly PropKey[]): HTMLButtonElement | null {
    // a built-in is as built: what it sets is not a change
    if (S.builtin[c.id] || !keys.some((k) => Object.hasOwn(own(), k))) return null;
    const b = el('button', 'pdot');
    b.type = 'button';
    b.title = 'Changed. Tap to go back to how it came';
    b.setAttribute('aria-label', 'Back to how it came');
    b.addEventListener('click', () =>
      c.edit((oid) => {
        for (const k of keys) K.restore(S, oid, k);
      }),
    );
    return b;
  }
  return c;
}

/** The page's head: the open score laid out at its duration, then its sheet drawn there. */
export function renderHeader(): void {
  layOut();
  renderPage();
}

/**
 * The open score's sheet, drawn as the page's head: the header, its kin, its properties in one
 * wrapping row, and its notes. A part's sheet is the same, in the side panel.
 */
function renderPage(): void {
  const host = $('ehead');
  redrawPage(host, renderPage, () => {
    const kind = K.kindOf(S, root()) ?? 'score';
    const c = pageCtx(host);
    host.replaceChildren(pageTop(c));
    // what it is, right under its name
    notesLine(c);
    kinStrip(c);
    // a score's properties in one wrapping row, its notation under the head; anything else opened as
    // the page is its sheet's body, drawn here
    if (kind === 'score') {
      // a bell's details belong to a bell's page or sheet, not here
      B.detachBell();
      const props = el('div', 'sprops');
      host.appendChild(props);
      drawProps(c.id, [], props, c.edit);
    } else drawBody(c, host);
  });
}
/** The open thing's context, its rows drawn into `into`. */
export const pageCtx = (into: HTMLElement): Ctx =>
  makeCtx(root(), K.kindOf(S, root()) ?? 'score', [], into, editAt([]));
/**
 * A press under way, from the mouse button down to its click (a touch's too, as the browser says it),
 * and the pages to draw once it is over. A press first ends the typing elsewhere, and what was typed
 * draws the page again: drawn at once, the button pressed would be gone before its click.
 */
let pressing = false;
const afterPress = new Set<() => void>();
function pressOver(): void {
  if (!pressing) return;
  pressing = false;
  const pages = [...afterPress];
  afterPress.clear();
  for (const again of pages) if (doc.root && K.get(S, doc.root)) again();
}
window.addEventListener(
  'mousedown',
  (e) => {
    pressOver();
    pressing = e.button === 0;
  },
  true,
);
// the click comes right after the button is up
for (const over of ['mouseup', 'contextmenu']) window.addEventListener(over, () => setTimeout(pressOver), true);
// the window left mid-press (not captured: a field's own blur is the press beginning, not its end)
window.addEventListener('blur', () => setTimeout(pressOver));

/** Empty a page's host and draw it again (`draw`): what is being typed in it, and the button pressed in it, are kept. */
export function redrawPage(host: HTMLElement, again: () => void, draw: () => void): void {
  if (pressing) {
    afterPress.add(again);
    return;
  }
  // not while something in it is being typed in: it is drawn again once that is done
  const typing = document.activeElement;
  if ((typing instanceof HTMLInputElement || typing instanceof HTMLTextAreaElement) && host.contains(typing)) {
    if (!typing.dataset['redraw']) {
      typing.dataset['redraw'] = '1';
      typing.addEventListener('blur', () => requestAnimationFrame(() => doc.root && again()), { once: true });
    }
    return;
  }
  // a button pressed in it keeps the focus across the redraw (− and + pressed again and again)
  const was = document.activeElement;
  const pressed =
    was instanceof HTMLButtonElement && host.contains(was) ? (was.getAttribute('aria-label') ?? was.textContent) : null;
  // its title keeps it too, and takes it when the page is first drawn (pages.ts looked for it before there was one)
  const titled = !pressed && (!host.querySelector('.head') || (host.contains(was) && !!was?.closest('.head h2')));
  host.replaceChildren();
  draw();
  if (titled) focusTitle(host);
  if (pressed)
    [...host.querySelectorAll<HTMLButtonElement>('button')]
      .find((b) => (b.getAttribute('aria-label') ?? b.textContent) === pressed)
      ?.focus();
}

export function renderSheet(): void {
  const sh = $('sheet');
  slide(sh, sheetOpen());
  const path = ui.sel;
  if (!sheetOpen() || !path) {
    B.detachBell();
    return;
  }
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
  const c = makeCtx(id, kind, path, sh, editAt(path));
  // the header is its identity: glyph, name, and what it can do; under it, its kin
  sh.appendChild(sheetTop(c));
  // what it is, right under its name; then its kin, and its properties one line each
  notesLine(c);
  kinStrip(c);
  drawBody(c, sh);
  // across, its inner edge drags to make it wider (a double-click toggles wide), to study a bell
  sh.appendChild(widener());
  sh.scrollTop = scroll;
}

/** A thing's body, under its head: its properties, then a bell's details (shape, pictures, partials, recording); in a sheet, or as the page. */
function drawBody(c: Ctx, into: HTMLElement): void {
  drawProps(c.id, c.path, into, c.edit);
  if (c.kind === 'bell')
    B.attachBell(into, K.patchOf(S, c.id), K.basePatchOf(S, c.id), (p) =>
      mutate(() => K.applyPatch(S, K.reach(S, root(), c.path), p)),
    );
  else B.detachBell();
}
/**
 * A thing's properties, one row each in its kind's order, as its sheet draws them; `edit` changes
 * it (the guide draws a specimen with this, so it shows what the sheet does).
 */
export function drawProps(id: string, path: number[], into: HTMLElement, edit: Ctx['edit']): void {
  const kind = K.kindOf(S, id);
  if (!kind) return;
  const c = makeCtx(id, kind, path, into, edit);
  for (const key of K.KIND[kind].sheet) EDITORS[key]?.(c);
}

/** Rename it (yours) or name it here (a part). */
function renameOf(c: Ctx, yours: boolean): Rename {
  return {
    kept: K.obj(S, c.id).own.name ?? '',
    byDefault: titleAt(c.id, c.path),
    hint: yours ? 'Its name: type to rename it' : 'Its name here: type to name it',
    keep: (v) =>
      c.edit((oid) => {
        if (yours) {
          const err = K.nameError(S, c.kind, v, oid);
          if (err) throw new Error(err);
        }
        if (v) K.set(S, oid, 'name', v);
        else K.restore(S, oid, 'name');
      }),
  };
}

/**
 * The open score's head, the page's: Back, its name (a field that renames it; a draft's is the name of what
 * it is a draft of), its changed dot, then Undo, More (…) and Play.
 */
function pageTop(c: Ctx): HTMLElement {
  // Undo, always at hand on the page: what it would undo in its title, greyed when nothing
  const undo = iconButton('undo', 'Undo', doUndo);
  paintUndo(undo);
  const top = page('editor', {
    title: shownName(c.id),
    label: 'Practice editor',
    ...(isDraft(c.id) ? {} : { rename: renameOf(c, !!S.user[c.id]?.catalog) }),
    changed: changedSaid(c.id),
    acts: [undo],
    column: '100%',
  });
  const sound = soundButton(c.id);
  if (c.kind === 'bell') sound.title = sound.ariaLabel = `${sound.title} (Space)`;
  top.head.append(moreOf(c, top.name), sound);
  return top.head;
}

/**
 * A part's sheet's header: its glyph, its name, its changed dot, then More (…), Play and Close.
 */
function sheetTop(c: Ctx): HTMLElement {
  const head = el('div', 'shead');
  head.appendChild(glyphEl(c.id));
  const draft = isDraft(c.id);
  const yours = !!S.user[c.id]?.catalog;
  const r = renameOf(c, yours);
  const name = draft ? el('h3', 'sname', shownName(c.id)) : nameField(r);
  head.appendChild(name);
  const dot = nameDot(c.id);
  if (dot) head.appendChild(dot);
  head.appendChild(el('span', 'spacer'));
  head.appendChild(moreOf(c, name));
  // a part's sound is previewed; a bell is struck, and Space strikes it here
  const sound = c.kind !== 'bell' ? previewButton(c.id) : soundButton(c.id);
  if (c.kind === 'bell') sound.title = sound.ariaLabel = `${sound.title} (Space)`;
  head.appendChild(sound);
  head.append(
    iconButton('close', 'Close', () => {
      // closed, nothing is left looking chosen
      ui.panel = 'none';
      ui.sel = null;
      render();
    }),
  );
  return head;
}
/** More (…) for a thing: what else can be done to it now. `name` is where its name is shown (a draft asks there for the name to keep it under). */
export function moreOf(c: Ctx, name: HTMLElement): HTMLElement {
  const draft = isDraft(c.id);
  const yours = !!S.user[c.id]?.catalog;
  const modified = K.restorable(S, c.id);
  const base = K.obj(S, c.id).proto;
  const restorable = draft ? modified : !!base && !S.builtin[c.id] && K.restorable(S, c.id);
  // a practice's own page can put its link on a tag
  const listed = baseOf(c.id);
  const tagged = canWriteTags && c.path.length === 0 && practiceIds().includes(listed);
  const items: MenuItem[] = [
    ...(tagged
      ? [
          {
            label: 'Write to NFC tag',
            title: 'A tag that starts it when a phone touches it',
            can: true,
            run: () => void writeTag(listed, shownName(c.id), !!S.user[listed]),
          },
        ]
      : []),
    {
      // a draft asks for the name to keep it under; anything else is kept under the name in its field
      label: draft ? 'Save as your own…' : 'Save as your own',
      title: (draft ? modified : !yours)
        ? 'Save it as one of yours, under a name'
        : draft
          ? 'Nothing is changed yet, so there is nothing new to save'
          : 'It is already one of yours',
      can: draft ? modified : !yours,
      run: () => {
        if (draft) return askName(name, c.path, K.freeName(S, c.kind, shownName(c.id)));
        const want = K.obj(S, c.id).own.name?.trim() || K.displayName(S, c.id);
        saveAt(c.path, K.nameError(S, c.kind, want) ? K.freeName(S, c.kind, want) : want);
      },
    },
    {
      label: 'Restore',
      title: restorable
        ? `Back to how ${base ? K.displayName(S, base) : 'it'} came`
        : 'Nothing is changed, so there is nothing to restore',
      can: restorable,
      run: () => restoreAll(c.path),
    },
    {
      label: 'Duplicate',
      title: draft ? 'Save it as your own first, then it can be copied' : 'A copy of it, beside it',
      can: !draft,
      run: () => duplicateAt(c.path),
    },
    {
      label: `Export this ${c.kind === 'score' ? (K.isPiece(S, c.id) ? 'piece' : 'practice') : c.kind}`,
      title: S.user[c.id]
        ? 'It, and what it uses, as a file to import anywhere'
        : 'It is built in: every Bell & Silence already has it',
      // a built-in is in every Bell & Silence: there is nothing of it to carry
      can: !!S.user[c.id],
      run: () => exportDefinition(c.id),
    },
    ...(c.kind === 'bell'
      ? [
          {
            label: 'Export sound',
            title: 'One strike, ringing out to silence, as a WAV file (its options in File)',
            can: true,
            run: () => void exportSound(),
          },
        ]
      : []),
    {
      label: 'Delete',
      title: draft
        ? 'It is built in and cannot be deleted. Restore takes your changes back'
        : `Delete ${K.displayName(S, c.id)}`,
      can: !draft,
      run: () => deleteAt(c.path),
      danger: true,
    },
  ];
  // what cannot act on this thing is left out: a greyed row has nowhere on a phone to say why
  const can = items.filter((it) => it.can);
  const menu = moreMenu(can);
  if (!can.length) menu.style.visibility = 'hidden';
  return menu;
}

/** An open score's name as it is shown: a draft's is the name of what it is a draft of. */
export const shownName = (id: string): string => K.resolve(S, baseOf(id), 'name') || K.displayName(S, id);
/**
 * The dot by an open score's name: changed from what it is based on (Restore undoes it), as on its
 * properties. A name you gave it is not a change; one of yours is its own base, so it has none.
 */
export function changedSaid(id: string): string | null {
  const draft = isDraft(id);
  if (!K.restorable(S, id) || !(draft || (!S.builtin[id] && !S.user[id]?.catalog))) return null;
  return draft
    ? `Changed from ${shownName(id)}; not saved yet`
    : `Changed from ${K.displayName(S, K.basedOn(S, id) ?? id)}`;
}
function nameDot(id: string): HTMLElement | null {
  const said = changedSaid(id);
  if (said === null) return null;
  const dot = el('span', 'dirty');
  dot.title = said;
  return dot;
}
/** A menu item: what it says, what it does, and whether it can be done now. */
export interface MenuItem {
  label: string;
  title: string;
  can: boolean;
  run: () => void;
  /** it cannot be undone by Restore (Undo still can): drawn in red */
  danger?: boolean;
  /** one of several, the one it is now: marked ✓ */
  current?: boolean;
  /** on or off, by itself (not one of several): marked ✓ when on */
  checked?: boolean;
  /** its glyph (an icons.ts svg), before its label */
  icon?: string;
}
/**
 * A button and the menu it opens under it; Esc or a tap outside closes it. More (…) by default; the
 * same menu chooses one of several (▾, with the current one marked).
 */
export function moreMenu(items: readonly MenuItem[], icon: 'more' | 'choose' = 'more', word = 'More'): HTMLElement {
  const wrap = el('div', 'emore');
  const btn = iconButton(icon, word, () => showMenu(!!menu.hidden));
  btn.setAttribute('aria-haspopup', 'menu');
  btn.setAttribute('aria-expanded', 'false');
  const menu = el('div', 'menu');
  menu.setAttribute('role', 'menu');
  menu.hidden = true;
  const enabled = (): HTMLButtonElement[] => [...menu.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
  const showMenu = (on: boolean): void => {
    menu.hidden = !on;
    btn.setAttribute('aria-expanded', String(on));
    if (on) enabled()[0]?.focus();
  };
  for (const it of items) {
    const b = el('button', it.danger ? 'danger' : null, it.label);
    b.type = 'button';
    if (it.icon) {
      const g = el('span', 'micon');
      g.innerHTML = it.icon;
      b.prepend(g);
    }
    const mark = it.current ?? it.checked;
    b.setAttribute(
      'role',
      it.current !== undefined ? 'menuitemradio' : it.checked !== undefined ? 'menuitemcheckbox' : 'menuitem',
    );
    if (mark !== undefined) b.setAttribute('aria-checked', String(mark));
    b.title = it.title;
    b.disabled = !it.can;
    b.addEventListener('click', () => {
      showMenu(false);
      it.run();
    });
    menu.appendChild(b);
  }
  // keys work from the … as well as in the menu (when nothing in it can be done, the … keeps the focus)
  wrap.addEventListener('keydown', (e) => {
    if (menu.hidden) return;
    const all = enabled();
    const at = all.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      all[(at + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length]?.focus();
    } else if (e.key === 'Escape' || e.key === 'Tab') {
      e.stopPropagation();
      showMenu(false);
      btn.focus();
    }
  });
  closeOutside();
  wrap.append(btn, menu);
  return wrap;
}
let outsideBound = false;
/** One listener for every menu: a press outside an open menu closes it, and does nothing else: its click never
 *  reaches what stands under it (beside Home's menu that was a practice, which opened). */
function closeOutside(): void {
  if (outsideBound) return;
  outsideBound = true;
  let closing = false;
  document.addEventListener(
    'click',
    (e) => {
      // a click of the keyboard (detail 0) is no press beside the menu
      if (!closing || e.detail === 0) return;
      closing = false;
      e.preventDefault();
      e.stopPropagation();
    },
    { capture: true },
  );
  document.addEventListener('pointerdown', (e) => {
    closing = false; // a press that scrolled had no click
    for (const m of document.querySelectorAll<HTMLElement>('.emore .menu:not([hidden])')) {
      const w = m.parentElement;
      if (w && !(e.target instanceof Node && w.contains(e.target))) {
        closing = true;
        m.hidden = true;
        w.querySelector('[aria-expanded]')?.setAttribute('aria-expanded', 'false');
      }
    }
  });
}
/**
 * Naming it to keep it: its name becomes a field (the first free name, chosen) with ✓ beside it;
 * Enter or ✓ keeps it under that name, Esc or leaving the field does not.
 */
function askName(nameEl: HTMLElement, path: number[], suggested: string): void {
  const inp = el('input', 'namefield');
  inp.type = 'text';
  inp.value = suggested;
  inp.setAttribute('aria-label', 'Name to keep it under');
  const fit = (): void => {
    inp.style.width = `${Math.max(4, inp.value.length + 1)}ch`;
  };
  fit();
  const ok = iconButton('check', 'Save it under this name', () => stop(true), 'iconbtn namecheck');
  // keep the field's focus: this press keeps it
  ok.addEventListener('pointerdown', (e) => e.preventDefault());
  let done = false;
  const stop = (save: boolean): void => {
    if (done) return;
    done = true;
    inp.remove();
    ok.remove();
    nameEl.hidden = false;
    if (save) saveAt(path, inp.value);
  };
  inp.addEventListener('input', fit);
  inp.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') stop(true);
    if (e.key === 'Escape') {
      e.stopPropagation();
      stop(false);
    }
  });
  inp.addEventListener('blur', () => stop(false));
  nameEl.hidden = true;
  nameEl.after(inp, ok);
  inp.focus();
  inp.select();
}

/**
 * Its kin: the other things of its kind in the catalog, what it is based on first and marked. A tap
 * makes it that one, as built (its own changes go, with Undo). The open score shows kin only when
 * it is yours; a draft is a draft of one built-in.
 */
/** Each Based on label's own id (the page's and a panel's can show at once). */
let kinLabels = 0;
function kinStrip(c: Ctx): void {
  // a draft is a draft of one built-in: it has no kin of its own
  if (isDraft(c.id)) return;
  const base = K.basedOn(S, c.id);
  const piece = c.kind === 'score' ? K.isPiece(S, c.id) : null;
  const skip = lineage(root());
  const kin = catalogIds()
    .flat()
    .filter(
      (p) =>
        K.kindOf(S, p) === c.kind &&
        p !== c.id &&
        (piece === null || K.isPiece(S, p) === piece) &&
        (p === base || !skip.has(p)),
    );
  if (kin.length < 2 && kin[0] === base) return;
  // in the catalog's order, always: the one it is based on is marked, never moved
  const strip = el('div', 'kin');
  strip.setAttribute('role', 'group');
  const label = el('span', 'kinlabel', 'Based on');
  label.id = `kin-${++kinLabels}`;
  strip.setAttribute('aria-labelledby', label.id);
  strip.appendChild(label);
  for (const p of kin) {
    const b = el('button', 'kchip');
    b.type = 'button';
    const on = p === base;
    b.setAttribute('aria-pressed', String(on));
    const name = K.displayName(S, p);
    const bell = c.kind === 'bell';
    b.title = bell
      ? on
        ? `Based on ${name}. Tap to hear it.`
        : `Tap to make it ${name}; hold to hear it first`
      : on
        ? `Based on ${name}`
        : `Make it ${name}`;
    const first = c.kind === 'image' ? (K.resolve(S, p, 'choices') ?? [])[0] : undefined;
    if (first && typeof first === 'object') b.appendChild(thumb(first));
    b.appendChild(el('span', null, name));
    // a bell is heard: held, a sibling rings as it is, and nothing changes
    let held = false;
    if (bell)
      holdToHear(b, () => {
        held = true;
        B.hearBell(K.patchOf(S, p));
      });
    b.addEventListener('click', () => {
      if (held) {
        held = false;
        return;
      }
      if (!on) c.edit((oid) => K.rebase(S, oid, p), `This part now rings ${name}.`);
      // a bell, switched to (or tapped as it is), rings
      if (bell) {
        const id = K.at(S, root(), c.path);
        if (id) B.strikeBell(K.patchOf(S, id));
      }
    });
    strip.appendChild(b);
  }
  c.into.appendChild(strip);
  // based on one of yours: open it, or delete it (what is based on it keeps a copy)
  if (base && S.user[base]) {
    const links = el('div', 'links');
    if (c.kind === 'score') {
      const b = el('button', 'quiet', `Open ${K.displayName(S, base)}`);
      b.type = 'button';
      b.title = 'Open your own itself; everything based on it changes with it';
      b.addEventListener('click', () => open(base));
      links.appendChild(b);
    }
    const rm = el('button', 'quiet', `Delete ${K.displayName(S, base)}`);
    rm.type = 'button';
    rm.title = 'Delete your own; what is based on it keeps a copy of it';
    rm.addEventListener('click', () =>
      mutate(() => K.removeFromCatalog(S, base), `Deleted ${K.displayName(S, base)}.`),
    );
    links.appendChild(rm);
    c.into.appendChild(links);
  }
}

/** Press and hold `b` for `then` (a tap stays a tap). */
const HOLD_MS = 350;
function holdToHear(b: HTMLElement, then: () => void): void {
  let t = 0;
  const stop = (): void => window.clearTimeout(t);
  b.addEventListener('pointerdown', () => {
    stop();
    t = window.setTimeout(then, HOLD_MS);
  });
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, stop);
  // a long press on a touch screen is ours, not the browser's menu
  b.addEventListener('contextmenu', (e) => e.preventDefault());
}

/** Its notes: a quiet line under its properties, written in place. */
function notesLine(c: Ctx): void {
  const inp = notesField(
    K.resolve(S, c.id, 'notes') ?? '',
    'What it is, and how to use it; the first line shows in the lists',
    (v) =>
      c.edit((oid) => {
        if (v) K.set(S, oid, 'notes', v);
        else K.restore(S, oid, 'notes');
      }),
  );
  const d = el('div', 'notesline');
  d.appendChild(inp);
  const dot = c.dot(['notes']);
  if (dot) d.appendChild(dot);
  c.into.appendChild(d);
}

// the page closing, or the app left, while notes are being written: they are saved as when a field is left
const leaving = (): void => {
  const a = document.activeElement;
  if (a instanceof HTMLTextAreaElement && a.classList.contains('snotes')) a.dispatchEvent(new Event('change'));
};
window.addEventListener('pagehide', leaving);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') leaving();
});
/** How long a pause in writing is, before notes kept `asWritten` are saved. */
const PAUSE_MS = 500;
/**
 * Notes, as a field: words about a thing, written where it is shown. It wraps and grows as it is
 * written (nothing scrolls off the side), and Enter is a new line. Saved (trimmed) when it is left. With
 * `asWritten`, at each pause too: for a store too slow to trust to a page that is closing (a session's).
 */
export function notesField(
  value: string,
  title: string,
  save: (v: string) => void,
  asWritten = false,
): HTMLTextAreaElement {
  const inp = el('textarea', 'snotes');
  inp.rows = 1;
  const grow = (): void => {
    inp.style.height = 'auto';
    inp.style.height = `${inp.scrollHeight}px`;
    more();
  };
  // held to fewer lines than it has (the editor's head): say that there is more below
  const more = (): void => {
    inp.classList.toggle('runson', inp.scrollTop + inp.clientHeight < inp.scrollHeight - 2);
  };
  inp.addEventListener('scroll', more);
  // left, it is held again from its first line
  inp.addEventListener('blur', () => {
    inp.scrollTop = 0;
  });
  inp.addEventListener('input', grow);
  requestAnimationFrame(grow);
  // its width changed (the layout turned while it was typed in): its height follows, not the old one;
  // its height alone (held, or let out to be written in): only whether there is more below
  let wide = 0;
  new ResizeObserver(() => {
    if (inp.clientWidth !== wide) {
      wide = inp.clientWidth;
      grow();
    } else more();
  }).observe(inp);
  inp.value = value;
  inp.placeholder = 'Notes';
  inp.setAttribute('aria-label', 'Notes');
  inp.title = title;
  let kept = value.trim();
  let pause = 0;
  const keep = (): void => {
    clearTimeout(pause);
    const now = inp.value.trim();
    if (now === kept) return;
    kept = now;
    save(now);
  };
  inp.addEventListener('change', keep);
  if (asWritten)
    inp.addEventListener('input', () => {
      clearTimeout(pause);
      pause = window.setTimeout(keep, PAUSE_MS);
    });
  return inp;
}
/** The sheet's inner edge, across: drag it to make the sheet wider or narrower; a double-click toggles wide. */
const SHEET_W = '--sheet-w';
function widener(): HTMLElement {
  const g = el('div', 'widen');
  g.title = 'Drag to make it wider; double-click for wide';
  g.setAttribute('aria-hidden', 'true');
  const setW = (px: number | null): void => {
    const html = document.documentElement;
    if (px == null) html.style.removeProperty(SHEET_W);
    else html.style.setProperty(SHEET_W, `${Math.round(Math.min(window.innerWidth * 0.85, Math.max(320, px)))}px`);
  };
  g.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    g.setPointerCapture(e.pointerId);
    document.body.classList.add('widening');
    const move = (m: PointerEvent): void => setW(window.innerWidth - m.clientX);
    const up = (): void => {
      g.removeEventListener('pointermove', move);
      document.body.classList.remove('widening');
    };
    g.addEventListener('pointermove', move);
    g.addEventListener('pointerup', up, { once: true });
    g.addEventListener('pointercancel', up, { once: true });
  });
  g.addEventListener('dblclick', () => {
    const wide = document.documentElement.style.getPropertyValue(SHEET_W);
    setW(wide ? null : window.innerWidth * 0.7);
  });
  return g;
}
// ---------- small controls ----------
function seg<T extends string>(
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
/** The step for a duration: five seconds under a minute, minutes under ten, five minutes under an hour, then a quarter hour. */
function durationStep(v: number, up: boolean): number {
  const step = (x: number): number => (x < 60 ? 5 : x < 600 ? 60 : x < 3600 ? 300 : 900);
  // stepping down from a boundary uses the smaller step
  return step(up ? v : Math.max(0, v - 1));
}
/** − value +: the one stepper, for lengths and repeat counts; `down` is null at the bottom. */
function stepper(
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
/**
 * A pill's ∞: fill, the room that is left (a duration's or a repeat's), at its top end. Pressed, it
 * says what it is and how to leave it; leaving keeps what is shown now, as a time or a count.
 */
function fillSegment(box: HTMLElement, on: boolean, said: string, leave: string, toggle: () => void): void {
  const b = el('button', 'infinity', '∞');
  b.type = 'button';
  b.title = on ? `${said} (tap for ${leave})` : said;
  b.setAttribute('aria-pressed', String(on));
  b.addEventListener('click', toggle);
  box.appendChild(b);
}
/**
 * A property as one pill (pill.ts); a faint tick marks where it was built, once it is changed; its
 * dot (changed) sits after it.
 */
function pillRow(
  c: Ctx,
  label: string,
  keys: readonly PropKey[],
  text: (x: number) => string,
  range: readonly [number, number, number],
  x0: number,
  built: number | null,
  commit: (x: number) => void,
): void {
  const row = el('div', 'prop pillrow');
  const dot = c.dot(keys);
  const mark = dot && built != null ? { at: built, title: `As built: ${text(built)}` } : undefined;
  const p = pill({ label, range, value: x0, text, change: commit, ...(mark ? { mark } : {}) });
  row.appendChild(p.el);
  if (dot) row.appendChild(dot);
  c.into.appendChild(row);
}
/** One property's value as built: what it would be without this object's own change. */
function builtValue<K2 extends PropKey>(c: Ctx, key: K2): K.Props[K2] | undefined {
  // a built-in is its own as built
  const proto = S.builtin[c.id] ? c.id : K.obj(S, c.id).proto;
  return proto ? (K.resolve(S, proto, key) as K.Props[K2] | undefined) : undefined;
}
/** A slider property as a pill: its key, its words, its range. */
function sliderRow(
  c: Ctx,
  label: string,
  key: PropKey,
  text: (x: number) => string,
  range: readonly [number, number, number],
  x0: number,
  commit: (x: number) => void,
  built: number | null = null,
): void {
  const b = built ?? builtValue(c, key);
  pillRow(c, label, [key], text, range, x0, typeof b === 'number' ? b : null, commit);
}

// ---------- property editors ----------
const isImpulse = (c: Ctx): boolean => K.resolve(S, c.id, 'bell')?.semantics.kind === 'impulse-response';
function forceEditor(c: Ctx): void {
  if (!isImpulse(c)) return;
  sliderRow(c, 'Force', 'force', dynamic, [-30, 6, 0.5], K.resolve(S, c.id, 'force') ?? 0, (v) =>
    c.edit((oid) => K.set(S, oid, 'force', v)),
  );
}
/** The mallet: one pill from the softest to the hardest; contact and shape change together. */
function malletEditor(c: Ctx): void {
  if (!isImpulse(c)) return;
  const at = (contact: number): number => MALLET_LIST.indexOf(nearestMallet(contact));
  const built = builtValue(c, 'contact');
  pillRow(
    c,
    'Mallet',
    ['contact', 'shape'],
    (i) => MALLET_LIST[Math.round(i)]?.label.toLowerCase() ?? '',
    [0, MALLET_LIST.length - 1, 1],
    at(K.resolve(S, c.id, 'contact') ?? 0),
    typeof built === 'number' ? at(built) : null,
    (i) => {
      const m = MALLET_LIST[Math.round(i)];
      if (m)
        c.edit((oid) => {
          K.set(S, oid, 'contact', m.contactDurationSeconds);
          K.set(S, oid, 'shape', m.shapeExponent);
        });
    },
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
    12 * Math.log2((builtValue(c, 'pitch') || anchor) / anchor),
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
    toX(builtValue(c, 'ring') || measure(bell).ring),
  );
}
/**
 * Duration: one pill, typed in its own notation (20m, 5–10m, fill), with − and + stepping it (a
 * range moves whole). While it is typed in, what this kind takes is said under it.
 */
export function durationEditor(c: Ctx): void {
  const len = K.resolve(S, c.id, 'duration');
  if (!len) return;
  const set = (v: Duration): void => c.edit((oid) => K.set(S, oid, 'duration', v));
  // a score that holds nothing to stretch is as long as what it holds: that is shown, not set
  if (c.kind === 'score' && len !== 'fill' && !K.isElastic(S, c.id)) {
    c.row('Duration', ['duration'], timeEl('span', 'lenfixed', K.fmtRange(K.range(S, c.id)))).classList.add('line');
    return;
  }
  // fill → a time starts from the time it is laid out at (none: nothing lays it out, a piece opened alone)
  const laid = laidOut(c.path)?.len ?? null;
  c.row('Duration', ['duration'], durationPill(c.kind, len, set, laid)).classList.add('line');
}
/**
 * The Duration pill: − value ▾ + ∞, as Repeat's is. The value is typed in its one notation (20m,
 * 5–10m, fill or ∞); ▾ chooses the form of a time, each with the value it would become; − and +
 * step it (a range moves whole); ∞ is fill, showing what it fills now, as Repeat's shows the count
 * that fits. `laid` is the time it is laid out at (null: nothing lays it out), where leaving fill
 * starts.
 */
function durationPill(kind: Kind, len: Duration, set: (v: Duration) => void, laid: number | null): HTMLElement {
  const hint = K.durationHint(kind);
  const inp = el('input', 'durin');
  inp.type = 'text';
  // fill shows what it fills now, as a time; '…' when nothing lays it out
  // a silence with less than it asks for says what it has, out of that (as Repeat's count does)
  const short = kind === 'silence' && len !== 'fill' && laid != null && laid < len.max - 0.5;
  const asShown =
    len === 'fill'
      ? laid == null
        ? '…'
        : K.fmtSeconds(Math.round(laid))
      : short && len.min === len.max
        ? `${K.fmtSeconds(Math.round(laid))} of ${K.fmtDuration(len)}`
        : K.fmtDuration(len);
  inp.value = asShown;
  inp.setAttribute('aria-label', 'Duration');
  inp.title = short ? `The practice is short, so its silences shorten: this one is set to ${K.fmtDuration(len)}` : hint;
  // as wide as its text, so ▾ is beside it; the pill keeps a steady width round it (.durvalue)
  const fit = (): void => {
    inp.style.width = `${inp.value.length + 1}ch`;
  };
  fit();
  inp.addEventListener('input', fit);
  inp.addEventListener('focus', () => {
    // typed in, what was asked for: ∞ for fill
    inp.value = len === 'fill' ? '∞' : K.fmtDuration(len);
    fit();
    inp.select();
  });
  inp.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') inp.blur();
  });
  inp.addEventListener('change', () => {
    const v = K.parseDuration(inp.value);
    if (!v || !K.takesDuration(kind, v) || (v !== 'fill' && v.max <= 0)) {
      const typed = inp.value.trim();
      inp.value = asShown;
      fieldError(inp, `${typed ? `“${typed}” is not a duration. ` : ''}Type one such as ${hint}.`);
      return;
    }
    if (v !== 'fill' && v.max > K.MAX_TYPED_SECONDS) {
      inp.value = asShown;
      fieldError(inp, 'That is too long: a duration can be at most 24h, a whole day.');
      return;
    }
    set(v);
  });
  // with no time laid out (alone, or forever), a sitting's
  const from =
    len === 'fill'
      ? laid != null && Number.isFinite(laid)
        ? Math.max(60, Math.round(laid / 60) * 60)
        : 20 * 60
      : len.min;
  const FORM: Record<Exclude<K.DurationForm, 'fill'>, () => { label: string; v: Duration; now: boolean }> = {
    exact: () => ({
      label: `Exactly ${K.fmtSeconds(from)}`,
      v: { min: from, max: from },
      now: len !== 'fill' && len.min === len.max,
    }),
    between: () => {
      const v = len !== 'fill' && len.min < len.max ? len : { min: from, max: from + durationStep(from, true) };
      return { label: `Between ${K.fmtRange(v)}`, v, now: len !== 'fill' && len.min < len.max };
    },
  };
  // ▾ is the forms of a time; fill is the ∞
  const forms = K.KIND[kind].durations
    .filter((f) => f !== 'fill')
    .map((f) => FORM[f as Exclude<K.DurationForm, 'fill'>]());
  const choose = moreMenu(
    forms.map((f) => ({ label: f.label, title: f.label, can: true, current: f.now, run: () => set(f.v) })),
    'choose',
    K.durationForms(kind),
  );
  choose.classList.add('durforms');
  // shown as times are, with small quiet unit letters; typed in, the plain text
  const field = el('span', 'durfield');
  field.append(inp, timeEl('span', 'durshow', inp.value));
  const value = el('span', 'durvalue');
  value.append(field, choose);
  // with ∞, − and + leave it for a time, a step shorter or longer than it fills now
  const at = len === 'fill' ? { min: from, max: from } : len;
  const width = at.max - at.min;
  const down = at.min - durationStep(at.min, false);
  const box = stepper(
    value,
    down >= 5 ? () => set({ min: down, max: down + width }) : null,
    () => {
      const up = at.min + durationStep(at.min, true);
      set({ min: up, max: up + width });
    },
    ['Shorter', 'Longer'],
  );
  if (K.KIND[kind].durations.includes('fill'))
    fillSegment(box, len === 'fill', K.fillSaid(kind), 'a time', () =>
      set(len === 'fill' ? { min: from, max: from } : 'fill'),
    );
  return box;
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
          el('span', 'hint', K.fmtSeconds(m.duration ?? 0)),
          removeButton(m, () => setList(without(i))),
        );
        ul.appendChild(li);
      });
      if (!media.length) ul.appendChild(el('li', 'hint', 'No sounds yet.'));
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
              fail(['read', file.name], err);
            }
          }
          if (added.length) setList([...list, ...added]);
        },
      ),
    );
  }
  const n = list.length;
  c.row(
    K.KIND[c.kind].plural,
    ['choices'],
    body,
    n > 1
      ? `One of these ${n} is chosen each time.`
      : c.kind === 'text'
        ? 'One per line. With several, one is chosen each time.'
        : 'With several, one is chosen each time.',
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
  // said as it will be: when the time it has holds fewer runs than asked, how many it does
  const laid = laidOut(c.path);
  const fits = laid ? runsFit(laid) : null;
  const n = typeof rep === 'number' ? rep : 1;
  // only a count asked for can fall short; no repeat plays once
  const short = typeof rep === 'number' && !!fits && fits.most < n;
  const count = rep === 'fill' ? `${fits?.said ?? '…'}×` : short ? `${fits.said} of ${n}×` : `${n}×`;
  const times = (k: string): string => (k === '1' ? 'once' : k === '0' ? 'no times' : `${k} times`);
  const said =
    rep === 'fill'
      ? `As many as fit${fits ? `: ${times(fits.said)}` : ''}`
      : n === 1
        ? 'Plays once'
        : short
          ? `Set to ${n} times; only ${times(fits.said)} fit${fits.said === '1' ? 's' : ''}`
          : `Plays ${n} times`;
  // one pill: fewer, the count (typed: a number, or ∞), more, and as many as fit at its top end
  const value = el('input', `count${short ? ' short' : ''}`);
  value.type = 'text';
  value.inputMode = 'numeric';
  value.value = count;
  value.title = said;
  value.setAttribute('aria-label', 'Times it plays');
  value.addEventListener('focus', () => {
    // typed in, the count alone: what was asked for (∞ for as many as fit)
    value.value = rep === 'fill' ? '∞' : String(n);
    value.select();
  });
  value.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') value.blur();
  });
  value.addEventListener('change', () => {
    const r = K.parseRepeat(value.value);
    if (r === undefined) {
      const typed = value.value.trim();
      value.value = count;
      fieldError(
        value,
        `${typed ? `“${typed}” is not a number of times. ` : ''}Type one such as 3, or choose ∞ for as many as fit.`,
      );
      return;
    }
    set(r);
  });
  // with ∞, − and + leave it for a count, one fewer or one more than fit now
  const now = rep === 'fill' ? Math.max(1, fits?.most ?? 1) : n;
  const box = stepper(
    value,
    rep === 'fill' || n > 1 ? () => set(now - 1 <= 1 ? null : now - 1) : null,
    () => set(now + 1),
    ['Fewer times', 'More times'],
  );
  // leaving ∞ keeps the count that fits now
  fillSegment(box, rep === 'fill', 'As many as fit', 'a count', () =>
    set(rep === 'fill' ? (now <= 1 ? null : now) : 'fill'),
  );
  c.row('Repeat', ['repeat'], box, said).classList.add('line');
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
    // as the setting is: the sun high by day, the moon by night
    if (g)
      drawScene(g, sceneOf(m), {
        ...QUIET,
        progress: 0.4,
        circle: circleAt(theme(), 0.4),
        moon: moonPhase(Date.now()),
        W: 320,
        H: 200,
      });
    return cv;
  }
  const img = el('img');
  img.alt = m.name;
  // a video's thumbnail is its first frame
  mediaSource(m)
    .then(async ({ url, video }) => {
      img.src = video ? await firstFrame(url) : url;
    })
    .catch((err: unknown) => fail(['show', m.name], err));
  return img;
}
