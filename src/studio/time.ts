// Time: a page of its own, opened from Home's head (DESIGN.md, "Time"). One number says how near: All,
// Year, Month, Day, Session. At every distance earlier is above and later below. This file alone holds
// where one is (`place`), and the number between two distances lives only while it moves.
import { $, closest, copyText, el, fail, reducedMotion } from '../dom.ts';
import { Bug, Said } from '../errors.ts';
import { ICONS, iconButton } from '../icons.ts';
import { page, type Page as Shell } from '../pages.ts';
import { MONTHS } from '../score/names.ts';
import { civil, type Days, type Month, only, type Sit, workOut } from '../time/days.ts';
import { amend, forget, keep, onKept, sessions } from '../time/db.ts';
import { listsOf, matches, termsOf, wordsOf } from '../time/find.ts';
import {
  afterDelete,
  dayAt,
  distanceOf,
  endOf,
  fullOf,
  hoursTall,
  type Laid,
  layOut,
  onScreen,
  placeAt,
  type Ribbon,
  ribbonOf,
  SCALE_SAID,
  SCALES,
  type Scale,
  scaleAt,
  scrollFor,
  settleAt,
  stand,
  standOf,
  type View,
  yAt,
} from '../time/layout.ts';
import { sameSessions } from '../time/same.ts';
import type * as T from '../time/session.ts';
import {
  clockSaid,
  countSaid,
  listSaid,
  nothingMatches,
  numberSaid,
  totalSaid,
  WEEKDAYS,
  whenSaid,
} from '../time/words.ts';
import { notePlace, type TimePlace } from './nav.ts';
import { onOthers, others, othersSettled, readOthers } from './others.ts';
import { playerOpen } from './player.ts';
import { pushUndo } from './store.ts';
import { Closer } from './time-closer.ts';
import { drawHours, drawRows, paint, type Rows, type Shown, sizeCanvas } from './time-draw.ts';
import { installGestures } from './time-gesture.ts';
import { appsOf, sessionPage } from './time-page.ts';
import { exportSession } from './transfer.ts';
import { ui } from './ui.ts';
import { zones } from './zones.ts';

const DAY_MS = 86_400_000;

/** Ours, read from the store when Time opens and after a change (theirs: others.ts); null until read. */
let ours: T.Session[] | null = null;
/** All of it by the day, worked out once for each pair of lists, zone and today. */
let worked: { ours: T.Session[]; theirs: unknown; zone: string; today: number; days: Days } | null = null;
/** The session as Time last wrote it: heard back, it is Time's own write, not a play's. */
let mine: T.Session | null = null;

function daysNow(): Days | null {
  if (!ours) return null;
  const theirs = others();
  const z = zones();
  const now = Date.now();
  const today = civil(now, z.phone, z.phone, z.bad).day;
  if (worked?.ours !== ours || worked.theirs !== theirs || worked.zone !== z.phone || worked.today !== today)
    worked = { ours, theirs, zone: z.phone, today, days: workOut(sameSessions(ours, theirs), z.phone, now, z.bad) };
  return worked.days;
}

// ---------- Find ----------
/** The words of every session, built when Find first needs them; other sessions, other words. */
let index: { days: Days; words: string[] } | null = null;
/** What is found, for these words of these sessions. */
let finds: { days: Days; said: string; found: Days } | null = null;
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
/** Time's head: Find's field, Today and Find are its own. Made once, when first asked for. */
let headMade: (Shell & { today: HTMLButtonElement; findButton: HTMLButtonElement }) | undefined;
function head(): NonNullable<typeof headMade> {
  if (headMade) return headMade;
  const today = el('button', 'ttoday', 'Today');
  today.type = 'button';
  today.hidden = true;
  const findButton = iconButton('find', 'Find', () => (place.find === null ? openFind() : closeFind()));
  const made = page('time', {
    title: 'Time',
    find: { label: 'Find a session' },
    acts: [today, findButton],
    column: '100%',
  });
  today.addEventListener('click', goToday);
  headMade = { ...made, today, findButton };
  return headMade;
}
function query(): HTMLInputElement {
  const q = head().find;
  if (!q) throw new Bug('Time’s head has no field to find with');
  return q;
}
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
  const button = head().findButton;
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
  head().line.setAttribute('aria-live', q === null ? 'off' : 'polite');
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
          b.append(el('span', null, x.said), el('span', null, settled ? numberSaid(x.n) : ''));
          return b;
        }),
      ]),
    );
    if (held !== undefined)
      [...ask.querySelectorAll('button')].find((b) => b.dataset['q'] === held)?.focus({ preventScroll: true });
  }
}
function openFind(): void {
  finishMotion();
  if (!v) return;
  moved = true;
  place.find = '';
  renderTime();
  $('timeAsk').scrollTop = 0;
  // in the press itself, or a phone raises no keyboard
  query().focus({ preventScroll: true });
  noteSoon();
}
/** The session one is at stays the one one is at. */
function closeFind(): void {
  finishMotion();
  if (place.find === null) return;
  if (v) {
    const held = stand(v.days, place);
    const s = held && v.days.sits[held.i];
    if (s) place = { ...place, day: s.day, sel: s.id };
  }
  place.find = null;
  query().value = '';
  query().blur();
  moved = true;
  renderTime();
  note();
  head().findButton.focus({ preventScroll: true });
}
/** What was typed, or a listed line pressed: the latest found, at the distance one is at. Nothing found
 * leaves where one is. */
function find(said: string): void {
  finishMotion();
  if (place.find === null || said === place.find) return;
  const same = termsOf(said).join(' ') === termsOf(place.find).join(' ');
  place.find = said;
  const all = daysNow();
  if (!same && all && termsOf(said).length && shownDays(all).sits.length) {
    moved = true;
    place = { ...place, day: null, sel: null, y: 0 };
  }
  renderTime();
  noteSoon();
}

// ---------- the place ----------
/** Where one is in Time: what is kept on the history, and what coming back finds. */
let place: TimePlace = { view: 'time', scale: 'month', day: null, sel: null, y: 0, find: null };
export const timePlace = (): TimePlace => ({ ...place });
/** The person has moved in Time since it was shown: until others are settled, only then is the place theirs to keep. */
let moved = false;
let noting = 0;
function note(): void {
  clearTimeout(noting);
  if (ui.view !== 'time' || !(othersSettled() || moved)) return;
  notePlace(timePlace());
  sayHead();
}
/** Written once it has settled: a browser allows few rewrites in a while. */
function noteSoon(): void {
  clearTimeout(noting);
  noting = window.setTimeout(note, 400);
}
/** The head, said to a screen reader once the day or session it names has changed and settled. */
function sayHead(): void {
  const said =
    `${head().name.textContent} ${place.scale === 'session' || place.scale === 'day' ? head().line.textContent : ''}`.trim();
  const box = $('timeSaid');
  if (box.textContent !== said) box.textContent = said;
}

// ---------- the page as it stands ----------
interface Page {
  days: Days;
  W: number;
  H: number;
  G: number;
  R: number;
  k: number;
  nowH: number;
}
let v: Page | null = null;
let dpr = 1;
/** Month's marks and rows, as last drawn. */
let shown: Shown | null = null;
/** Where the canvas was last painted from. */
let painted = 0;
/** Month's rows are made for this: other data, size or text draws them again. */
let rowsFor = '';
let rows: Rows;
let closer: Closer;
/** The scroll this page itself last set: heard back, it is no move of the person's. */
let setAt = 0;
/** A pointer went down on the list, so the click after it points at a place. */
let pointed = false;
/** What fingers are on: it stays in the page, or their moving is no longer heard. */
let onPage: EventTarget[] = [];
/** Sessions' pages as they measure: what Session's heights are worked out from. */
const heights = new Map<string, number>();
let heightsAt = 0;
let ribbon: { days: Days; H: number; k: number; at: number; made: Ribbon } | null = null;

const scroller = (): HTMLElement => $('timeScroll');
function setScroll(y: number): void {
  const s = scroller();
  s.scrollTop = y;
  setAt = s.scrollTop;
}
function ribbonNow(p: Page): Ribbon {
  // on the way it is as it was when the way began: a page measured then is taken in on arriving
  const stale = !motion && ribbon?.at !== heightsAt;
  if (ribbon?.days !== p.days || ribbon.H !== p.H || ribbon.k !== p.k || stale)
    ribbon = { days: p.days, H: p.H, k: p.k, at: heightsAt, made: ribbonOf(p.days, { H: p.H, k: p.k, heights }) };
  return ribbon.made;
}
/** How near what is drawn is at rest: with nothing to be near to, it is Month's. */
const restAt = (p: Page): 0 | 1 | 2 | 3 | 4 =>
  (p.days.sits.length ? distanceOf(place.scale) : Math.min(2, distanceOf(place.scale))) as 0 | 1 | 2 | 3 | 4;
function viewAt(p: Page, t: 0 | 1 | 2 | 3 | 4): View {
  return t === 3 || t === 4 ? { t, ribbon: ribbonNow(p) } : { t, list: layOut(p.days, t, p) };
}
const atEnd = (): boolean => !!v && scroller().scrollTop + v.H >= scroller().scrollHeight - 60;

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
/** A field of a session's page has the keyboard. */
const typing = (): HTMLElement | null => {
  const at = document.activeElement;
  return at instanceof HTMLElement && $('timePages').contains(at) && at.matches('textarea,[contenteditable]')
    ? at
    : null;
};
/** A field is saved before the page moves from under it or takes it away. */
const leaveField = (): void => typing()?.blur();

/** Lay out, draw, and say where one is. While it moves or two fingers are down, what came in waits. */
export function renderTime(): void {
  if (motion) return;
  const all = daysNow();
  const field = $('timeField');
  const root = $('time');
  if (!all) return;
  drawFind(all);
  const days = shownDays(all);
  const W = field.clientWidth;
  const H = field.clientHeight;
  if (!W || !H) return;
  const { k: css, zoom } = textScale();
  const k = css * zoom;
  root.style.setProperty('--k', String(css));
  // the keyboard alone changing the height lays nothing out again
  if (typing() && v && v.days === days && v.W === W && v.k === k && ribbon?.at === heightsAt) return;
  const G = Math.round(82 * (k > 1 ? 1.25 : 1));
  const R = Math.max(14, Math.round((W - G) / 25));
  const z = zones();
  if (!v || v.W !== W || v.H !== H) dpr = sizeCanvas($('timeCanvas'), W, H);
  if (v && (v.W !== W || v.k !== k)) {
    heights.clear();
    heightsAt++;
    closer.remeasure();
  }
  const fresh = v?.days !== days;
  v = { days, W, H, G, R, k, nowH: civil(Date.now(), z.phone, z.phone, z.bad).h };
  root.style.setProperty('--g', `${G}px`);
  root.style.setProperty('--r', `${R}px`);
  if (fresh) closer.clear();
  const t = restAt(v);
  const view = viewAt(v, t);
  $('timeAll').style.height = `${Math.max(1, fullOf(view))}px`;
  setScroll(scrollFor(view, days, place, v));
  draw(true);
}
/** Draw what is near the scroll, and the words of the head. */
function draw(force: boolean): void {
  if (!v) return;
  const s = scroller().scrollTop;
  const t = restAt(v);
  const near = t > 2;
  $('time').classList.toggle('closer', near);
  if (near) {
    clearRows();
    if (force || Math.abs(s - painted) > v.H * 0.6) {
      painted = s;
      picture(t, true);
    }
  } else {
    closer.clear();
    const laid = layOut(v.days, t, v);
    month(laid, force, s);
    // with all of All on the screen, a finger slid on it names places and scrolls nothing
    scroller().classList.toggle('far', laid.t < 0.5 && laid.full <= v.H + 1);
  }
  say(s, t);
}
/** Rows under fingers, out of sight until they lift: a touch is told only to what it began on. */
let leftRows: HTMLElement[] = [];
function dropRows(): void {
  for (const n of rows.pool.values()) {
    if (onPage.some((x) => x instanceof Node && n.contains(x))) {
      n.style.visibility = 'hidden';
      leftRows.push(n);
    } else n.remove();
  }
  rows.pool.clear();
}
function clearRows(): void {
  dropRows();
  rowsFor = '';
  shown = null;
  const cv = $('timeCanvas') as HTMLCanvasElement;
  cv.width = 0;
  cv.height = 0;
}
/** Month's picture (and All's and Year's). */
function month(laid: Laid, forced: boolean, s: number): void {
  if (!v) return;
  let force = forced;
  const cv = $('timeCanvas') as HTMLCanvasElement;
  $('timeHours').style.translate = '';
  if (!cv.width) {
    dpr = sizeCanvas(cv, v.W, v.H);
    force = true;
  }
  const held = stand(v.days, place);
  shown = { days: v.days, laid, W: v.W, H: v.H, G: v.G, R: v.R, k: v.k, nowH: v.nowH, here: held?.d ?? -1 };
  const key = [v.W, v.H, v.k, v.days.first, v.days.N, v.days.found].join();
  if (rowsFor !== key || rowsDays !== v.days) {
    rowsFor = key;
    rowsDays = v.days;
    dropRows();
    drawHours($('timeHours'), shown);
  }
  if (force || Math.abs(s - painted) > v.H * 0.7) {
    painted = s;
    paint(cv, shown, dpr, s);
  }
  drawRows(shown, rows, s);
}
let rowsDays: Days | null = null;
/** The picture nearer than Month, at distance `t`. */
function picture(t: number, still: boolean, stops?: readonly number[]): void {
  if (!v) return;
  const p = v;
  const held = motion?.held ?? stand(p.days, place);
  const here = scroller().scrollTop;
  const at = (l: 2 | 3 | 4): number => stops?.[l] ?? (l === t ? here : land(p, l, held));
  // the hours go up and away as the days turn
  $('timeHours').style.translate = `0 ${-26 * p.k * Math.max(0, Math.min(1, (t - 2) / 0.6))}px`;
  closer.draw({
    days: p.days,
    ribbon: ribbonNow(p),
    list: layOut(p.days, 2, p),
    t,
    still,
    R2: at(2),
    R3: at(3),
    R4: at(4),
    sc: here,
    D: held?.d ?? p.days.today,
    W: p.W,
    H: p.H,
    G: p.G,
    R: p.R,
    k: p.k,
    nowH: p.nowH,
    dpr,
  });
}

const setText = (n: HTMLElement, t: string): void => {
  if (n.textContent !== t) n.textContent = t;
};
let ruler: CanvasRenderingContext2D | null = null;
/** Whether these words have room as the head's title, as it is written now. */
function fits(words: string): boolean {
  const h = head().name;
  ruler ??= document.createElement('canvas').getContext('2d');
  if (!ruler) return true;
  // from its parts: the whole `font` of a computed style is empty where a font-variant is set, and an empty one
  // is not taken, so that the words were measured at the canvas's own 10 px
  const { fontStyle, fontWeight, fontSize, fontFamily } = getComputedStyle(h);
  ruler.font = `${fontStyle} ${fontWeight} ${fontSize} ${fontFamily}`;
  return ruler.measureText(words).width <= (h.parentElement?.clientWidth ?? 0) - 4;
}
/** A day as the head writes it, as long as there is room for the longest. */
function dayTitle(day: number): string {
  if (!v) return '';
  const today = v.days.first + v.days.today;
  if (day === today) return 'Today';
  if (day === today - 1) return 'Yesterday';
  const d = new Date(day * DAY_MS);
  const old = d.getUTCFullYear() !== new Date(today * DAY_MS).getUTCFullYear();
  const after = old ? ' 30 2026' : ' 30';
  const written = (w: number, m: number): string =>
    `${w ? `${(WEEKDAYS[d.getUTCDay()] ?? '').slice(0, w)} ` : ''}${(MONTHS[d.getUTCMonth()] ?? '').slice(0, m)} ${d.getUTCDate()}${old ? ` ${d.getUTCFullYear()}` : ''}`;
  if (fits(`Wednesday September${after}`)) return written(9, 9);
  if (fits(`Wed September${after}`)) return written(3, 9);
  return fits(`Wed Sep${after}`) ? written(3, 3) : written(0, 3);
}
/** The head: where one is, and how many and how long there. */
function say(s: number, t: number): void {
  if (!v) return;
  const { days, H } = v;
  const { months, years, N } = days;
  let a = 0;
  let b = N;
  let title = '';
  let sub: string | null = null;
  const monthAt = (d: number): Month => months.findLast((m) => m.d <= d) ?? (months[0] as Month);
  const short = (d: number): string => {
    const m = monthAt(d);
    return `${(MONTHS[m.m] ?? '').slice(0, 3)} ${m.y}`;
  };
  const held = stand(days, place);
  const sit = held ? days.sits[held.i] : undefined;
  const level = Math.round(t);
  // Today stands in the head when one is elsewhere; first, as it takes its room from the title
  const away = level >= 3 ? !!held && held.i !== days.sits.length - 1 : !atEnd();
  head().today.hidden = place.find !== null || !away;
  if (days.found) {
    // no title: the field is the head then, with the count and hours of all found under it
  } else if (level >= 3) {
    if (sit) {
      title = dayTitle(sit.day);
      a = sit.day - days.first;
      b = a + 1;
      if (level === 4) {
        sub = `${clockSaid(sit.h)} to ${clockSaid(endOf(sit))}`;
      }
    }
  } else {
    const laid = layOut(days, t, v);
    if (level === 2) {
      const m = monthAt(Math.floor(dayAt(laid, s + hoursTall(v.k) + 4)));
      title = fits(`September ${m.y}`) ? `${MONTHS[m.m]} ${m.y}` : short(m.d);
      a = m.d;
      b = m.end;
    } else if (level === 1) {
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
  }
  const n: number = (days.from[b] ?? 0) - (days.from[a] ?? 0);
  let secs = 0;
  for (let d = a; d < b; d++) secs += days.secs[d] ?? 0;
  const any = (daysNow()?.sits.length ?? 0) > 0;
  // until theirs are settled, no count and no "none" is a claim
  const settled = othersSettled();
  const none = days.found ? '' : 'No sessions';
  head().say(title, any && settled ? (sub ?? (n ? `${countSaid(n)}, ${totalSaid(secs)}` : none)) : '');
  // said once: the day's own row leaves the word to the head
  $('time').classList.toggle('headtoday', title === 'Today');
  const nothing = !any
    ? 'Nothing yet. What you play is kept here.'
    : days.found && !days.sits.length
      ? nothingMatches(place.find ?? '')
      : '';
  // not over the list of what there is to find
  setText($('timeNone'), settled && !$('time').classList.contains('asking') ? nothing : '');
  sayScales(motion?.goal ?? distanceOf(place.scale));
}
function sayScales(on: number): void {
  for (const b of $('timeScales').children as unknown as HTMLElement[]) {
    const checked = distanceOf(b.dataset['scale'] as Scale) === on;
    b.setAttribute('aria-checked', String(checked));
    b.tabIndex = checked ? 0 : -1;
  }
}

// ---------- moving ----------
interface Motion {
  /** the distance now */
  t: number;
  /** where it is going; null while a hand has it */
  goal: number | null;
  raf: number;
  /** the scroll each distance comes to rest at for what is held */
  stops: number[];
  /** what is held, in the days as they were when it began */
  held: { d: number; i: number };
  /** Month and further: how far down the screen the held day is */
  y: number;
}
let motion: Motion | null = null;
/** Two fingers down: where it began, where it is. */
let pinch: { from: number; t: number; y: number; at: number | null; raf: number; by: number } | null = null;
/** Each distance's scroll as one last left it, to come back to. */
let kept: ({ i: number; s: number } | undefined)[] = [];
/** The day or session one is on the way to is put under the keyboard. */
let focusAfter = false;

/** Where distance `l` comes to rest for what is held. */
function land(p: Page, l: 0 | 1 | 2 | 3 | 4, held: { d: number; i: number } | null): number {
  const view = viewAt(p, l);
  const most = Math.max(0, fullOf(view) - p.H);
  const within = (x: number): number => Math.max(0, Math.min(most, x));
  if (!held) return most;
  const { d, i } = held;
  const was = kept[l];
  const pad = hoursTall(p.k);
  if ('list' in view) {
    const y = yAt(view.list, d);
    if (was && y - was.s > pad - 4 && y - was.s < p.H - 30) return within(was.s);
    if (l === 0) return 0;
    if (l === 1) {
      if (y > fullOf(view) - p.H && d >= p.days.N - 367) return most;
      return within(yAt(view.list, p.days.years.findLast((x) => x.d <= d)?.d ?? 0) - pad);
    }
    const first = p.days.months.findLast((m) => m.d <= d)?.d ?? 0;
    const top = yAt(view.list, first);
    return within(y - top > p.H * 0.65 ? y - p.H * 0.4 : top - pad - view.list.headH);
  }
  const slot = view.ribbon.slots[i];
  const block = view.ribbon.days[d];
  if (!slot || !block) return 0;
  if (l === 4) return was && was.i === i ? within(was.s) : within(slot.top4);
  const seen = (s: number): boolean => {
    const y = block.hinge + slot.mid - s;
    return y > 40 * p.k && y < p.H - 50 * p.k;
  };
  if (was && (was.i === i || seen(was.s))) return within(was.s);
  return within(seen(block.top) ? block.top : block.hinge + slot.mid - p.H * 0.6);
}
/** Before a movement: where each distance will rest. The one being left stays as it is. */
function plan(held: { d: number; i: number }): Motion | null {
  if (!v) return null;
  const p = v;
  const t = restAt(p);
  const s = scroller().scrollTop;
  kept[t] = { i: held.i, s };
  const stops = ([0, 1, 2, 3, 4] as const).map((l) => (l === t ? s : land(p, l, held)));
  const y = t <= 2 ? yAt(layOut(p.days, t, p), held.d) - s : yAt(layOut(p.days, 2, p), held.d) - (stops[2] ?? 0);
  return { t, goal: null, raf: 0, stops, held, y };
}
/** One picture of it, at distance `t`, the held day `y` down (Month and further). */
function frame(t: number, y: number): void {
  if (!v || !motion) return;
  motion.t = t;
  motion.y = y;
  const root = $('time');
  root.classList.add('moving');
  root.classList.toggle('closer', t > 2);
  if (t <= 2) {
    if (rowsFor === '') closer.clear();
    const laid = layOut(v.days, t, v);
    $('timeAll').style.height = `${laid.full}px`;
    setScroll(yAt(laid, motion.held.d) - y);
    month(laid, true, scroller().scrollTop);
  } else {
    if (rowsFor !== '') clearRows();
    $('timeAll').style.height = `${v.H}px`;
    setScroll(0);
    picture(t, false, motion.stops);
  }
  say(scroller().scrollTop, t);
}
/** At rest at a whole distance: where one is becomes what is held, where it now sits. */
function rest(to: number): void {
  const m = motion;
  if (!v || !m) return;
  cancelAnimationFrame(m.raf);
  $('time').classList.remove('moving');
  rows.held = [];
  const p = v;
  const t = to as 0 | 1 | 2 | 3 | 4;
  // as it was laid out on the way
  const view = viewAt(p, t);
  motion = null;
  // left on the way: the place is as it was last written, not where a hidden page says
  if (!$('timeField').clientWidth || ui.view !== 'time') return;
  const s = m.stops[t] ?? 0;
  const sit = p.days.sits[m.held.i];
  if (sit) {
    const top =
      'list' in view
        ? yAt(view.list, m.held.d)
        : t === 4
          ? (view.ribbon.slots[m.held.i]?.top4 ?? 0)
          : (view.ribbon.days[m.held.d]?.top ?? 0);
    place = { ...place, scale: scaleAt(t), day: sit.day, sel: sit.id, y: (top - s) / p.H };
    // at the end with the latest held: still the latest
    if (t <= 2 && s >= fullOf(view) - p.H - 2 && m.held.i === p.days.sits.length - 1)
      place = { ...place, day: null, sel: null, y: 0 };
  } else place = { ...place, scale: scaleAt(t) };
  clearRows();
  renderTime();
  note();
  if (focusAfter) {
    focusAfter = false;
    focusHeld(t);
  }
}
function focusHeld(t: number): void {
  if (!v) return;
  const held = stand(v.days, place);
  const s = held && v.days.sits[held.i];
  if (!held || !s) return;
  const node =
    t === 4
      ? closer.pageOf(s.id)
      : t === 3
        ? closer.hitOf(s.id)
        : t === 2
          ? rows.pool.get(`d${held.d}`)?.querySelector('button')
          : [...rows.pool.values()].map((n) => n.querySelector('button')).find((b) => b);
  (node ?? scroller()).focus({ preventScroll: true });
}
function finishMotion(): void {
  if (pinch) {
    cancelAnimationFrame(pinch.raf);
    pinch = null;
  }
  if (motion) {
    const to = motion.goal ?? Math.round(motion.t);
    rest(to);
  }
}
const ease = (u: number): number => (u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2);
/** To a distance, through whatever lies between; stopped by the next press, by a finger, or by a pinch.
 * Each picture is of the time it is drawn, so a slow one drops some and none waits. With reduced motion, a cut. */
function glide(
  to: number,
  o: { focus?: boolean; quick?: boolean; y?: number; held?: { d: number; i: number } } = {},
): void {
  if (!v) return;
  moved = true;
  leaveField();
  focusAfter = !!o.focus;
  if (!motion) {
    const held = o.held ?? stand(v.days, place);
    if (!held) {
      // nothing to move through: the name alone changes
      place.scale = scaleAt(to);
      renderTime();
      note();
      return;
    }
    if (restAt(v) === to && !o.held) return;
    motion = plan(held);
  }
  const m = motion;
  if (!m) return;
  cancelAnimationFrame(m.raf);
  const p = v;
  const t0 = m.t;
  const held = m.held;
  const screenY = (l: 0 | 1 | 2): number => yAt(layOut(p.days, l, p), held.d) - (m.stops[l] ?? 0);
  const y0 = m.y;
  const y2 = screenY(2);
  const y1 = to < 2 ? (o.y ?? screenY(to as 0 | 1)) : y2;
  const from = [...m.stops];
  const most = (l: 3 | 4): number => Math.max(0, fullOf(viewAt(p, l)) - p.H);
  const ends = from.map((r, l) => (l > 2 ? Math.max(0, Math.min(r, most(l as 3 | 4))) : r));
  if (o.y !== undefined && to < 2) ends[to] = yAt(layOut(p.days, to, p), held.d) - o.y;
  const done = (): void => {
    m.stops = ends;
    rest(to);
  };
  m.goal = to;
  if (reducedMotion() || Math.abs(to - t0) < 0.0005) {
    done();
    return;
  }
  sayScales(to);
  const yOf = (t: number): number => {
    if (t0 < 2) {
      const [end, y] = to < 2 ? [to, y1] : [2, y2];
      return end === t0 ? y : y0 + ((y - y0) * (t - t0)) / (end - t0);
    }
    return to < 2 ? y2 + ((y1 - y2) * (2 - t)) / (2 - to) : y2;
  };
  const long = o.quick ? 200 : 340 + 140 * Math.abs(to - t0);
  const began = performance.now();
  const step = (now: number): void => {
    const f = Math.max(0, Math.min(1, (now - began) / long));
    if (f >= 1) {
      done();
      return;
    }
    const e = ease(f);
    const t = t0 + (to - t0) * e;
    for (const l of [3, 4]) m.stops[l] = (from[l] ?? 0) + ((ends[l] ?? 0) - (from[l] ?? 0)) * e;
    frame(t, t <= 2 ? yOf(t) : m.y);
    m.raf = requestAnimationFrame(step);
  };
  m.raf = requestAnimationFrame(step);
}
/** The whole picture, up or down under a hand while it is part way. */
function shift(dy: number): void {
  const m = motion;
  if (!m) return;
  m.stops = m.stops.map((r) => r - dy);
  frame(m.t, m.y + dy);
}
/** The day or session under `y`. */
function under(p: Page, y: number): { d: number; i: number } | null {
  const t = restAt(p);
  const s = scroller().scrollTop + y;
  const view = viewAt(p, t);
  const sit = (i: number): { d: number; i: number } | null => {
    const x = p.days.sits[i];
    return x ? { d: x.day - p.days.first, i } : null;
  };
  if ('list' in view) return stand(p.days, { day: p.days.first + Math.floor(dayAt(view.list, s)), sel: null });
  if (t === 4) {
    const slot = view.ribbon.slots.findLast((x) => x.top4 <= s) ?? view.ribbon.slots[0];
    return slot ? sit(slot.i) : null;
  }
  const near = view.ribbon.slots.reduce<{ i: number; by: number } | null>((best, x) => {
    const by = Math.abs((view.ribbon.days[x.d]?.hinge ?? 0) + x.mid - s);
    return !best || by < best.by ? { i: x.i, by } : best;
  }, null);
  return near ? sit(near.i) : null;
}
/** Two fingers: what is under them stays under them. */
function grab(y: number, on: EventTarget[]): boolean {
  if (!v?.days.sits.length || $('time').classList.contains('asking')) return false;
  moved = true;
  leaveField();
  if (pinch) cancelAnimationFrame(pinch.raf);
  if (motion) cancelAnimationFrame(motion.raf);
  else {
    const held = under(v, y);
    if (!held) return false;
    motion = plan(held);
    if (!motion) return false;
    // further than Month, what will rest there keeps the day where the fingers have it
    if (motion.t < 2) {
      const list = layOut(v.days, 2, v);
      motion.stops[2] = Math.max(0, Math.min(list.full - v.H, yAt(list, held.d) - y));
    }
  }
  motion.goal = null;
  const t = motion.t;
  pinch = { from: t, t, y, at: t <= 2 ? motion.y - y : null, raf: 0, by: 0 };
  onPage = on;
  rows.held = on;
  return true;
}
function spread(by: number, y: number): void {
  const p = pinch;
  if (!v || !p || !motion) return;
  p.t = Math.max(0, Math.min(4, p.from + by));
  p.y = y;
  // with reduced motion nothing follows the fingers; letting go cuts
  if (reducedMotion() || p.raf) return;
  // one picture at a time, of where the fingers are by then
  p.raf = requestAnimationFrame(() => {
    p.raf = 0;
    const m = motion;
    if (pinch !== p || !m || !v) return;
    if (p.t > 2) {
      if (m.t <= 2 && p.at !== null) {
        const list = layOut(v.days, 2, v);
        m.stops[2] = Math.max(0, Math.min(list.full - v.H, yAt(list, m.held.d) - (p.at + p.y)));
      }
      p.at = null;
      frame(p.t, m.y);
      return;
    }
    p.at ??= yAt(layOut(v.days, 2, v), m.held.d) - (m.stops[2] ?? 0) - p.y;
    // up to Month, the day stays under the fingers
    frame(p.t, p.at + p.y);
  });
}
function release(): void {
  const p = pinch;
  pinch = null;
  onPage = [];
  rows.held = [];
  for (const n of leftRows) n.remove();
  leftRows = [];
  if (!p || !motion) return;
  cancelAnimationFrame(p.raf);
  const to = settleAt(p.from, p.t);
  glide(to, {
    quick: Math.abs(to - motion.t) < 0.5,
    ...(to < 2 && motion.t <= 2 && !reducedMotion() ? { y: motion.y } : {}),
  });
}

/** A day pressed, or a month or year named: it is held, then gone to. */
function into(d: number, to: number, focus: boolean): void {
  if (!v) return;
  finishMotion();
  const now = stand(v.days, place);
  const held = now?.d === d ? now : stand(v.days, { day: v.days.first + d, sel: null });
  if (held) glide(to, { held, focus });
}
/** A session pressed at Day. */
function openSession(s: Sit): void {
  if (!v) return;
  finishMotion();
  const i = standOf(v.days, s.id);
  const x = v.days.sits[i];
  if (x) glide(4, { held: { d: x.day - v.days.first, i }, focus: true });
}
/** The place under a finger or a pointer, named: its month at All, its date nearer. */
function nameAt(y: number): void {
  if (!v) return;
  const { days, H } = v;
  const laid = layOut(days, Math.min(2, distanceOf(place.scale)), v);
  const date = new Date((days.first + Math.floor(dayAt(laid, y + scroller().scrollTop))) * DAY_MS);
  const m = MONTHS[date.getUTCMonth()] ?? '';
  const at = $('timeAt');
  at.hidden = false;
  at.style.transform = `translateY(${Math.max(0, Math.min(H, y))}px)`;
  at.classList.toggle('low', y < 94);
  setText(
    at.firstElementChild as HTMLElement,
    laid.t < 0.5 ? `${m} ${date.getUTCFullYear()}` : `${m.slice(0, 3)} ${date.getUTCDate()}`,
  );
}
const unname = (): void => {
  $('timeAt').hidden = true;
};
/** + and - from the keyboard: one step nearer or further. */
export function stepScale(by: 1 | -1): void {
  if (!v) return;
  const t = motion?.goal ?? distanceOf(place.scale);
  const to = Math.max(0, Math.min(4, t + by));
  if (to === t) return;
  // from a day's row that has the keyboard, into that day
  const key = [...rows.pool].find(([, n]) => n.contains(document.activeElement))?.[0];
  if (by > 0 && t === 2 && key?.startsWith('d')) into(Number(key.slice(1)), 3, true);
  else glide(to, { focus: t >= 2 && $('timeField').contains(document.activeElement) });
}
function goToday(): void {
  finishMotion();
  if (!v?.days.sits.length) return;
  moved = true;
  leaveField();
  const s = scroller();
  const from = s.scrollTop;
  const t = restAt(v);
  const view = viewAt(v, t);
  place = { ...place, day: null, sel: null, y: 0 };
  kept = [];
  const target = scrollFor(view, v.days, place, v);
  if (reducedMotion()) setScroll(target);
  else {
    // from far off, the last screen or two are what is seen moving
    if (Math.abs(target - from) > v.H * 2) setScroll(target - Math.sign(target - from) * v.H * 1.6);
    s.scrollTo({ top: target, behavior: 'smooth' });
  }
  draw(true);
  noteSoon();
}
/** Esc: Find first. Whether there was one to close. */
export function escTime(): boolean {
  if (place.find === null) return false;
  closeFind();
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
      ours = ours.map((x) => (x.id === next.id ? next : x));
      renderTime();
    })
    .catch((err: unknown) => {
      // not kept: what shows goes back to what is
      closer.clear(false);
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
  leaveField();
  const all = daysNow();
  const sit = all?.sits[standOf(all, asked.id)];
  const also = sit ? appsOf(sit.also) : [];
  const next = v ? afterDelete(v.days, asked.id) : null;
  forget(asked.id, Date.now())
    .then(() => {
      // read here, after any write begun before this one has landed
      const s = current(asked);
      if (ours) ours = ours.filter((x) => x.id !== s.id);
      moved = true;
      place = { ...place, sel: next, day: sit?.day ?? place.day };
      closer.clear(false);
      renderTime();
      note();
      scroller().focus({ preventScroll: true });
      const said = also.length
        ? `Deleted. ${listSaid(also)} still ${also.length > 1 ? 'have' : 'has'} it.`
        : `Deleted ${s.name}, ${whenSaid(s, Date.now(), zones())}.`;
      pushUndo(said, () => {
        // brought back as a write later than its tombstone, so a merge keeps it (DESIGN.md, merge)
        keep({ ...s, written: Date.now() })
          .then(() => {
            place = { ...place, sel: s.id, day: sit?.day ?? place.day };
            return reload();
          })
          .then(note)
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
  if (pinch) cancelAnimationFrame(pinch.raf);
  if (motion) cancelAnimationFrame(motion.raf);
  pinch = null;
  motion = null;
  ui.view = 'time';
  place = { ...p };
  // drawn afresh for the place: nothing of where it was scrolled before is kept
  v = null;
  kept = [];
  listed = null;
  moved = false;
  $('time').classList.remove('moving', 'closer');
  closer.clear(false);
  clearRows();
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

/** A session's page, and what it may do; its height is measured as it is and as it grows. */
let sizes: ResizeObserver;
let again = 0;
function pageOf(s: Sit): HTMLElement {
  const today = v ? v.days.first + v.days.today : s.day;
  const node = sessionPage(s, today, {
    say: write,
    remove,
    exportIt: (x) => exportSession(current(x)),
  });
  sizes.observe(node);
  return node;
}
function measured(entries: ResizeObserverEntry[]): void {
  let changed = false;
  for (const e of entries) {
    const node = e.target as HTMLElement;
    const id = node.dataset['id'];
    const h = node.offsetHeight;
    if (!node.isConnected || !id || !h) continue;
    if (Math.abs((heights.get(id) ?? 0) - h) > 1) {
      heights.set(id, h);
      changed = true;
    }
  }
  if (!changed || again) return;
  again = requestAnimationFrame(() => {
    again = 0;
    heightsAt++;
    if (ui.view === 'time' && v && restAt(v) === 4) renderTime();
  });
}

/** Time hears what is kept, and what is pressed and scrolled on its page. `draw`: the app's render. */
export function installTime(draw_: () => void): void {
  render_ = draw_;
  sizes = new ResizeObserver(measured);
  // all five, whatever there is
  $('timeScales').replaceChildren(
    ...SCALES.map((x) => {
      const b = el('button', null, SCALE_SAID[x]);
      b.type = 'button';
      b.setAttribute('role', 'radio');
      b.dataset['scale'] = x;
      return b;
    }),
  );
  closer = new Closer({
    canvas: $('timeNear') as HTMLCanvasElement,
    words: $('timeWords'),
    hits: $('timeHits'),
    pages: $('timePages'),
    page: pageOf,
    open: openSession,
    held: () => onPage,
  });
  rows = {
    box: $('timeRows'),
    pool: new Map(),
    openDay: (d) => into(d, 3, true),
    pointed: () => pointed,
    // from a key or a screen reader: the keyboard goes with it
    goMonth: (m) => into(m.d, 2, true),
    goYear: (y) => into(y.d, 1, true),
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
      if (!v || ui.view !== 'time' || motion) return;
      if (Math.abs(s.scrollTop - setAt) >= 1) {
        setAt = -1;
        const view = viewAt(v, restAt(v));
        const field = typing();
        // typing holds its session as the one one is at
        if (field && !('list' in view)) {
          const slot = view.ribbon.slots[standOf(v.days, place.sel ?? '')];
          if (slot) place = { ...place, y: (slot.top4 - s.scrollTop) / v.H };
        } else if (v.days.sits.length) place = { ...place, ...placeAt(view, v.days, s.scrollTop, place, v) };
        noteSoon();
      }
      draw(false);
    },
    { passive: true },
  );
  for (const type of ['pointerdown', 'touchstart', 'wheel', 'keydown'])
    s.addEventListener(
      type,
      () => {
        moved = true;
      },
      { passive: true },
    );
  // one finger or the pointer on a moving picture stops it, and can drag it; let go, and it goes to the nearest distance
  let hand: { id: number; y: number } | null = null;
  let ate = 0;
  s.addEventListener(
    'pointerdown',
    (e) => {
      pointed = true;
      if (!motion || pinch || !e.isPrimary) return;
      cancelAnimationFrame(motion.raf);
      motion.goal = null;
      hand = { id: e.pointerId, y: e.clientY };
      ate = Number.POSITIVE_INFINITY;
      s.setPointerCapture(e.pointerId);
    },
    true,
  );
  s.addEventListener('pointermove', (e) => {
    if (hand?.id !== e.pointerId || pinch) return;
    shift(e.clientY - hand.y);
    hand.y = e.clientY;
  });
  for (const type of ['pointerup', 'pointercancel'] as const)
    s.addEventListener(type, (e) => {
      if (type === 'pointercancel') pointed = false;
      if (hand?.id !== e.pointerId) return;
      hand = null;
      ate = performance.now() + 400;
      if (motion && !pinch) glide(Math.round(motion.t));
    });
  // the click that ends a stopping press is no press
  s.addEventListener(
    'click',
    (e) => {
      if (e.detail === 0 || performance.now() > ate) return;
      ate = 0;
      e.stopPropagation();
      e.preventDefault();
    },
    true,
  );
  s.addEventListener(
    'wheel',
    (e) => {
      if (e.ctrlKey || !motion || pinch) return;
      e.preventDefault();
      shift(-e.deltaY);
    },
    { passive: false },
  );
  // a field focused makes its session the one one is at
  $('timePages').addEventListener('focusin', (e) => {
    const id = closest(e.target, '.tpage')?.dataset['id'];
    if (!v || !id || !closest(e.target, 'textarea,[contenteditable]')) return;
    const i = standOf(v.days, id);
    const sit = v.days.sits[i];
    const slot = ribbonNow(v).slots[i];
    if (!sit || !slot) return;
    place = { ...place, sel: id, day: sit.day, y: (slot.top4 - s.scrollTop) / v.H };
    say(s.scrollTop, 4);
    noteSoon();
  });
  // left: what waited while it was typed in is drawn (after the press that left it)
  $('timePages').addEventListener('focusout', () => {
    window.setTimeout(() => {
      if (ui.view === 'time' && !typing()) renderTime();
    }, 300);
  });
  installGestures($('time'), s, {
    begin: grab,
    pinch: spread,
    settle: release,
    far: () => !motion && !!v && place.scale === 'all' && s.classList.contains('far'),
    near: () => !motion && !!v && distanceOf(place.scale) < 2,
    name: nameAt,
    unname,
    go: (y) => {
      if (v) into(Math.floor(dayAt(layOut(v.days, 0, v), y + s.scrollTop)), 2, false);
    },
  });
  // a pointer's press on Year or All is a place: its month
  s.addEventListener('click', (e) => {
    const place_ = pointed && e.detail !== 0;
    pointed = false;
    if (!v || motion || distanceOf(place.scale) >= 2 || !place_) return;
    const laid = layOut(v.days, distanceOf(place.scale), v);
    into(Math.floor(dayAt(laid, e.clientY - s.getBoundingClientRect().top + s.scrollTop)), 2, false);
  });
  $('timeScales').addEventListener('click', (e) => {
    const x = closest(e.target, 'button')?.dataset['scale'];
    const scale = SCALES.find((y) => y === x);
    if (!scale) return;
    // from where it is, if it is on its way
    if (pinch) finishMotion();
    glide(distanceOf(scale));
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
  ask.addEventListener('click', (e) => {
    const said = closest(e.target, 'button')?.dataset['q'];
    if (said === undefined) return;
    query().blur();
    find(said);
    // the line pressed is hidden now: the keyboard goes to what it found
    scroller().focus({ preventScroll: true });
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || ui.view !== 'time') return;
    renderTime();
    turn();
  });
  // turned, resized, or text made larger: laid out again, what is held where it was
  const resized = new ResizeObserver(() => {
    // gone from view: give the canvases' memory back; shown again, it is drawn afresh
    if (!$('timeField').clientWidth) {
      if (motion) cancelAnimationFrame(motion.raf);
      motion = null;
      pinch = null;
      closer.clear(false);
      clearRows();
      v = null;
    } else if (ui.view === 'time') renderTime();
  });
  resized.observe($('timeField'));
  resized.observe($('time'));
}
