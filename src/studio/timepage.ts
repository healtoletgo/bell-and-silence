// Time: the sessions played, on time's own line (timeline.ts): proportional, without end, Now on
// it. A session's sheet says when and how long, and draws what played in the score's notation.
// Intentions (outlined, after Now) come later: DESIGN.md, "Time".
import { builtins } from '../catalog.ts';
import { $, el, fail, timeEl } from '../dom.ts';
import { iconButton } from '../icons.ts';
import type { Item, Layout, Obj, Store } from '../score/index.ts';
import * as K from '../score/index.ts';
import { forget, keep, sessions } from '../time/db.ts';
import * as T from '../time/session.ts';
import { openScore } from './edit.ts';
import { landscape, renderNotation } from './notation.ts';
import { moreMenu } from './sheet.ts';
import { pushUndo, S } from './store.ts';
import { daySaid, drawTimeline } from './timeline.ts';
import { render, ui } from './ui.ts';

/** What Time shows, read from the store when it opens and after a change. */
let shownSessions: T.Session[] = [];
let shown: T.Session | null = null;

/** Open Time: read the sessions, then draw them, Now (the latest) in view. */
export function openTime(): void {
  ui.view = 'time';
  shown = null;
  reload(true);
}
/** Drawn again at a new size (turned, or the window resized): the same selection, and the same moment
 * in the middle of the screen as before. */
export function redrawTime(): void {
  reload(middle == null);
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
function reload(toNow = false): void {
  sessions()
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

const layoutOf = (root: Item): Layout => ({
  item: root,
  events: [],
  length: root.len,
  fits: true,
  required: 0,
  requiredLow: 0,
  elastic: false,
  closingAt: null,
});
/** A store of what drawing needs: the kinds, and each object named as it is shown (as built: nothing in it is a change). */
const storeOf = (names: Record<string, Obj>): Store =>
  K.createStore([...builtins.filter((o) => !names[o.id]), ...structuredClone(Object.values(names))]);

/** Where Now was drawn along the line: where Time opens. */
let nowAt = 0;
/** How the line was last drawn: across or down, and a day's length on it. */
let drawnAcross = landscape.matches;
let drawnDayPx = 600;
/** Draw Time: its line, and the open session's sheet. */
export function renderTime(): void {
  const scroller = $('timeCanvas');
  const across = landscape.matches;
  drawnAcross = across;
  drawnDayPx = Math.max(600, across ? scroller.clientWidth : scroller.clientHeight);
  nowAt = drawTimeline({
    box: $('timeNotation'),
    scroller,
    sessions: shownSessions,
    now: Date.now(),
    sel: shown?.id ?? null,
    across,
    // a day is about a screen along the line
    dayPx: drawnDayPx,
    pick: (s) => {
      shown = s.id === shown?.id ? null : s;
      render();
    },
  });
  renderSessionSheet();
}

/** A session's sheet: when, how long, what was asked, how it ended, its score, and what played. */
function renderSessionSheet(): void {
  const sheet = $('timeSheet');
  const s = shown;
  sheet.classList.toggle('open', !!s);
  sheet.hidden = !s;
  $('time').classList.toggle('paneled', !!s);
  if (!s) return;
  sheet.textContent = '';
  sheet.classList.add('session');
  const head = el('div', 'shead');
  head.append(
    el('h3', '', s.name),
    moreMenu([
      { label: 'Delete', title: `Delete this session of ${s.name}`, can: true, run: () => del(s), danger: true },
    ]),
    iconButton('close', 'Close', () => {
      shown = null;
      render();
    }),
  );
  sheet.appendChild(head);
  // when: the day said as a person says it, and the time
  sheet.appendChild(
    timeEl('p', 'swhen', `${daySaid(T.startedAt(s), Date.now())}, ${K.fmtCivil(new Date(T.startedAt(s)))}`),
  );
  // how long, as one figure; what was asked, and how it ended, only when it did not end as asked
  const figure = el('div', 'sfigure');
  figure.appendChild(timeEl('span', 'played', K.fmtSeconds(T.timePlayed(s))));
  const asked = Number.isFinite(s.want.max)
    ? s.want.min === s.want.max
      ? K.fmtSeconds(s.want.min)
      : K.fmtRange(s.want)
    : null;
  if (s.how === 'stopped' || s.how === 'interrupted')
    figure.appendChild(timeEl('span', 'of', `${asked ? `of ${asked}, ` : ''}${s.how}`));
  sheet.appendChild(figure);
  // what played, down the sheet: solid where it played, outlined where it did not
  const canvas = el('div', 'canvas played');
  const notation = el('div', 'notation');
  canvas.appendChild(notation);
  sheet.appendChild(canvas);
  renderNotation({
    store: storeOf(s.objects),
    layout: layoutOf(T.playedPart(s)),
    box: notation,
    scroller: canvas,
    sel: null,
    want: { min: Number.POSITIVE_INFINITY, max: Number.POSITIVE_INFINITY },
    stamp: K.fmtClock,
    form: (it) => (it.t != null && T.playedAt(s, it.t) ? 'solid' : 'outlined'),
    across: false,
  });
  // the practice itself, while it is there
  if (K.get(S, s.of)) {
    const open = el('button', 'sopen', `Open ${s.name}`) as HTMLButtonElement;
    open.type = 'button';
    open.addEventListener('click', () => openScore(s.of));
    sheet.appendChild(open);
  }
}
/** Delete a session: its tombstone is kept, and Undo keeps it again. */
function del(s: T.Session): void {
  shown = null;
  forget(s.id, Date.now())
    .then(() => {
      shownSessions = shownSessions.filter((x) => x.id !== s.id);
      pushUndo(`Deleted ${s.name}, ${K.fmtCivil(new Date(T.startedAt(s)))}.`, () => {
        // brought back as a write later than its tombstone, so a merge keeps it (DESIGN.md, merge)
        keep({ ...s, written: Date.now() })
          .then(() => reload())
          .catch((err: unknown) => fail('keep the session again', err));
      });
    })
    .catch((err: unknown) => fail('delete this session', err));
}
