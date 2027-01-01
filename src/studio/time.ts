// Time: a page of its own, opened from Home's head (DESIGN.md, "Time"). Days go down, hours go across,
// and every session is a mark where it happened. Three distances: Days, Year, All. Over it, one sheet
// at a time: a day's sessions, or a session's page. Intentions (outlined, after today) come later.
import { $, closest, copyText, el, fail, reducedMotion } from '../dom.ts';
import { Said } from '../errors.ts';
import { ICONS } from '../icons.ts';
import { civil, type Days, type Month, only, type Sit, workOut } from '../time/days.ts';
import { amend, forget, keep, onKept, sessions } from '../time/db.ts';
import { listsOf, matches, termsOf, wordsOf } from '../time/find.ts';
import {
  dayAt,
  distanceOf,
  type Laid,
  layOut,
  onScreen,
  SCALE_SAID,
  SCALES,
  type Scale,
  scaleAt,
  scalesFor,
  settleAt,
  yAt,
} from '../time/layout.ts';
import { sameSessions } from '../time/same.ts';
import type * as T from '../time/session.ts';
import { countSaid, dayName, listSaid, MONTHS, totalSaid, whenSaid } from '../time/words.ts';
import { notePlace, type TimePlace } from './nav.ts';
import { onOthers, others, othersSettled, readOthers } from './others.ts';
import { playerOpen } from './player.ts';
import { pushUndo } from './store.ts';
import { drawHours, drawRows, paint, type Rows, type Shown, sizeCanvas } from './time-draw.ts';
import { installGestures } from './time-gesture.ts';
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

// ---------- Find ----------
/** The words of every session, built when Find first needs them; other sessions, other words. */
let index: { days: Days; words: string[] } | null = null;
/** What is found, for these words of these sessions. */
let finds: { days: Days; said: string; found: Days } | null = null;
/** Where one was when Find opened. */
let wasAt: { scale: Scale; at: number | null } | null = null;
function wordsNow(days: Days): string[] {
  if (index?.days !== days) index = { days, words: days.sits.map(wordsOf) };
  return index.words;
}
/** All of it, or only what is found. */
function shownDays(days: Days): Days {
  if (place.find === null) index = null;
  const terms = termsOf(place.find ?? '');
  if (!terms.length) {
    finds = null;
    return days;
  }
  const said = terms.join(' ');
  if (finds?.days !== days || finds.said !== said) {
    const words = wordsNow(days);
    finds = { days, said, found: only(days, (_, i) => matches(words[i] ?? '', terms)) };
  }
  return finds.found;
}
const query = (): HTMLInputElement => $('timeQ');
/** The list of what there is to find, made for these sessions. */
let listed: Days | null = null;
/** Made before other apps had answered: its lines have no numbers yet. */
let unsure = false;
/** A finger or the mouse is down on the list, which is then left as it is. */
let onList = false;
/** The head and the field, as `find` says. */
function drawFind(days: Days): void {
  const q = place.find;
  const root = $('time');
  const asking = q !== null && !termsOf(q).length;
  root.classList.toggle('finding', q !== null);
  root.classList.toggle('asking', asking);
  root.classList.toggle('found', q !== null && !asking);
  const button = $('timeFind');
  const label = q === null ? 'Find' : 'Close Find';
  if (button.getAttribute('aria-label') !== label) {
    button.setAttribute('aria-label', label);
    button.title = label;
    button.innerHTML = q === null ? ICONS.find : ICONS.close;
  }
  const input = query();
  input.hidden = q === null;
  if (q !== null && input.value !== q) input.value = q;
  const ask = $('timeAsk');
  ask.hidden = !asking;
  // the number found is said as it changes, while Find is open
  $('timeSum').setAttribute('aria-live', q === null ? 'off' : 'polite');
  // made once for these sessions, and kept while hidden: clearing the field is a keystroke too
  const settled = othersSettled();
  if (asking && (listed !== days || unsure === settled) && !(onList && listed)) {
    listed = days;
    unsure = !settled;
    const held = ask.contains(document.activeElement)
      ? (document.activeElement as HTMLElement).dataset['q']
      : undefined;
    ask.replaceChildren(
      ...listsOf(days.sits, wordsNow(days)).flatMap((list) => [
        el('h3', null, list.head),
        ...list.items.map((x) => {
          const b = el('button');
          b.type = 'button';
          b.dataset['q'] = x.said;
          b.append(el('span', null, x.said), el('span', null, settled ? x.n.toLocaleString('en') : ''));
          return b;
        }),
      ]),
    );
    if (held !== undefined)
      [...ask.querySelectorAll('button')].find((b) => b.dataset['q'] === held)?.focus({ preventScroll: true });
  }
}
/** Made again from the place, nothing kept of where it was scrolled. */
function afresh(): void {
  v = null;
  sheetFor = '';
  renderTime();
}
/** Written once it has settled. */
function noteSoon(): void {
  clearTimeout(noting);
  noting = window.setTimeout(note, 400);
}
function openFind(): void {
  finishMotion();
  if (!v) return;
  if (place.sel !== null || place.day !== null) shut(false);
  if (!v) return;
  wasAt = { scale: v.laid.scale, at: atEnd() ? null : v.days.first + dayAt(v.laid, scroller().scrollTop) };
  moved_ = true;
  place.find = '';
  renderTime();
  $('timeAsk').scrollTop = 0;
  // in the press itself, or a phone raises no keyboard
  query().focus({ preventScroll: true });
  noteSoon();
}
/** Back to where one was; after a reload there is no "was", and the day at the top stays. */
function closeFind(): void {
  finishMotion();
  if (place.find === null) return;
  shut(false);
  place.find = null;
  if (wasAt) {
    place.scale = wasAt.scale;
    place.at = wasAt.at;
  }
  wasAt = null;
  query().value = '';
  query().blur();
  moved_ = true;
  afresh();
  note();
  $('timeFind').focus({ preventScroll: true });
}
/** What was typed, or a listed line pressed: the latest found, in Days. */
function find(said: string): void {
  finishMotion();
  if (place.find === null || said === place.find) return;
  const same = termsOf(said).join(' ') === termsOf(place.find).join(' ');
  if (place.sel !== null || place.day !== null) shut(false);
  place.find = said;
  if (!same) {
    moved_ = true;
    place.scale = 'days';
    place.at = null;
    afresh();
  }
  noteSoon();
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
  // under two fingers nothing else draws: what came in meanwhile is drawn when they lift
  if (pinch) return;
  motion?.();
  const all = daysNow();
  const root = $('time');
  const field = $('timeField');
  if (!all) return;
  drawFind(all);
  const days = shownDays(all);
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
  const key = [scale, W, H, k, days.first, days.N, days.found, over].join();
  const z = zones();
  const nowH = civil(Date.now(), z.phone, z.phone, z.bad).h;
  const laid: Laid = v && v.days === days && laidFor === key ? v.laid : layOut(days, scale, H, k);
  const moved = !v || v.days !== days || laidFor !== key;
  if (!v || v.W !== W || v.H !== H) dpr = sizeCanvas($('timeCanvas'), W, H);
  laidFor = key;
  const day = place.day === null ? null : place.day - days.first;
  v = { days, laid, W, H, G, R, k, nowH, sel: place.sel && standOf(all, place.sel), day };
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

/** At All with nothing to scroll to: a sheet's room under it makes it longer than the screen. */
const allShown = (): boolean => !!v && v.laid.scale === 'all' && v.laid.full + over <= v.H + 1;
const unname = (): void => {
  $('timeAt').hidden = true;
};
/** Draw what is near the scroll, and the words of the head. */
function draw(force: boolean): void {
  if (!v) return;
  const s = scroller().scrollTop;
  // with all of All on the screen, a finger slid on it names places and scrolls nothing
  scroller().classList.toggle('far', allShown());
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
  if (days.found) {
    // no title: the field is the head then, with the count and hours of all found under it
    title = '';
  } else if (laid.scale === 'days') {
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
  const any = (daysNow()?.sits.length ?? 0) > 0;
  setText($('timeTitle'), title);
  // until theirs are settled, no count and no "none" is a claim
  const settled = othersSettled();
  const none = days.found ? '' : 'No sessions';
  setText($('timeSum'), any && settled ? (n ? `${countSaid(n)}, ${totalSaid(secs)}` : none) : '');
  const nothing = !any
    ? 'Nothing yet. What you play is kept here.'
    : days.found && !days.sits.length
      ? `Nothing with “${place.find?.trim()}”.`
      : '';
  // not over the list of what there is to find
  setText($('timeNone'), settled && !$('time').classList.contains('asking') ? nothing : '');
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
/** A change of distance on its way: finished at once when something else needs the page. */
let motion: (() => void) | null = null;
/** Two fingers down: where it began, where it is, and the day kept under them. */
let pinch: { from: number; t: number; d: number; y: number; raf: number } | null = null;
function finishMotion(): void {
  if (pinch) {
    cancelAnimationFrame(pinch.raf);
    pinch = null;
    stopped();
  }
  motion?.();
}
function stopped(): void {
  $('time').classList.remove('moving');
  rows.held = [];
  rowsFor = '';
  laidFor = '';
}
/** One picture of it, at distance `t`, with day `d` `y` pixels down. */
function frame(t: number, d: number, y: number): void {
  if (!v) return;
  const laid = layOut(v.days, t, v.H, v.k);
  v = { ...v, laid };
  $('timeAll').style.height = `${Math.max(1, laid.full + over)}px`;
  scroller().scrollTop = yAt(laid, d) - y;
  draw(true);
}
/** From distance `t0` to `t1`, day `d` going from `y0` to `y1` down the screen. Each picture is of the
 * time it is drawn, so a slow one drops some and none waits. With reduced motion, a cut. */
function move(t0: number, t1: number, d: number, y0: number, y1: number, then?: () => void): void {
  let raf = 0;
  unname();
  const done = (): void => {
    cancelAnimationFrame(raf);
    motion = null;
    frame(t1, d, y1);
    stopped();
    // left on the way: the place is as it was last written, not where a hidden page says
    if (!v || !$('timeField').clientWidth) return;
    place.scale = scaleAt(t1);
    place.at = v && !atEnd() ? v.days.first + dayAt(v.laid, scroller().scrollTop) : null;
    renderTime();
    note();
    then?.();
  };
  if (reducedMotion() || Math.abs(t1 - t0) < 0.001) {
    done();
    return;
  }
  motion = done;
  $('time').classList.add('moving');
  const long = 420 + 160 * Math.abs(t1 - t0);
  const began = performance.now();
  const step = (now: number): void => {
    const u = Math.max(0, Math.min(1, (now - began) / long));
    if (u >= 1) {
      done();
      return;
    }
    const k = u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2;
    frame(t0 + (t1 - t0) * k, d, y0 + (y1 - y0) * k);
    raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
}
/** Go to a distance, with day `d` (a row, or part way down one) `at` pixels down. */
function to(scale: Scale, d: number, at = 0, then?: () => void): void {
  finishMotion();
  if (!v) return;
  moved_ = true;
  const s = scroller().scrollTop;
  const there = layOut(v.days, scale, v.H, v.k);
  const s1 = Math.max(0, Math.min(yAt(there, d) - at, there.full + over - v.H));
  // what moves from here to there is a day on the screen now: the one asked for, else the middle one
  let a = d;
  if (yAt(v.laid, a) < s || yAt(v.laid, a) > s + v.H) a = dayAt(v.laid, s + v.H / 2);
  move(v.laid.t, distanceOf(scale), a, yAt(v.laid, a) - s, yAt(there, a) - s1, then);
}
const toEnd = (scale: Scale): void => {
  if (v) to(scale, v.days.N - 0.001, v.H);
};
/** Two fingers: the day under them stays under them. */
function grab(y: number, on: EventTarget[]): boolean {
  finishMotion();
  if (!v || scalesFor(v.days.N).length < 2 || $('time').classList.contains('asking')) return false;
  moved_ = true;
  pinch = { from: v.laid.t, t: v.laid.t, d: dayAt(v.laid, scroller().scrollTop + y), y, raf: 0 };
  rows.held = on;
  $('time').classList.add('moving');
  return true;
}
function spread(by: number, y: number): void {
  if (!v || !pinch) return;
  const p = pinch;
  p.t = Math.max(SCALES.length - scalesFor(v.days.N).length, Math.min(2, p.from + by));
  p.y = y;
  // with reduced motion nothing follows the fingers; letting go cuts
  if (reducedMotion() || p.raf) return;
  // one picture at a time, of where the fingers are by then
  p.raf = requestAnimationFrame(() => {
    p.raf = 0;
    if (pinch === p) frame(p.t, p.d, p.y);
  });
}
function release(): void {
  const p = pinch;
  if (!v || !p) return;
  cancelAnimationFrame(p.raf);
  pinch = null;
  rows.held = [];
  const t = settleAt(p.from, p.t, scalesFor(v.days.N).length);
  move(reducedMotion() ? t : p.t, t, p.d, p.y, p.y);
}
/** The place under a finger or a pointer, named: its month at All, its date nearer. */
function nameAt(y: number): void {
  if (!v) return;
  const { days, laid, H } = v;
  const date = new Date((days.first + Math.floor(dayAt(laid, y + scroller().scrollTop))) * DAY_MS);
  const m = MONTHS[date.getUTCMonth()] ?? '';
  const at = $('timeAt');
  at.hidden = false;
  at.style.transform = `translateY(${Math.max(0, Math.min(H, y))}px)`;
  at.classList.toggle('low', y < 70);
  setText(
    at.firstElementChild as HTMLElement,
    laid.scale === 'all' ? `${m} ${date.getUTCFullYear()}` : `${m.slice(0, 3)} ${date.getUTCDate()}`,
  );
}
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
  finishMotion();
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
  finishMotion();
  closeFind();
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
/** Of all of them: one open is not lost when what is written of it leaves what is found. */
function sitById(id: string): Sit | undefined {
  const days = v && daysNow();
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
  const was = box.classList.contains('open');
  box.classList.add('open');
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
  if (!box.classList.contains('open')) return;
  box.classList.remove('open');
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
/** Esc: a session (back to its day, when it came from there), then the day, then Find. Whether there was one. */
export function closeSheet(): boolean {
  if (!sheet().classList.contains('open')) {
    if (place.find === null) return false;
    closeFind();
    return true;
  }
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
  finishMotion();
  ui.view = 'time';
  place = { ...p };
  // drawn afresh for the place: nothing of where it was scrolled before is kept
  v = null;
  sheetFor = '';
  scalesSaid = '';
  listed = null;
  if (place.find === null) wasAt = null;
  over = 0;
  fromDay = null;
  moved_ = false;
  stale = false;
  $('time').classList.remove('opened');
  sheet().classList.remove('open');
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
      to('days', m.d, 0, () => {
        let d = m.d;
        while (v && d < m.end && !v.days.form[d]) d++;
        focusRow(d < m.end ? `d${d}` : 'today');
      });
    },
    goYear: (y) => {
      to('year', y.d, 0, () => focusRow(`year${y.d}`));
    },
    held: [],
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
      // what was named under the pointer is no longer there
      unname();
      // while the distance changes, each picture draws itself
      if (!v || ui.view !== 'time' || motion || pinch) return;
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
  installGestures($('time'), s, {
    begin: grab,
    pinch: spread,
    settle: release,
    far: () => !motion && !pinch && allShown(),
    near: () => !motion && !pinch && !!v && v.laid.scale !== 'days',
    name: nameAt,
    unname,
    go: (y) => {
      if (v) near(dayAt(v.laid, y + s.scrollTop));
    },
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
  $('timeFind').addEventListener('click', () => (place.find === null ? openFind() : closeFind()));
  query().addEventListener('input', () => find(query().value));
  // the keyboard's own search key puts it away
  query().addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.isComposing) query().blur();
  });
  const ask = $('timeAsk');
  for (const type of ['touchstart', 'mousedown'])
    ask.addEventListener(
      type,
      () => {
        onList = true;
      },
      { passive: true },
    );
  // not pointerup: a finger that scrolls the list is still down when the pointer is cancelled
  for (const type of ['touchend', 'touchcancel', 'mouseup'])
    window.addEventListener(type, () => {
      if (!onList) return;
      onList = false;
      // after the press this ends
      window.setTimeout(() => {
        if (ui.view === 'time' && unsure && othersSettled()) renderTime();
      });
    });
  $('timeAsk').addEventListener('click', (e) => {
    const said = closest(e.target, 'button')?.dataset['q'];
    if (said === undefined) return;
    query().blur();
    find(said);
    // the line pressed is hidden now: the keyboard goes to what it found
    scroller().focus({ preventScroll: true });
  });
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
