// Time: the sessions played, one space forward in time (earlier above, later below), drawn by the
// one notation. A day is a box with its date; its sessions are on the line at their civil times,
// each solid (it happened). A session's sheet says when, how long and how it ended, and draws what
// played. Intentions (outlined, after Now) come later: DESIGN.md, "Time".
import { builtins } from '../catalog.ts';
import { $, el, fail, timeEl } from '../dom.ts';
import { iconButton } from '../icons.ts';
import type { Item, Layout, Obj, Store } from '../score/index.ts';
import * as K from '../score/index.ts';
import { forget, keep, sessions } from '../time/db.ts';
import * as T from '../time/session.ts';
import { openScore } from './edit.ts';
import { renderNotation } from './notation.ts';
import { moreMenu } from './sheet.ts';
import { pushUndo, S } from './store.ts';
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
function reload(toNow = false): void {
  sessions()
    .then((s) => {
      // an open session (playing now, here or in another tab) is not on Time until it ends
      shownSessions = s.filter((x) => x.how !== null);
      render();
      if (toNow) {
        const c = $('timeCanvas');
        c.scrollTo(c.scrollWidth, c.scrollHeight);
      }
    })
    .catch((err: unknown) => fail('read the sessions shownSessions here', err));
}

const DAY = 86_400;
const dayKey = (ms: number): string => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
};
const secondsOfDay = (ms: number): number => {
  const d = new Date(ms);
  return d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds();
};
/** A civil time, from seconds into a day. */
/** A civil time, from a position on Time (each day DAY long, one after another): its time of day. */
const civil = (s: number): string => K.fmtCivil(new Date(2000, 0, 1, 0, 0, Math.round(s % DAY)));
const item = (path: number[], id: string, t: number | null, len: number, children?: Item[]): Item => ({
  path,
  id,
  kind: 'score',
  len,
  known: true,
  at: t ?? 0,
  atKnown: t != null,
  t,
  ...(children ? { children } : {}),
});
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

/** The days as one tree: a box per day with sessions, each session closed (one glyph) at its civil time. */
function days(): { store: Store; layout: Layout; byPath: Map<string, T.Session> } {
  const names: Record<string, Obj> = {};
  const byPath = new Map<string, T.Session>();
  const groups = new Map<string, T.Session[]>();
  for (const s of shownSessions) {
    const k = dayKey(T.startedAt(s));
    groups.set(k, [...(groups.get(k) ?? []), s]);
  }
  const year = new Date().getFullYear();
  const boxes = [...groups.values()].map((ss, i) => {
    const first = new Date(T.startedAt(ss[0] as T.Session));
    const id = `day:${dayKey(first.getTime())}`;
    const today = dayKey(Date.now()) === dayKey(first.getTime());
    names[id] = {
      id,
      proto: 'score',
      own: { name: today ? 'Today' : K.fmtDate(first, year) },
    };
    const children = ss.map((s, j) => {
      byPath.set(`${i}.${j}`, s);
      names[s.id] = { id: s.id, proto: 'score', own: { name: s.name } };
      // placed by day and time of day, so the same time on two days is two times
      return item([i, j], s.id, i * DAY + secondsOfDay(T.startedAt(s)), T.timePlayed(s));
    });
    return item([i], id, null, DAY, children);
  });
  names['time'] = { id: 'time', proto: 'score', own: { name: 'Time' } };
  return { store: storeOf(names), layout: layoutOf(item([], 'time', 0, DAY * boxes.length, boxes)), byPath };
}

/** Draw Time: its days, and the open session's sheet. */
export function renderTime(): void {
  const box = $('timeNotation');
  const empty = $('timeEmpty');
  empty.hidden = shownSessions.length > 0;
  if (!shownSessions.length) {
    box.textContent = '';
    renderSessionSheet();
    return;
  }
  const { store, layout, byPath } = days();
  const sel = shown ? [...byPath].find(([, s]) => s.id === shown?.id)?.[0] : undefined;
  renderNotation({
    store,
    layout,
    box,
    scroller: $('timeCanvas'),
    sel: sel ? sel.split('.').map(Number) : null,
    want: { min: Number.POSITIVE_INFINITY, max: Number.POSITIVE_INFINITY },
    stamp: civil,
    form: (it) => (it.children ? null : 'solid'),
    endless: true,
  });
  box.onclick = (e) => {
    const row = (e.target as HTMLElement).closest<HTMLElement>('.nrow[data-path]');
    const s = row ? byPath.get(row.dataset['path'] ?? '') : undefined;
    shown = s && s.id !== shown?.id ? s : null;
    render();
  };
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
  sheet.appendChild(timeEl('p', 'swhen', `${daySaid(T.startedAt(s))}, ${K.fmtCivil(new Date(T.startedAt(s)))}`));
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
/** A day as a person says it: Today, Yesterday, else its date. */
function daySaid(ms: number): string {
  const key = dayKey(ms);
  if (key === dayKey(Date.now())) return 'Today';
  if (key === dayKey(Date.now() - DAY * 1000)) return 'Yesterday';
  return K.fmtDate(new Date(ms), new Date().getFullYear());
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
