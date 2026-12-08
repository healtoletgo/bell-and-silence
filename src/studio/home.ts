// Home: you are here, on time's line (timeline.ts): the sessions played, proportional, without end,
// Now on it. Beside it (below, upright) its one sheet: the catalog where it rests, to play or open a
// practice or a bell; a session's page, to see what played and write about it; Devices (from ⋯). Intentions (outlined,
// after Now) come later: DESIGN.md, "Home".
import { builtins } from '../catalog.ts';
import { $, CALM_MS, closest, el, fail, reducedMotion, revealIn, shownOf, timeEl } from '../dom.ts';
import { iconButton } from '../icons.ts';
import type { Item, Layout, Obj, Store } from '../score/index.ts';
import * as K from '../score/index.ts';
import { amend, forget, keep, onKept, sessions } from '../time/db.ts';
import * as T from '../time/session.ts';
import { changedDraft, renderList, row } from './catalog.ts';
import { devicesLeft, devicesPage } from './devices.ts';
import { open, openEditor } from './edit.ts';
import { notePlace } from './nav.ts';
import { glyphEl, landscape, renderNotation } from './notation.ts';
import { playerOpen } from './player.ts';
import { moreMenu, notesField } from './sheet.ts';
import { baseOf, doc, isDraft, pushUndo, S } from './store.ts';
import { drawTimeline, groupSaid, NOW_GAP, spans, whenSaid } from './timeline.ts';
import { exportSession } from './transfer.ts';

const DAY_MS = 86_400_000;

import { render, ui } from './ui.ts';

/** Which way the line runs: across only where there is little height (a phone on its side); else down,
 * beside the sheet. Where the sheet sits is the stylesheet's (at the side when landscape). */
export const lineAcross = window.matchMedia('(orientation: landscape) and (max-height: 500px)');

/** What Home shows, read from the store when it opens and after a change. */
let shownSessions: T.Session[] = [];
/**
 * What Home's one sheet shows:
 * - the catalog, where it rests (its floor: nothing is beneath it);
 * - a label of the line, by one of its sessions' ids (its group is taken from each drawing, so a turn
 *   that draws the labels differently never leaves a selection no label shows: gone, the sheet
 *   returns to the catalog), and one of its sessions when the sheet is narrowed to it;
 * - Devices (devices.ts), from ⋯.
 * Close takes the page shown away and what is beneath shows: a label's, the catalog; the catalog's,
 * the line alone (upright: the sheet lowered to its head, which raises it again).
 */
type Page = { kind: 'label'; head: string; one: T.Session | null } | { kind: 'catalog' } | { kind: 'devices' };
const CATALOG: Page = { kind: 'catalog' };
let page: Page = CATALOG;
/** The catalog closed (upright): lowered to its head. */
let lowered = false;
/** The selected label's sessions, as last drawn (one session is a group of one) */
let shown: readonly T.Session[] | null = null;
const label = (): Extract<Page, { kind: 'label' }> | null => (page.kind === 'label' ? page : null);
/** The sheet turning a page: into one of the group, or back to the group (drawn once, then null) */
let turn: 'in' | 'back' | null = null;

/** The session as Home last wrote it (its notes): heard back, it is Home's own write, not a play's. */
let mine: T.Session | null = null;
/**
 * Home hears a played session kept as it ends (leaving the player writes it as Home is shown again):
 * the line is drawn again with it, where it is; nothing is selected (leaving returns where Play was
 * pressed, as it was).
 */
export function installHome(): void {
  onKept((k) => {
    // still playing over Home; or Home's own write (its notes): nothing redrawn under the typing
    if (ui.view !== 'home' || playerOpen() || T.isTombstone(k) || k.how === null || k === mine) return;
    void reload();
  });
}
/** Show Home: read the sessions, then draw them, Now (the latest) in view; `sel` selected, as it was left. */
export function showHome(sel: string | null): void {
  ui.view = 'home';
  page = sel ? { kind: 'label', head: sel, one: null } : CATALOG;
  shown = null;
  void reload(true).then(() => {
    if (page) revealLabel();
  });
}
/** Devices, from Home's ⋯: the sheet shows your devices; nothing on the line is selected. */
export function showDevices(): void {
  page = { kind: 'devices' };
  render();
}
/** Drawn again at a new size (turned, or the window resized): the same selection, and the same moment
 * in the middle of the screen as before. */
export function redrawHome(): void {
  // not under the typing (the keyboard opening, a field growing): once it is left
  const typing = document.activeElement;
  if (closest(typing, '#homeSheet input,#homeSheet textarea') && typing instanceof HTMLElement) {
    if (!redrawWaits) {
      redrawWaits = true;
      const wide = window.innerWidth;
      typing.addEventListener(
        'focusout',
        () => {
          redrawWaits = false;
          // the keyboard going away is not a change: only a turn or a new width draws again
          if (lineAcross.matches !== drawnAcross || window.innerWidth !== wide) redrawHome();
        },
        { once: true },
      );
    }
    return;
  }
  void reload(middle == null);
}
let redrawWaits = false;
/** The moment in the middle of what is shown, in days from Now (kept as the line is scrolled): what a
 * turn keeps in the middle, so turning the phone keeps the place. Null until Home is first shown. */
let middle: number | null = null;
/** Scrolled: note what is in the middle. Not while the line is drawn the other way than the screen
 * is now (turned, not yet drawn again): what is there then is no place. */
export function noteLineScroll(): void {
  if (ui.view !== 'home' || lineAcross.matches !== drawnAcross) return;
  const c = $('timeCanvas');
  const centre = drawnAcross ? c.scrollLeft + c.clientWidth / 2 : c.scrollTop + c.clientHeight / 2;
  middle = (centre - nowAt) / drawnDayPx;
  placeToNow();
}
/** Now's mark on the line, as last drawn. */
const nowMark = (): Element | null => document.querySelector('#timeNotation .tnow');
/** Go to Now: Now in the middle of what shows of the line. */
export function goToNow(): void {
  revealIn($('timeCanvas'), nowMark(), [$('homeSheet')]);
}
let toNowHide = 0;
/** Go to Now placed again once the sheet has settled (its room eases in). */
let settled = 0;
/**
 * While Now's mark is out of what shows of the line, Go to Now waits at the edge on Now's side,
 * across the line: a chevron toward Now, and Now. It fades in and out; gone, it is hidden.
 */
export function placeToNow(): void {
  const b = $('toNow');
  const mark = nowMark();
  const room = shownOf($('timeCanvas'), [$('homeSheet')]);
  const m = mark?.getBoundingClientRect();
  const across = drawnAcross;
  // the side Now lies on, or none while any of it shows
  const side = !m
    ? null
    : across
      ? m.right < room.left
        ? 'left'
        : m.left > room.right
          ? 'right'
          : null
      : m.bottom < room.top
        ? 'up'
        : m.top > room.bottom
          ? 'down'
          : null;
  if (!side || !m || ui.view !== 'home') {
    if (!b.classList.contains('shown')) return;
    b.classList.remove('shown');
    clearTimeout(toNowHide);
    toNowHide = window.setTimeout(
      () => {
        if (!b.classList.contains('shown')) b.hidden = true;
      },
      reducedMotion() ? 0 : 300,
    );
    return;
  }
  clearTimeout(toNowHide);
  const home = $('home').getBoundingClientRect();
  // across the line: Now's word stands NOW_GAP from it
  const line = across ? m.bottom + NOW_GAP : m.right + NOW_GAP;
  const EDGE = 12;
  b.dataset['side'] = side;
  if (across) {
    b.style.top = `${line - home.top}px`;
    b.style.left = side === 'left' ? `${room.left - home.left + EDGE}px` : `${room.right - home.left - EDGE}px`;
  } else {
    b.style.left = `${line - home.left}px`;
    b.style.top = side === 'up' ? `${room.top - home.top + EDGE}px` : `${room.bottom - home.top - EDGE}px`;
  }
  if (b.hidden) {
    b.hidden = false;
    void b.offsetWidth;
  }
  b.classList.add('shown');
}
function reload(toNow = false): Promise<void> {
  return sessions()
    .then((s) => {
      // an open session (playing now, here or in another tab) is not on the line until it ends
      shownSessions = s.filter((x) => x.how !== null);
      render();
      const c = $('timeCanvas');
      const across = lineAcross.matches;
      // what shows of the line: upright, what is above the sheet (the line's room eases to that, so
      // it is taken from the sheet, not from the line as it is now)
      const under = !across && !landscape.matches;
      const room = across
        ? c.clientWidth
        : Math.min(c.clientHeight, under ? $('homeSheet').offsetTop - c.offsetTop : c.clientHeight);
      // opened: Now in view, a little past the middle, so the recent past shows; drawn again: the
      // moment that was in the middle, in the middle
      const to = toNow || middle == null ? nowAt - room * 0.6 : nowAt + middle * drawnDayPx - room / 2;
      c.scrollTo(across ? { left: to } : { top: to });
      noteLineScroll();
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
/** When a moment of what played happened, by the clock, to the minute (11:38am); nothing for what did not play. */
const clockAt = (s: T.Session, t: number): string => {
  const x = s.stretches.find((y) => t >= y.at - 1e-6 && t <= y.to + 1e-6);
  return x ? K.fmtCivil(new Date(x.wall + (t - x.at) * 1000)) : '';
};

/** Where Now was drawn along the line: where Home opens. */
let nowAt = 0;
/** How the line was last drawn: across or down, and a day's length on it. */
let drawnAcross = lineAcross.matches;
let drawnDayPx = 600;
/** Once the sheet has come in, the selected label (and its marks beside it) in the middle of what
 * shows of the line. */
function revealLabel(): void {
  window.setTimeout(() => {
    const h = label()?.head;
    if (!h) return;
    revealIn($('timeCanvas'), document.querySelector(`#timeNotation [data-head="${CSS.escape(h)}"]`), [$('homeSheet')]);
  }, CALM_MS);
}
/** Draw Home: its line, and its sheet. */
export function renderHome(): void {
  const scroller = $('timeCanvas');
  const across = lineAcross.matches;
  drawnAcross = across;
  $('home').classList.toggle('across', across);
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
    // picked again, the label is let go (the catalog beneath shows); picked while one of it is open,
    // the sheet returns to it
    pick: (head) => {
      const was = label();
      if (was?.one && head === was.head) turn = 'back';
      page = head === was?.head && !was.one ? CATALOG : { kind: 'label', head, one: null };
      render();
      revealLabel();
    },
  });
  nowAt = drawn.nowAt;
  // the label is the group its session is in, named by its first; narrowed to one no longer in it, not
  const l = label();
  shown = l ? (drawn.groups.find((g) => g.some((x) => x.id === l.head)) ?? null) : null;
  if (l && !shown) page = CATALOG;
  else if (l && shown) {
    l.head = shown[0]?.id ?? l.head;
    l.one = shown.find((x) => x.id === l.one?.id) ?? null;
  }
  // the place keeps its selection, so a return to it finds it as it was left
  notePlace({ view: 'home', sel: label()?.head ?? null });
  renderSheet();
  // what shows of the line changes as the sheet comes and goes, with no scroll: Go to Now follows
  requestAnimationFrame(placeToNow);
  clearTimeout(settled);
  settled = window.setTimeout(placeToNow, CALM_MS);
}

/**
 * Home's one sheet: the catalog where it rests; a session's or a group's page over it. A label's head
 * names them, says when and how long they played; a session's body draws what played, a group's its
 * stretch of the line, and picking one narrows the sheet to it (Back returns to the group).
 */
function renderSheet(): void {
  const sheet = $('homeSheet');
  const down = page.kind === 'catalog' && lowered;
  sheet.classList.add('open');
  sheet.classList.toggle('lowered', down);
  $('home').classList.add('paneled');
  sheet.textContent = '';
  // turning a page: what was there slides away the way the new page comes from
  sheet.classList.remove('turnin', 'turnback', 'session', 'devices');
  if (turn) {
    void sheet.offsetWidth;
    sheet.classList.add(turn === 'in' ? 'turnin' : 'turnback');
    turn = null;
  }
  if (page.kind !== 'devices') devicesLeft();
  if (page.kind === 'catalog') catalogPage(sheet);
  else if (page.kind === 'devices') devicesPage(sheet, closeButton());
  else if (shown) sessionPage(sheet, shown, page);
}
/**
 * The catalog, where the sheet rests: the draft you were changing, then the practices and the bells,
 * each with its sound at its right (Play, Strike); a tap opens it as the page; + on Practices, a new
 * one. Upright, its head lowers it to itself, and raises it again.
 */
function catalogPage(sheet: HTMLElement): void {
  const head = el('div', 'shead');
  const grab = el('button', 'grab');
  grab.type = 'button';
  const said = lowered ? 'Raise the practices' : 'Lower the practices';
  grab.title = said;
  grab.setAttribute('aria-label', said);
  grab.setAttribute('aria-expanded', String(!lowered));
  grab.addEventListener('click', () => {
    lowered = !lowered;
    render();
  });
  head.appendChild(grab);
  sheet.appendChild(head);
  const cont = continueButton();
  if (cont) sheet.appendChild(cont);
  const list = el('div', 'clist');
  sheet.appendChild(list);
  renderList(list, {
    sections: ['practice', 'bell'],
    tap: (id) => open(id),
    sound: true,
    changed: changedDraft,
    plus: {
      practice: {
        title: 'A new practice: a bell, a silence that fills, a bell',
        tap: () => open('score:new-practice'),
      },
    },
  });
}
/**
 * The draft last open, a row as every other is (its glyph, its name, its notes, its length with the
 * dot of changes not saved, its Play), Continue above its name, on its own ground: a tap opens it,
 * Play plays it.
 */
function continueButton(): HTMLElement | null {
  const cont = doc.root;
  if (!(cont && K.get(S, cont) && isDraft(cont) && K.isModified(S, cont))) return null;
  const base = baseOf(cont);
  const r = row(K.get(S, base) ? base : cont, { tap: () => openEditor(cont), sound: true, changed: () => cont });
  r.classList.add('continue');
  // its name, as the draft's own is; Continue said above it, small, in the dot's colour: what you
  // were doing with it, not part of its name
  const name = r.querySelector('.cname');
  if (name?.firstChild) name.firstChild.textContent = K.resolve(S, base, 'name') || K.displayName(S, cont);
  name?.before(el('span', 'ckicker', 'Continue'));
  return r;
}
/** Close: the page shown goes, and the catalog beneath it shows; nothing on the line is selected. */
const closeButton = (): HTMLButtonElement =>
  iconButton('close', 'Close', () => {
    page = CATALOG;
    render();
  });
/** A label's page: a session, or a group of them (narrowed to one of it by `l.one`). */
/** The practice a session was made from, once gone: its row as it was played (its name and glyph then), nothing to open. */
function goneRow(s: T.Session): HTMLElement {
  const st = storeOf(s.objects);
  const b = el('button', 'citem');
  b.type = 'button';
  b.disabled = true;
  const text = el('span', 'ctext');
  text.appendChild(el('span', 'cname', K.displayName(st, s.of) || s.name));
  b.append(glyphEl(s.of, false, st), text);
  return b;
}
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
    s ? el('input', 'sname') : el('h3', '', said.name || said.count),
    ...(s ? [el('span', 'spacer')] : []),
    moreMenu([
      ...(s
        ? [
            {
              label: 'Export definition',
              title: 'This session, as a file to import anywhere',
              can: true,
              run: () => exportSession(s),
            },
          ]
        : []),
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
  // the practice it was made from, as the catalog draws a row: tap to open it (while it is there);
  // drawn below the figure, rating and notes, as the header of what played
  let made: HTMLElement | null = null;
  const of = these[0]?.of;
  if (of && these.every((x) => x.of === of)) {
    made = K.get(S, of) ? row(of, { tap: open }) : s ? goneRow(s) : null;
    made?.classList.add('sof');
  }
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
  // what you would say about it: its rating and its notes, written here (Time's own: T.TIME_OWN)
  if (s) {
    /** Write what Time writes of it (`f`), over what is kept, and show it so. */
    const say = (f: (k: T.Session) => T.Session, what: string, then?: (next: T.Session) => void): void => {
      amend(s.id, (k) => {
        mine = k ? f(k) : null;
        return mine;
      })
        .then((next) => {
          if (!next) return;
          shownSessions = shownSessions.map((x) => (x.id === next.id ? next : x));
          shown = shown?.map((x) => (x.id === next.id ? next : x)) ?? null;
          if (l.one?.id === next.id) l.one = next;
          then?.(next);
        })
        .catch((err: unknown) => {
          // not kept: what shows goes back to what is
          render();
          fail(what, err);
        });
    };
    sheet.appendChild(
      ratingControl(s.rating ?? null, (r, star) =>
        say(
          (k) => T.withRating(k, r, Date.now()),
          'keep this rating',
          // the line's label shows it too: drawn again, the star pressed keeps the keyboard
          () => {
            const focused = document.activeElement?.closest('.srating') != null;
            render();
            if (focused) document.querySelectorAll<HTMLElement>('#homeSheet .srating button')[star]?.focus();
          },
        ),
      ),
    );
    const notes = notesField(s.notes ?? '', 'What you would say about it', false, (v) =>
      say((k) => T.withNotes(k, v, Date.now()), 'keep these notes'),
    );
    notes.classList.add('sessionnotes');
    // its name, written in place as its notes are
    const name = head.querySelector<HTMLInputElement>('input.sname');
    if (name) {
      name.type = 'text';
      name.value = s.name;
      name.setAttribute('aria-label', 'Name');
      name.title = 'Its name: type to rename it';
      name.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') name.blur();
      });
      name.addEventListener('change', () => {
        const v = name.value.trim();
        if (!v) name.value = s.name;
        else
          say(
            (k) => T.withName(k, v, Date.now()),
            'keep this name',
            () => render(),
          );
      });
    }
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
    if (made) sheet.appendChild(made);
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
    if (made) sheet.appendChild(made);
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
}
/**
 * A session's rating, one control: a star for each step, filled up to the rating in the selection's
 * colour, the rest outlined. A star taps its rating; the rated star again, none.
 */
function ratingControl(now: T.Rating | null, chose: (r: T.Rating | null, star: number) => void): HTMLElement {
  const group = el('div', 'srating');
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', 'Rating');
  let rating = now;
  const stars = T.RATINGS.map((r) => {
    const b = iconButton('rating', `${r} of ${T.RATING_MAX}`, () => {
      rating = rating === r ? null : r;
      show();
      chose(rating, r - 1);
    });
    return b;
  });
  const show = (): void =>
    stars.forEach((b, i) => {
      b.classList.toggle('on', rating != null && i < rating);
      b.setAttribute('aria-pressed', String(rating === i + 1));
    });
  show();
  group.append(...stars);
  return group;
}
/** Delete sessions: their tombstones are kept, and Undo keeps them again. */
function del(these: readonly T.Session[]): void {
  const now = Date.now();
  const ids = new Set(these.map((x) => x.id));
  // the label loses them: what is left of it stays selected (a group of one is a session), else the
  // sheet closes; the next drawing takes the label again by its first session
  const left = [...(shown ?? [])].filter((x) => !ids.has(x.id)).sort((a, b) => T.startedAt(a) - T.startedAt(b));
  const first = left[0];
  page = first ? { kind: 'label', head: first.id, one: null } : CATALOG;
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
