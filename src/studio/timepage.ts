// Time: the sessions played, on time's own line (timeline.ts): proportional, without end, Now on
// it. A session's sheet says when and how long, and draws what played in the score's notation.
// Intentions (outlined, after Now) come later: DESIGN.md, "Time".
import { builtins } from '../catalog.ts';
import { $, CALM_MS, el, fail, reason, revealIn, sentence, timeEl, toast } from '../dom.ts';
import { iconButton } from '../icons.ts';
import type { Item, Layout, Obj, Store } from '../score/index.ts';
import * as K from '../score/index.ts';
import { amend, forget, keep, onKept, sessions } from '../time/db.ts';
import * as T from '../time/session.ts';
import { changedDraft, renderList } from './catalog.ts';
import { open } from './edit.ts';
import { go, notePlace } from './nav.ts';
import { glyphEl, landscape, renderNotation } from './notation.ts';
import { lastPlayed, playerOpen, soundButton } from './player.ts';
import { drawProps, moreMenu, nameDot, notesField } from './sheet.ts';
import { held, layoutError, pushUndo, S } from './store.ts';
import { drawTimeline, groupSaid, spans, whenSaid } from './timeline.ts';

const DAY_MS = 86_400_000;

import { render, ui } from './ui.ts';

/** What Time shows, read from the store when it opens and after a change. */
let shownSessions: T.Session[] = [];
/**
 * What Time's one sheet shows; null, it is closed.
 * - a label of the line, by one of its sessions' ids (its group is taken from each drawing, so a turn
 *   that draws the labels differently never leaves a selection no label shows: gone, the sheet
 *   closes), and one of its sessions when the sheet is narrowed to it;
 * - the catalog, to play a practice from (+);
 * - a practice from it, to set and play.
 */
type Page =
  | { kind: 'label'; head: string; one: T.Session | null }
  | { kind: 'catalog' }
  | { kind: 'practice'; id: string; of: string };
let page: Page | null = null;
/** The selected label's sessions, as last drawn (one session is a group of one) */
let shown: readonly T.Session[] | null = null;
const label = (): Extract<Page, { kind: 'label' }> | null => (page?.kind === 'label' ? page : null);
/** The sheet turning a page: into one of the group, or back to the group (drawn once, then null) */
let turn: 'in' | 'back' | null = null;

/** + on Time: the sheet's catalog, to play a practice from; pressed again (or on a practice from it), closed. */
export function toggleCatalog(): void {
  page = page?.kind === 'catalog' || page?.kind === 'practice' ? null : { kind: 'catalog' };
  render();
}
/**
 * The session played last (from Time, or from a practice opened there or anywhere) is selected the
 * next time Time is shown, once: the one it last selected so is not taken again.
 */
let taken: string | null = null;
/** The session as Time last wrote it (its notes): heard back, it is Time's own write, not a play's. */
let mine: T.Session | null = null;
const fresh = (): string | null => {
  const id = lastPlayed();
  return id && id !== taken ? id : null;
};
/** Time hears the played session kept as it ends (Close writes it): shown now, it reads the sessions again and selects it. */
export function installTime(): void {
  onKept((k) => {
    // still playing over Time (played to its end, not yet closed): Time takes it when it is shown
    if (ui.view !== 'time' || playerOpen() || T.isTombstone(k) || k.how === null || k.id !== lastPlayed()) return;
    // Time's own write (its notes): nothing to select again, nothing redrawn under the typing
    if (k === mine) return;
    taken = k.id;
    page = { kind: 'label', head: k.id, one: k };
    void reload(true).then(revealLabel);
  });
}
/** Open Time: a place gone to (Back returns). */
export const openTime = (): void => go({ view: 'time', sel: null });
/**
 * Show Time: read the sessions, then draw them, Now (the latest) in view; `sel` selected, as it was
 * left, unless a session has been played since: then that one.
 */
export function showTime(sel: string | null): void {
  ui.view = 'time';
  page = sel ? { kind: 'label', head: sel, one: null } : null;
  shown = null;
  void reload(true).then(() => {
    const id = fresh();
    const just = id ? shownSessions.find((x) => x.id === id) : undefined;
    if (just) {
      taken = just.id;
      page = { kind: 'label', head: just.id, one: just };
      render();
    }
    if (page) revealLabel();
  });
}
/** Drawn again at a new size (turned, or the window resized): the same selection, and the same moment
 * in the middle of the screen as before. */
export function redrawTime(): void {
  void reload(middle == null);
}
/** The moment in the middle of what is shown, in days from Now (kept as the line is scrolled): what a
 * turn keeps in the middle, so turning the phone keeps the place. Null until Time is first shown. */
let middle: number | null = null;
/** Scrolled: note what is in the middle. Not while the line is drawn the other way than the screen
 * is now (turned, not yet drawn again): what is there then is no place. */
export function noteTimeScroll(): void {
  if (ui.view !== 'time' || landscape.matches !== drawnAcross) return;
  const c = $('timeCanvas');
  const centre = drawnAcross ? c.scrollLeft + c.clientWidth / 2 : c.scrollTop + c.clientHeight / 2;
  middle = (centre - nowAt) / drawnDayPx;
}
function reload(toNow = false): Promise<void> {
  return sessions()
    .then((s) => {
      // an open session (playing now, here or in another tab) is not on Time until it ends
      shownSessions = s.filter((x) => x.how !== null);
      render();
      const c = $('timeCanvas');
      const across = landscape.matches;
      const room = across ? c.clientWidth : c.clientHeight;
      // opened: Now in view, a little past the middle, so the recent past shows; drawn again: the
      // moment that was in the middle, in the middle
      const to = toNow || middle == null ? nowAt - room * 0.6 : nowAt + middle * drawnDayPx - room / 2;
      c.scrollTo(across ? { left: to } : { top: to });
      noteTimeScroll();
    })
    .catch((err: unknown) => fail('read the sessions kept here', err));
}

const layoutOf = (top: Item): Layout => ({
  item: top,
  events: [],
  length: top.len,
  fits: true,
  required: 0,
  requiredLow: 0,
  elastic: false,
  closingAt: null,
});
/** A store of what drawing needs: the kinds, and each object named as it is shown (as built: nothing in it is a change). */
const storeOf = (names: Record<string, Obj>): Store =>
  K.createStore([...builtins.filter((o) => !names[o.id]), ...structuredClone(Object.values(names))]);
/**
 * What played, as it happened: each repeat unrolled into the runs that played, one after another;
 * each length that was chosen in playing (a fill, a length by chance) the exact silence it was.
 */
function asPlayed(it: Item, path: number[] = []): Item {
  const { runs, repeat: _r, iterations: _i, runRange: _rr, children, ...rest } = it;
  const out: Item = { ...rest, path };
  if (it.kind === 'fill' || it.kind === 'silence') {
    out.kind = 'silence';
    out.known = true;
    out.lenRange = { min: it.len, max: it.len };
  }
  const kids = runs ? runs.flatMap((r) => r.children ?? []) : children;
  // a fill that had no room, or a silence cut before it began, played nothing: it is not there
  if (kids)
    out.children = kids
      .filter((c) => !((c.kind === 'fill' || c.kind === 'silence') && c.len <= 0))
      .map((c, i) => asPlayed(c, [...path, i]));
  return out;
}
/** When a moment of what played happened, by the clock (11:38:06am); nothing for what did not play. */
const clockAt = (s: T.Session, t: number): string => {
  const x = s.stretches.find((y) => t >= y.at - 1e-6 && t <= y.to + 1e-6);
  return x ? K.fmtCivil(new Date(x.wall + (t - x.at) * 1000), true) : '';
};

/** Where Now was drawn along the line: where Time opens. */
let nowAt = 0;
/** How the line was last drawn: across or down, and a day's length on it. */
let drawnAcross = landscape.matches;
let drawnDayPx = 600;
/** Once the sheet has come in, the selected label (and its marks beside it) in the middle of what
 * shows of the line. */
function revealLabel(): void {
  window.setTimeout(() => {
    const h = label()?.head;
    if (!h) return;
    revealIn($('timeCanvas'), document.querySelector(`#timeNotation [data-head="${CSS.escape(h)}"]`), [$('timeSheet')]);
  }, CALM_MS);
}
/** Draw Time: its line, and the open session's sheet. */
export function renderTime(): void {
  const scroller = $('timeCanvas');
  const across = landscape.matches;
  drawnAcross = across;
  drawnDayPx = Math.max(600, across ? scroller.clientWidth : scroller.clientHeight);
  const drawn = drawTimeline({
    box: $('timeNotation'),
    scroller,
    sessions: shownSessions,
    now: Date.now(),
    selHead: label()?.head ?? null,
    across,
    // a day is about a screen along the line
    dayPx: drawnDayPx,
    // picked again, the label is let go; picked while one of it is open, the sheet returns to it
    pick: (head) => {
      const was = label();
      if (was?.one && head === was.head) turn = 'back';
      page = head === was?.head && !was.one ? null : { kind: 'label', head, one: null };
      render();
      revealLabel();
    },
  });
  nowAt = drawn.nowAt;
  // the label is the group its session is in, named by its first; narrowed to one no longer in it, not
  const l = label();
  shown = l ? (drawn.groups.find((g) => g.some((x) => x.id === l.head)) ?? null) : null;
  if (l && !shown) page = null;
  else if (l && shown) {
    l.head = shown[0]?.id ?? l.head;
    l.one = shown.find((x) => x.id === l.one?.id) ?? null;
  }
  // the place keeps its selection, so a return to it finds it as it was left
  notePlace({ view: 'time', sel: label()?.head ?? null });
  $('timePlus').setAttribute('aria-expanded', String(page?.kind === 'catalog' || page?.kind === 'practice'));
  renderSheet();
}

/**
 * The sheet of what is selected: one sheet for a session or a group of them. Its head names them,
 * says when and how long they played; a session's body draws what played, a group's lists its
 * sessions, and picking one narrows the sheet to it (Back returns to the group).
 */
function renderSheet(): void {
  const sheet = $('timeSheet');
  const up = page !== null;
  sheet.classList.toggle('open', up);
  sheet.hidden = !up;
  $('time').classList.toggle('paneled', up);
  if (!page) return;
  sheet.textContent = '';
  // turning a page: what was there slides away the way the new page comes from
  sheet.classList.remove('turnin', 'turnback', 'session');
  if (turn) {
    void sheet.offsetWidth;
    sheet.classList.add(turn === 'in' ? 'turnin' : 'turnback');
    turn = null;
  }
  if (page.kind === 'catalog') catalogPage(sheet);
  else if (page.kind === 'practice') practicePage(sheet, page.id, page.of);
  else if (shown) sessionPage(sheet, shown, page);
}
/** The catalog, to play a practice from: Home's list of practices; a tap turns to the practice. */
function catalogPage(sheet: HTMLElement): void {
  const head = el('div', 'shead');
  head.append(el('span', 'spacer'), closeButton());
  const list = el('div', 'clist');
  sheet.append(head, list);
  renderList(list, {
    sections: ['practice'],
    changed: changedDraft,
    sound: true,
    tap: (of) => {
      // set for this run only: a copy of it, so the practice is as it was whatever is set here
      const id = K.instantiate(S, of);
      held.clear();
      held.add(id);
      turn = 'in';
      page = { kind: 'practice', id, of };
      render();
    },
  });
}
/**
 * A practice set for one run: its name, Play, and its duration and repeat. What is set changes only
 * this copy of it, so nothing here is undone or kept; the dots say how this run differs from it.
 */
function practicePage(sheet: HTMLElement, id: string, of: string): void {
  // gone (deleted or saved under another id elsewhere): back to the list
  if (!K.get(S, id)) {
    page = { kind: 'catalog' };
    catalogPage(sheet);
    return;
  }
  const head = el('div', 'shead');
  head.append(
    iconButton('back', 'Back to the practices', () => {
      turn = 'back';
      page = { kind: 'catalog' };
      render();
    }),
    glyphEl(id),
    el('h3', 'sname', K.displayName(S, of)),
  );
  const dot = nameDot(id);
  if (dot) head.appendChild(dot);
  head.append(el('span', 'spacer'), soundButton(id), closeButton());
  const props = el('div', 'sprops');
  sheet.append(head, props);
  drawProps(id, [], props, (fn) => {
    const was = structuredClone(K.obj(S, id).own);
    try {
      fn(id);
      const bad = layoutError(id);
      if (bad) throw new Error(`that would make a score that cannot be laid out: ${reason(bad)}`);
    } catch (err) {
      K.obj(S, id).own = was;
      toast(sentence(reason(err)));
    }
    render();
  });
}
/** Close: the sheet goes, nothing on the line selected. */
const closeButton = (): HTMLButtonElement =>
  iconButton('close', 'Close', () => {
    page = null;
    render();
  });
/** A label's page: a session, or a group of them (narrowed to one of it by `l.one`). */
function sessionPage(sheet: HTMLElement, g: readonly T.Session[], l: Extract<Page, { kind: 'label' }>): void {
  const s = l.one ?? (g.length === 1 ? g[0] : undefined);
  const these = s ? [s] : g;
  const said = groupSaid(these);
  sheet.classList.add('session');
  const head = el('div', 'shead');
  if (s && g.length > 1)
    head.appendChild(
      iconButton('back', 'Back to the group', () => {
        turn = 'back';
        l.one = null;
        render();
      }),
    );
  head.append(
    el('h3', '', said.name || said.count),
    moreMenu([
      {
        label: s ? 'Delete' : `Delete ${said.count}`,
        title: s ? `Delete this session of ${s.name}` : `Delete these ${said.count}`,
        can: true,
        run: () => del(these),
        danger: true,
      },
    ]),
    closeButton(),
  );
  sheet.appendChild(head);
  // a session says when in words; a group's when is its line's to show (its date, its ruler)
  if (s) sheet.appendChild(timeEl('p', 'swhen', whenSaid(these, Date.now())));
  // how long, as one figure; a session's ask and ending only when it did not end as asked (a
  // group's count is its label's and its list's to say)
  const figure = el('div', 'sfigure');
  figure.appendChild(timeEl('span', 'played', said.played));
  if (s) {
    const asked = Number.isFinite(s.want.max)
      ? s.want.min === s.want.max
        ? K.fmtSeconds(s.want.min)
        : K.fmtRange(s.want)
      : null;
    if (s.how === 'stopped' || s.how === 'interrupted')
      figure.appendChild(timeEl('span', 'of', `${asked ? `of ${asked}, ` : ''}${s.how}`));
  }
  sheet.appendChild(figure);
  // what you would say about it: its notes, written here (several paragraphs; kept as it is left)
  if (s) {
    const notes = notesField(s.notes ?? '', 'What you would say about it', false, (v) => {
      amend(s.id, (k) => {
        mine = k ? T.withNotes(k, v, Date.now()) : null;
        return mine;
      })
        .then((next) => {
          if (!next) return;
          shownSessions = shownSessions.map((x) => (x.id === next.id ? next : x));
          shown = shown?.map((x) => (x.id === next.id ? next : x)) ?? null;
          if (l.one?.id === next.id) l.one = next;
        })
        .catch((err: unknown) => fail('keep these notes', err));
    });
    notes.classList.add('sessionnotes');
    sheet.appendChild(notes);
  }
  if (!s) {
    // the group's own stretch of time, zoomed until its sessions are labelled apart, down the
    // sheet: the same line, ruler and labels (Time's line is one renderer); a label narrows the sheet
    const from = Math.min(...g.map(T.startedAt));
    const to = Math.max(...g.flatMap((x) => spans(x).map((y) => y.to)));
    const starts = g.map(T.startedAt).sort((a, b) => a - b);
    const gap = Math.min(
      ...starts
        .slice(1)
        .map((x, k) => x - (starts[k] ?? x))
        .filter((x) => x > 0),
      to - from,
    );
    const span = Math.max(to - from, 60_000);
    // as tall as the room the sheet has, or taller (the sheet scrolls) until the closest two clear a
    // label; a little line before and after, the ruler's words' room
    const room = Math.max(260, sheet.clientHeight - 200);
    const perMs = Math.min(Math.max((room - 120) / span, 56 / Math.max(gap, 1)), 6000 / span);
    const pad = 60 / perMs;
    const px = span * perMs + 120;
    const canvas = el('div', 'canvas zoom');
    const box = el('div', 'notation');
    canvas.appendChild(box);
    sheet.appendChild(canvas);
    canvas.style.height = `${px}px`;
    drawTimeline({
      box,
      scroller: canvas,
      sessions: g,
      now: Date.now(),
      selHead: null,
      across: false,
      dayPx: perMs * DAY_MS,
      window: { from: from - pad, to: to + pad },
      times: true,
      pick: (id) => {
        turn = 'in';
        l.one = g.find((x) => x.id === id) ?? null;
        render();
        revealLabel();
      },
    });
  } else {
    // what played, down the sheet, as it happened (repeats unrolled, lengths as they were), each
    // moment at its clock time: solid where it played, outlined where it did not
    const canvas = el('div', 'canvas played');
    const notation = el('div', 'notation');
    canvas.appendChild(notation);
    sheet.appendChild(canvas);
    renderNotation({
      store: storeOf(s.objects),
      layout: layoutOf(asPlayed(T.playedPart(s))),
      box: notation,
      scroller: canvas,
      sel: null,
      want: { min: Number.POSITIVE_INFINITY, max: Number.POSITIVE_INFINITY },
      stamp: (t) => clockAt(s, t),
      form: (it) => (it.t != null && T.playedAt(s, it.t) ? 'solid' : 'outlined'),
      // what it showed, where it played (a moment End skipped was chosen, not shown)
      choice: (it) => (it.t != null && T.playedAt(s, it.t) ? it.choice : undefined),
      across: false,
    });
  }
  // the practice itself, while it is there: a session's, or a group's when they all played one
  const of = these[0]?.of;
  if (of && these.every((x) => x.of === of) && K.get(S, of)) {
    const btn = el('button', 'sopen', `Open ${these[0]?.name ?? ''}`) as HTMLButtonElement;
    btn.type = 'button';
    btn.addEventListener('click', () => open(of));
    sheet.appendChild(btn);
  }
}
/** Delete sessions: their tombstones are kept, and Undo keeps them again. */
function del(these: readonly T.Session[]): void {
  const now = Date.now();
  const ids = new Set(these.map((x) => x.id));
  // the label loses them: what is left of it stays selected (a group of one is a session), else the
  // sheet closes; the next drawing takes the label again by its first session
  const left = [...(shown ?? [])].filter((x) => !ids.has(x.id)).sort((a, b) => T.startedAt(a) - T.startedAt(b));
  const first = left[0];
  page = first ? { kind: 'label', head: first.id, one: null } : null;
  Promise.all(these.map((x) => forget(x.id, now)))
    .then(() => {
      shownSessions = shownSessions.filter((x) => !ids.has(x.id));
      render();
      const said = groupSaid(these);
      pushUndo(`Deleted ${said.count || said.name}, ${whenSaid(these, Date.now())}.`, () => {
        // brought back as writes later than their tombstones, so a merge keeps them (DESIGN.md, merge)
        Promise.all(these.map((x) => keep({ ...x, written: Date.now() })))
          .then(() => reload())
          .catch((err: unknown) => fail('keep the sessions again', err));
      });
    })
    .catch((err: unknown) => fail('delete the sessions', err));
}
