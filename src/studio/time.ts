// Time: a page of its own, opened from Home's head (DESIGN.md, "Time"). Days go down, hours go across,
// and every session is a mark where it happened. Three distances: Days, Year, All. Over it, one sheet
// at a time: a day's sessions, or a session's page. Intentions (outlined, after today) come later.
import { $, closest, copyText, fail, reducedMotion } from '../dom.ts';
import { Said } from '../errors.ts';
import { civil, type Days, type Month, type Sit, workOut } from '../time/days.ts';
import { amend, forget, keep, onKept, sessions } from '../time/db.ts';
import { dayAt, type Laid, layOut, onScreen, SCALE_SAID, SCALES, type Scale, scalesFor, yAt } from '../time/layout.ts';
import { sameSessions } from '../time/same.ts';
import type * as T from '../time/session.ts';
import { countSaid, dayName, listSaid, MONTHS, totalSaid, whenSaid } from '../time/words.ts';
import { notePlace, type TimePlace } from './nav.ts';
import { onOthers, others, othersSettled, readOthers } from './others.ts';
import { playerOpen } from './player.ts';
import { pushUndo } from './store.ts';
import { drawHours, drawRows, paint, type Rows, type Shown, sizeCanvas } from './time-draw.ts';
import { appsOf, dayPage, sessionPage } from './time-sheet.ts';
import { exportSession } from './transfer.ts';
import { ui } from './ui.ts';
import { zones } from './zones.ts';

const DAY_MS = 86_400_000;

/** Ours, read from the store when Time opens and after a change (theirs: others.ts); null until read. */
let ours: T.Session[] | null = null;
/** All of it by the day, worked out once for each pair of lists, zone and today. */
let worked: { ours: T.Session[]; theirs: unknown; zone: string; today: number; days: Days } | null = null;
/** The session as Time last wrote it (its notes): heard back, it is Time's own write, not a play's. */
let mine: T.Session | null = null;

function daysNow(): Days | null {
  if (!ours) return null;
  const theirs = others();
  const z = zones();
  const now = Date.now();
  const today = civil(now, z.phone, z.phone, z.bad).day;
  if (worked?.ours !== ours || worked.theirs !== theirs || worked.zone !== z.phone || worked.today !== today)
    worked = {
      ours,
      theirs,
      zone: z.phone,
      today,
      days: workOut(sameSessions(ours, theirs), z.phone, now, z.bad),
    };
  return worked.days;
}

// ---------- the place ----------
/** Where one is in Time: what is kept on the history, and what coming back finds. */
let place: TimePlace = { view: 'time', scale: 'days', at: null, day: null, sel: null, find: null };
export const timePlace = (): TimePlace => ({ ...place });
let noting = 0;
const note = (): void => notePlace(timePlace());

// ---------- the page as it stands ----------
let v: Shown | null = null;
let dpr = 1;
/** Where the canvas was last painted from. */
let painted = 0;
/** The layout was made for this. */
let laidFor = '';
/** Rows are made for this: other data, size or hour draws them again. */
let rowsFor = '';
let rows: Rows;
/** Room under the last row, so that a day can be brought above a sheet. */
let over = 0;
/** The person has moved in Time since it was shown: until others are settled, only then is `place.at` theirs. */
let moved_ = false;
/** A pointer went down on the list, so the click after it points at a place. */
let pointed = false;
/** The sheet was left as it was because a field of it was being typed in. */
let stale = false;
/** What the sheet shows now, so that drawing again does not make it again (nor take the typing). */
let sheetFor = '';
/** Where the day's list was scrolled, and which was pressed, when a session was opened from it. */
let fromDay: { top: number; index: number } | null = null;
/** A day's list, made again: where to put it. */
let backAt: { top: number; index: number } | null = null;

const scroller = (): HTMLElement => $('timeScroll');
const atEnd = (): boolean => !!v && scroller().scrollTop + v.H >= v.laid.full - 60;

/** How much larger the text is than the design's, and what the system adds by itself (Android's text size). */
function textScale(): { k: number; zoom: number } {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:absolute;visibility:hidden;font:100px/1 sans-serif;width:max-content';
  probe.textContent = 'M';
  $('time').append(probe);
  const zoom = probe.offsetHeight / 100 || 1;
  probe.remove();
  return { k: parseFloat(getComputedStyle(document.documentElement).fontSize) / 16 || 1, zoom };
}

/** Lay out, draw, and say where one is. Cheap when nothing changed: layout once per size, text and distance. */
export function renderTime(): void {
  const days = daysNow();
  const root = $('time');
  const field = $('timeField');
  if (!days) return;
  const { k: css, zoom } = textScale();
  const k = css * zoom;
  root.style.setProperty('--k', String(css));
  root.classList.toggle('broad', root.clientWidth >= 700);
  const scales = scalesFor(days.N);
  // until others are settled the place is not changed: they may bring the days it is about
  const settled = othersSettled();
  const scale = scales.includes(place.scale) ? place.scale : (scales.at(-1) ?? 'days');
  if (settled) place.scale = scale;
  const own = settled || moved_;
  // where one is, before anything moves: the place kept, or what is at the top now
  const keptAt = own && v?.laid.tops.length && !atEnd() ? v.days.first + dayAt(v.laid, scroller().scrollTop) : null;
  const end = own && v ? atEnd() : place.at === null;
  const W = field.clientWidth;
  const H = field.clientHeight;
  if (!W || !H) return;
  const G = Math.round(82 * (k > 1 ? 1.25 : 1));
  const R = Math.max(14, Math.round((W - G) / 25));
  const key = [scale, W, H, k, days.first, days.N, over].join();
  const z = zones();
  const nowH = civil(Date.now(), z.phone, z.phone, z.bad).h;
  const laid: Laid = v && v.days === days && laidFor === key ? v.laid : layOut(days, scale, H, k);
  const moved = !v || v.days !== days || laidFor !== key;
  if (!v || v.W !== W || v.H !== H) dpr = sizeCanvas($('timeCanvas'), W, H);
  laidFor = key;
  const day = place.day === null ? null : place.day - days.first;
  v = { days, laid, W, H, G, R, k, nowH, sel: place.sel && standOf(days, place.sel), day };
  root.style.setProperty('--g', `${G}px`);
  root.style.setProperty('--r', `${R}px`);
  $('timeAll').style.height = `${Math.max(1, laid.full + over)}px`;
  if (rowsFor !== key || moved) {
    rowsFor = key;
    for (const n of rows.pool.values()) n.remove();
    rows.pool.clear();
    drawHours($('timeHours'), v);
  }
  if (moved) {
    if (end) scroller().scrollTop = laid.full;
    else {
      const at = keptAt ?? place.at ?? days.first;
      scroller().scrollTop = yAt(laid, at - days.first);
    }
  }
  draw(true);
  drawSheet();
}
/** The session that stands for `id` now: itself, or the one it is another app's record of. */
function standOf(days: Days, id: string): string | null {
  return (days.sits.find((s) => s.id === id) ?? days.sits.find((s) => s.also.some((x) => x.id === id)))?.id ?? null;
}

/** Draw what is near the scroll, and the words of the head. */
function draw(force: boolean): void {
  if (!v) return;
  const s = scroller().scrollTop;
  if (force || Math.abs(s - painted) > v.H * 0.7) {
    painted = s;
    paint($('timeCanvas'), v, dpr, s);
  }
  drawRows(v, rows, s);
  say(s);
}
const setText = (n: HTMLElement, t: string): void => {
  if (n.textContent !== t) n.textContent = t;
};
/** The head: where one is, and how many and how long there. */
function say(s: number): void {
  if (!v) return;
  const { days, laid, H } = v;
  const { months, years, N } = days;
  let a = 0;
  let b = N;
  let title: string;
  const monthAt = (d: number): Month => months.findLast((m) => m.d <= d) ?? (months[0] as Month);
  const short = (d: number): string => {
    const m = monthAt(d);
    return `${(MONTHS[m.m] ?? '').slice(0, 3)} ${m.y}`;
  };
  if (laid.scale === 'days') {
    const m = monthAt(Math.floor(dayAt(laid, s + 4)));
    title = `${MONTHS[m.m]} ${m.y}`;
    a = m.d;
    b = m.end;
  } else if (laid.scale === 'year') {
    [a, b] = onScreen(laid, s, H);
    const y = years.find((x) => Math.abs(x.d - a) < 4 && Math.abs(x.end - b) < 5);
    if (y) {
      a = y.d;
      b = y.end;
      title = String(y.y);
    } else title = short(a) === short(b - 1) ? short(a) : `${short(a)} to ${short(b - 1)}`;
  } else {
    const first = years[0]?.y;
    const last = years.at(-1)?.y;
    title = first === last ? String(first) : `${first} to ${last}`;
  }
  const n: number = (days.from[b] ?? 0) - (days.from[a] ?? 0);
  let secs = 0;
  for (let d = a; d < b; d++) secs += days.secs[d] ?? 0;
  const any = days.sits.length > 0;
  setText($('timeTitle'), title);
  // until theirs are settled, no count and no "none" is a claim
  const settled = othersSettled();
  setText($('timeSum'), any && settled ? (n ? `${countSaid(n)}, ${totalSaid(secs)}` : 'No sessions') : '');
  setText($('timeNone'), any || !settled ? '' : 'Nothing yet. What you play is kept here.');
  $('timeToday').classList.toggle('on', !atEnd());
  sayScales();
}
let scalesSaid = '';
function sayScales(): void {
  if (!v) return;
  const scales = scalesFor(v.days.N);
  const shown = v.laid.scale;
  const key = `${scales.length}:${shown}`;
  if (key === scalesSaid) return;
  scalesSaid = key;
  const box = $('timeScales');
  const had = box.contains(document.activeElement);
  box.replaceChildren(
    ...(scales.length < 2 ? [] : scales).map((x) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', String(x === shown));
      b.tabIndex = x === shown ? 0 : -1;
      b.dataset['scale'] = x;
      b.textContent = SCALE_SAID[x];
      return b;
    }),
  );
  if (had) box.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
}

// ---------- moving ----------
/** Go to a distance, with day `d` (a row, or part way down one) `at` pixels down. */
function to(scale: Scale, d: number, at = 0): void {
  if (!v) return;
  moved_ = true;
  place.scale = scale;
  place.at = v.days.first + d;
  const laid = layOut(v.days, scale, v.H, v.k);
  // set before drawing, which then keeps it
  v = { ...v, laid };
  laidFor = [scale, v.W, v.H, v.k, v.days.first, v.days.N, over].join();
  rowsFor = '';
  $('timeAll').style.height = `${Math.max(1, laid.full + over)}px`;
  scroller().scrollTop = yAt(laid, d) - at;
  renderTime();
  note();
}
const toEnd = (scale: Scale): void => {
  if (!v) return;
  to(scale, v.days.N - 0.001, v.H);
  place.at = null;
  note();
};
/** The days round a place pointed at: its month from the top, or the day itself where the month is longer than the screen. */
function near(d: number): void {
  if (!v) return;
  const m = v.days.months.findLast((x) => x.d <= d);
  if (!m) return;
  const day = Math.floor(d);
  const laid = layOut(v.days, 'days', v.H, v.k);
  const far = yAt(laid, day) - yAt(laid, m.d) > v.H * 0.75;
  to('days', far ? day : m.d, far ? v.H * 0.4 : 0);
}
function focusRow(key: string): void {
  (rows.pool.get(key)?.querySelector('button') ?? scroller()).focus({ preventScroll: true });
}
/** Days, Year or All, by its button or + and -. */
function toScale(scale: Scale): void {
  if (!v || scale === v.laid.scale) return;
  const s = scroller().scrollTop;
  if (atEnd() && scale !== 'all') toEnd(scale);
  else if (scale === 'days') {
    if (v.laid.scale === 'all') toEnd(scale);
    else near(dayAt(v.laid, s + v.H * 0.4));
  } else if (scale === 'all') to('all', 0);
  else if (v.laid.scale === 'all') toEnd(scale);
  else toYear(s);
}
function toYear(s: number): void {
  if (!v) return;
  const y = new Date((v.days.first + Math.floor(dayAt(v.laid, s + 4))) * DAY_MS).getUTCFullYear();
  to('year', v.days.years.find((x) => x.y === y)?.d ?? 0);
}
/** + and - from the keyboard: one step nearer or further. */
export function stepScale(by: 1 | -1): void {
  if (!v) return;
  const scales = scalesFor(v.days.N);
  const next = scales[scales.indexOf(v.laid.scale) - by];
  if (next) toScale(next);
}
function goToday(): void {
  if (!v) return;
  moved_ = true;
  const s = scroller();
  if (reducedMotion()) s.scrollTop = v.laid.full;
  else {
    // from far off, the last two screens are what is seen moving
    if (v.laid.full - s.scrollTop > v.H * 4) s.scrollTop = v.laid.full - v.H * 2;
    s.scrollTo({ top: v.laid.full, behavior: 'smooth' });
  }
}

// ---------- the sheet ----------
const sheet = (): HTMLElement => $('timeSheet');
function sitById(id: string): Sit | undefined {
  const days = v?.days;
  if (!days) return undefined;
  const stand = standOf(days, id);
  return days.sits.find((s) => s.id === stand);
}
const sitsOf = (days: Days, d: number): Sit[] => days.sits.slice(days.from[d], days.from[d + 1]);

/** What a session's page was made from. */
const sheetKey = (s: Sit): string => JSON.stringify([s.s, s.also, s.secs, place.day !== null]);
/** The id of what the sheet shows, while a field of it has the keyboard. */
function typingIn(): string | undefined {
  const at = document.activeElement;
  return sheet().contains(at) && closest(at, 'input,textarea') ? sheet().dataset['id'] : undefined;
}
/** Make the sheet what the place says: a session's page, a day's list, or none. */
function drawSheet(): void {
  if (!v) return;
  const { days } = v;
  let sit = place.sel ? sitById(place.sel) : undefined;
  stale = false;
  // a session gone while it is being written about: left until the field is, so that nothing typed is lost
  if (place.sel && !sit && typingIn() === place.sel) {
    stale = true;
    return;
  }
  if (place.sel && !sit) {
    // not dropped until both lists are read: a reload has neither at first
    if (!othersSettled()) {
      shutSheet();
      return;
    }
    place.sel = null;
    note();
  }
  const d = place.day === null ? null : place.day - days.first;
  const list = d !== null && d >= 0 && d < days.N ? sitsOf(days, d) : [];
  // a day of one session is that session
  if (!sit && list.length === 1) sit = list[0];
  if (!sit && !list.length) {
    if (othersSettled()) place.day = null;
    shutSheet();
    return;
  }
  const key = sit ? sheetKey(sit) : JSON.stringify([d, list.map((x) => [x.s, x.also.length])]);
  if (key === sheetFor) {
    raise(false);
    return;
  }
  // not under the typing: it is drawn once the field is left
  if (sit && typingIn() === sit.id) {
    stale = true;
    return;
  }
  const fresh = sheet().dataset['id'] !== (sit?.id ?? `day ${d}`);
  sheetFor = key;
  const box = sheet();
  box.textContent = '';
  box.dataset['id'] = sit?.id ?? `day ${d}`;
  box.classList.toggle('session', !!sit);
  box.setAttribute('aria-label', sit ? 'Session' : 'A day');
  if (sit) {
    const one = sit;
    const today = days.first + days.today;
    const dayOf = sitsOf(days, one.day - days.first);
    sessionPage(box, one, {
      close: () => shut(true),
      // the place says whether it came from a day's list, so a reload keeps the way back
      back:
        place.day !== null && dayOf.length > 1
          ? { said: `Back to ${dayName(one.day, today, false)}`, run: backToDay }
          : undefined,
      say: (f, what) => write(one, f, what),
      remove,
      exportIt: (s) => exportSession(current(s)),
    });
  } else {
    const buttons = dayPage(box, list, days.first + days.today, days.secs[d ?? 0] ?? 0, {
      open: (s) => {
        fromDay = { top: sheet().scrollTop, index: list.indexOf(s) };
        place.sel = s.id;
        note();
        renderTime();
        sheet().querySelector<HTMLElement>('h3, input, button')?.focus({ preventScroll: true });
      },
      close: () => shut(true),
    });
    if (backAt) {
      box.scrollTop = backAt.top;
      buttons[backAt.index]?.focus({ preventScroll: true });
    }
  }
  if (fresh && !backAt) box.scrollTop = 0;
  backAt = null;
  raise(fresh);
}
/** The sheet up, and its day's row in sight above it. */
function raise(fresh: boolean): void {
  if (!v) return;
  const box = sheet();
  const root = $('time');
  const was = box.classList.contains('on');
  box.classList.add('on');
  root.classList.add('opened');
  if (was && !fresh) return;
  const want = root.clientWidth < 700 ? Math.max(0, box.offsetHeight - $('timeFoot').offsetHeight) : 0;
  if (want !== over) {
    over = want;
    renderTime();
    if (!v) return;
  }
  const d = place.day !== null ? place.day - v.days.first : (sitById(place.sel ?? '')?.day ?? NaN) - v.days.first;
  if (!Number.isFinite(d) || place.scale !== 'days') return;
  const s = scroller();
  const y = (v.laid.tops[d + 1] ?? 0) - s.scrollTop;
  const top = (v.laid.tops[d] ?? 0) - s.scrollTop;
  const room = v.H - over;
  if (y > room - 4 || top < 0)
    s.scrollTo({ top: s.scrollTop + y - room + 8, behavior: reducedMotion() ? 'auto' : 'smooth' });
}
function shutSheet(): void {
  sheetFor = '';
  const box = sheet();
  if (!box.classList.contains('on')) return;
  box.classList.remove('on');
  delete box.dataset['id'];
  $('time').classList.remove('opened');
  if (over) {
    over = 0;
    renderTime();
  }
}
/** Close the sheet; `focus`: the keyboard goes to the day it was of. */
function shut(focus: boolean): void {
  const d = v && place.day !== null ? place.day - v.days.first : null;
  place.day = null;
  place.sel = null;
  fromDay = null;
  note();
  renderTime();
  shutSheet();
  if (focus && d !== null) rows.pool.get(`d${d}`)?.querySelector('button')?.focus({ preventScroll: true });
}
function backToDay(): void {
  backAt = fromDay;
  fromDay = null;
  place.sel = null;
  note();
  renderTime();
}
/** A day pressed: its one session's page, or its sessions. */
function openDay(d: number): void {
  if (!v) return;
  const list = sitsOf(v.days, d);
  fromDay = null;
  place.day = v.days.first + d;
  place.sel = list.length === 1 ? (list[0]?.id ?? null) : null;
  note();
  sheetFor = '';
  renderTime();
  raise(true);
  sheet().querySelector<HTMLElement>('h3, button')?.focus({ preventScroll: true });
}
/** Esc: a session (back to its day, when it came from there), then the day. Whether there was one. */
export function closeSheet(): boolean {
  if (!sheet().classList.contains('on')) return false;
  const d = v && place.day !== null ? place.day - v.days.first : null;
  if (v && place.sel && d !== null && (v.days.form[d] ?? 0) > 1) backToDay();
  else shut(true);
  return true;
}

// ---------- writing ----------
/** Write what Time writes of a session (`f`), over what is kept, and show it so. */
function write(sit: Sit, f: (k: T.Session) => T.Session, what: string): void {
  amend(sit.id, (k) => {
    mine = k ? f(k) : null;
    return mine;
  })
    .then((next) => {
      if (!next) {
        gone(sit, f, what);
        return;
      }
      if (!ours) return;
      // a page already behind (changed elsewhere) stays so, and is made again once left
      const before = daysNow()?.sits.find((x) => x.id === next.id);
      const current = !!before && sheetFor === sheetKey(before);
      ours = ours.map((x) => (x.id === next.id ? next : x));
      // the page says it already, and may be being typed in: it is not made again for this
      const now = daysNow()?.sits.find((x) => x.id === next.id);
      if (current && now) sheetFor = sheetKey(now);
      renderTime();
    })
    .catch((err: unknown) => {
      // not kept: what shows goes back to what is
      sheetFor = '';
      renderTime();
      fail(what, err);
    });
}
/** Written to a session deleted elsewhere: say so, with the words still to be had. They are not put in the
 * message, which a report can carry. */
function gone(sit: Sit, f: (k: T.Session) => T.Session, what: string): void {
  const was = sit.s as T.Session;
  const would = f(was);
  const words = would.notes !== was.notes ? would.notes : would.name !== was.name ? would.name : undefined;
  void reload();
  fail(
    what,
    new Said('The session was deleted elsewhere'),
    words
      ? {
          label: 'Copy what I wrote',
          run: () => {
            copyText(() => Promise.resolve(words)).catch((err: unknown) => fail('copy what you wrote', err));
          },
        }
      : undefined,
  );
}
/** The session as it is now: the page that asks may have been made before its last change. */
const current = (s: T.Session): T.Session => ours?.find((x) => x.id === s.id) ?? s;
/** Delete a session: its tombstone is kept, and Undo keeps it again. */
function remove(asked: T.Session): void {
  const sit = sitById(asked.id);
  const also = sit ? appsOf(sit.also) : [];
  forget(asked.id, Date.now())
    .then(() => {
      // read here, after any write begun before this one has landed
      const s = current(asked);
      if (ours) ours = ours.filter((x) => x.id !== s.id);
      place.sel = null;
      // back to the day it came from, while that still lists any
      backAt = fromDay;
      fromDay = null;
      note();
      renderTime();
      const said = also.length
        ? `Deleted. ${listSaid(also)} still ${also.length > 1 ? 'have' : 'has'} it.`
        : `Deleted ${s.name}, ${whenSaid(s, Date.now(), zones())}.`;
      pushUndo(said, () => {
        // brought back as a write later than its tombstone, so a merge keeps it (DESIGN.md, merge)
        keep({ ...s, written: Date.now() })
          .then(() => reload())
          .catch((err: unknown) => fail('keep the session again', err));
      });
    })
    .catch((err: unknown) => fail('delete the session', err));
}

// ---------- coming and going ----------
function reload(): Promise<void> {
  return sessions()
    .then((s) => {
      // an open session (playing now, here or in another tab) is not in Time until it ends
      ours = s.filter((x) => x.how !== null);
      if (ui.view === 'time') renderTime();
    })
    .catch((err: unknown) => fail('read the sessions kept here', err));
}
/** What came in from elsewhere (a sync, an import), read again. */
export const redrawTime = (): void => {
  void reload();
};
/** Show Time where it was left. */
export function showTime(p: TimePlace): void {
  ui.view = 'time';
  place = { ...p };
  // drawn afresh for the place: nothing of where it was scrolled before is kept
  v = null;
  sheetFor = '';
  scalesSaid = '';
  over = 0;
  fromDay = null;
  moved_ = false;
  stale = false;
  $('time').classList.remove('opened');
  sheet().classList.remove('on');
  render_();
  void readOthers();
  void reload();
  turn();
}
let render_ = (): void => {};
/** Today turns at midnight, on a return to the app, and when the phone's zone changes. */
let turning = 0;
function turn(): void {
  clearTimeout(turning);
  const now = new Date();
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
  turning = window.setTimeout(
    () => {
      if (ui.view === 'time') renderTime();
      turn();
    },
    midnight - now.getTime() + 500,
  );
}

/** Time hears what is kept, and what is pressed and scrolled on its page. `draw`: the app's render. */
export function installTime(draw_: () => void): void {
  render_ = draw_;
  rows = {
    box: $('timeRows'),
    pool: new Map(),
    openDay,
    pointed: () => pointed,
    // from a key or a screen reader: the keyboard goes with it, to the first row arrived at
    goMonth: (m) => {
      to('days', m.d);
      let d = m.d;
      while (v && d < m.end && !v.days.form[d]) d++;
      focusRow(d < m.end ? `d${d}` : 'today');
    },
    goYear: (y) => {
      to('year', y.d);
      focusRow(`year${y.d}`);
    },
  };
  // theirs read again, and changed (or read at last: none found is news)
  onOthers(() => {
    if (ui.view === 'time' && !playerOpen()) renderTime();
  });
  onKept((k) => {
    // still playing over it; or Time's own write (its notes)
    if (playerOpen() || k === mine || (!('deleted' in k) && k.how === null)) return;
    if (ui.view === 'time') void reload();
  });
  const s = scroller();
  s.addEventListener(
    'scroll',
    () => {
      if (!v || ui.view !== 'time') return;
      draw(false);
      // written once settled: a browser allows few rewrites in a while
      clearTimeout(noting);
      noting = window.setTimeout(() => {
        if (!v || ui.view !== 'time' || !(othersSettled() || moved_)) return;
        place.at = atEnd() ? null : v.days.first + dayAt(v.laid, s.scrollTop);
        note();
      }, 400);
    },
    { passive: true },
  );
  for (const type of ['pointerdown', 'touchstart', 'wheel', 'keydown'])
    s.addEventListener(
      type,
      () => {
        moved_ = true;
      },
      { passive: true },
    );
  s.addEventListener('pointerdown', () => {
    pointed = true;
  });
  s.addEventListener('pointercancel', () => {
    pointed = false;
  });
  // a pointer's press on Year or All is a place: its days
  s.addEventListener('click', (e) => {
    const place_ = pointed && e.detail !== 0;
    pointed = false;
    if (!v || v.laid.scale === 'days' || !place_) return;
    near(dayAt(v.laid, e.clientY - s.getBoundingClientRect().top + s.scrollTop));
  });
  $('timeScales').addEventListener('click', (e) => {
    const x = closest(e.target, 'button')?.dataset['scale'];
    const scale = SCALES.find((y) => y === x);
    if (scale) toScale(scale);
  });
  $('timeScales').addEventListener('keydown', (e) => {
    const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!by) return;
    const all = [...$('timeScales').children];
    const next = all[all.indexOf(e.target as Element) + by];
    if (!(next instanceof HTMLElement)) return;
    e.preventDefault();
    next.focus();
    next.click();
  });
  $('timeToday').addEventListener('click', goToday);
  // the page could not be made again while it was typed in: now it can (after the press that left it)
  sheet().addEventListener('focusout', () => {
    if (!stale) return;
    window.setTimeout(() => {
      if (stale && ui.view === 'time') renderTime();
    }, 300);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || ui.view !== 'time') return;
    renderTime();
    turn();
  });
  // turned, resized, or text made larger: laid out again, the same day at the top
  const again = new ResizeObserver(() => {
    // gone from view: give the canvas's memory back; shown again, it is drawn afresh
    if (!$('timeField').clientWidth) {
      const cv = $('timeCanvas') as HTMLCanvasElement;
      cv.width = 0;
      cv.height = 0;
      v = null;
    } else if (ui.view === 'time') renderTime();
  });
  again.observe($('timeField'));
  again.observe($('time'));
}
