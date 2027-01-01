// Time's drawing (DESIGN.md, "Time"): one canvas painter for the marks at every distance, and one
// row maker for the words, which are text and buttons. Only what is near the screen is drawn.
import { el, fail, timeEl } from '../dom.ts';
import { ICONS } from '../icons.ts';
import type { Days, Month, Sit } from '../time/days.ts';
import { between, dayAt, type Laid, yAt } from '../time/layout.ts';
import {
  clockSaid,
  countSaid,
  dayName,
  daySpoken,
  lengthSaid,
  MONTHS,
  spokenLength,
  totalSaid,
} from '../time/words.ts';

/** The page as it stands, for both. */
export interface Shown {
  days: Days;
  laid: Laid;
  /** the field's width and height; where the hours begin (the days' names are left of it) and the room after them */
  W: number;
  H: number;
  G: number;
  R: number;
  /** how much larger the text is than usual */
  k: number;
  /** the hour it is */
  nowH: number;
  /** the session open, and the day its sheet is of (a row index) */
  sel: string | null;
  day: number | null;
}
export const xAt = (v: Shown, h: number): number => v.G + ((v.W - v.G - v.R) * h) / 24;

/** A canvas larger than this is not drawn at all on an iPhone or iPad (Safari's limit is near 16.7 million). */
const MOST_PIXELS = 16e6;
/** Size the canvas to three screens; how many of its pixels a point of the page gets. */
export function sizeCanvas(cv: HTMLCanvasElement, W: number, H: number): number {
  const dpr = Math.min(3, window.devicePixelRatio || 1, Math.sqrt(MOST_PIXELS / Math.max(1, W * H * 3)));
  cv.width = Math.floor(W * dpr);
  cv.height = Math.floor(H * 3 * dpr);
  cv.style.width = `${W}px`;
  cv.style.height = `${H * 3}px`;
  return dpr;
}
/** Where a day's marks are, down the page. */
function yOfDay(v: Shown, d: number): number {
  const { laid, days, k } = v;
  const top = laid.tops[d] ?? 0;
  const f = Math.max(0, laid.t - 1);
  return top + (laid.z / 2) * (1 - f) + ((days.form[d] ?? 0) > 1 ? 14 : 23) * k * f;
}
/** Paint the marks a screen either side of `s`, the scroll. */
export function paint(cv: HTMLCanvasElement, v: Shown, dpr: number, s: number): void {
  const g = cv.getContext('2d');
  if (!g) {
    fail('draw Time’s marks', new Error(`no 2d canvas at ${cv.width}×${cv.height}`));
    return;
  }
  const { days, laid, W, H, k } = v;
  const oy = Math.max(0, s - H);
  cv.style.transform = `translateY(${oy}px)`;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, W, H * 3);
  g.translate(0, -oy);
  const cs = getComputedStyle(cv);
  const colour = (n: string): string => cs.getPropertyValue(n);
  const { t } = laid;
  // how tall yours and theirs are, and the least a mark is wide
  const hm = between(t, 2.5, 3.5, 16 * k);
  const ho = between(t, 1.25, 2, 8 * k);
  const least = between(t, 6, 7, 4);
  const perHour = (W - v.G - v.R) / 24;
  const edge = xAt(v, 24);
  const first = Math.floor(dayAt(laid, Math.max(0, s - H)));
  const last = Math.floor(dayAt(laid, s + 2 * H));
  const mine = new Path2D();
  const theirs = new Path2D();
  const picked = new Path2D();
  for (let d = first; d <= last; d++) {
    const a = days.from[d] ?? 0;
    const b = days.from[d + 1] ?? 0;
    if (a === b) continue;
    const marks: { h: number; len: number; sit: Sit }[] = [];
    for (let i = a; i < b; i++) {
      const sit = days.sits[i] as Sit;
      for (const m of sit.marks) marks.push({ ...m, sit });
    }
    marks.sort((p, q) => p.h - q.h);
    const y = yOfDay(v, d);
    marks.forEach((m, i) => {
      const tall = m.sit.mine ? hm : ho;
      const small = m.sit.mine ? least : least * 0.86;
      const x = Math.min(xAt(v, m.h), edge - small);
      // as wide as it was long; where that would run into the next, a gap is kept
      let w = Math.max(small, m.len * perHour);
      const next = marks[i + 1];
      if (next && next.h >= m.h + m.len - 0.01) w = Math.min(w, Math.max(2, xAt(v, next.h) - x - 1.5));
      w = Math.min(w, edge - x);
      const path = m.sit.id === v.sel ? picked : m.sit.mine ? mine : theirs;
      path.roundRect(x, y - tall / 2, w, tall, Math.min(tall / 2, w / 2, 4));
    });
  }
  // all of one colour is one shape
  g.fillStyle = colour('--theirs');
  g.fill(theirs);
  g.fillStyle = colour('--mine');
  g.fill(mine);
  g.fillStyle = colour('--select');
  g.fill(picked);
  // now, on today's row
  const tall = 28 * k * Math.max(0, t - 1);
  if (tall && !days.found) g.fillRect(xAt(v, v.nowH) - 1, yOfDay(v, days.today) - tall / 2, 2, tall);
}

type Want =
  | { k: 'year'; top: number; h: number; y: Days['years'][number] }
  | { k: 'month'; top: number; h: number; m: Month }
  | { k: 'mhead'; top: number; h: number; m: Month }
  | { k: 'sit'; top: number; h: number; d: number }
  | { k: 'empty'; top: number; h: number };

export interface Rows {
  box: HTMLElement;
  pool: Map<string, HTMLElement>;
  /** a press by a keyboard or a screen reader, on a day, a month's name or a year's */
  openDay: (d: number) => void;
  /** whether a pointer went down before this click */
  pointed: () => boolean;
  goMonth: (m: Month) => void;
  goYear: (y: Days['years'][number]) => void;
  /** what fingers are on: its row stays in the page, or their moving is no longer heard */
  held: EventTarget[];
}
/** What the rows near the scroll are, by key. */
function wanted(v: Shown, s: number): Map<string, Want> {
  const { days, laid, H } = v;
  const a = s - H;
  const b = s + 2 * H;
  const want = new Map<string, Want>();
  if (laid.t <= 1.5) {
    const near = (d: number, until: number, make: (top: number, h: number) => Want): void => {
      const top = yAt(laid, d);
      const h = yAt(laid, until) - top;
      if (top + h > a && top < b) want.set(`${laid.scale}${d}`, make(top, h));
    };
    if (laid.t < 0.5) for (const y of days.years) near(y.d, y.end, (top, h) => ({ k: 'year', top, h, y }));
    else for (const m of days.months) near(m.d, m.end, (top, h) => ({ k: 'month', top, h, m }));
    return want;
  }
  for (const m of days.months) {
    const top = (laid.tops[m.d] ?? 0) - laid.headH;
    if ((days.found ? m.n : m.d) && top > a && top < b) want.set(`h${m.d}`, { k: 'mhead', top, h: laid.headH, m });
  }
  const heads = new Set(days.months.filter((m) => !days.found || m.n).map((m) => m.d));
  const end = Math.floor(dayAt(laid, b));
  for (let d = Math.floor(dayAt(laid, Math.max(0, a))); d <= end; d++) {
    const top = laid.tops[d] ?? 0;
    // its own room: not the head of the month that begins the next day
    const h = (laid.tops[d + 1] ?? top) - top - laid.z - (heads.has(d + 1) ? laid.headH : 0);
    if (days.form[d]) want.set(`d${d}`, { k: 'sit', top, h, d });
    else if (d === days.today && !days.found) want.set('today', { k: 'empty', top, h });
  }
  return want;
}

const starRow = (n: number): HTMLElement => {
  const i = el('i', 'st');
  i.setAttribute('aria-hidden', 'true');
  i.innerHTML = ICONS.rating.repeat(n);
  return i;
};
/** A session's name and length. */
function lineOf(s: Sit): HTMLElement {
  const b = el('b', s.mine ? '' : 'o');
  b.append(el('span', null, s.name), timeEl('em', '', lengthSaid(s.secs)));
  return b;
}
/** Its rating and what was written of it. */
function saidOf(s: Sit): HTMLElement | null {
  if (!s.rating && !s.notes) return null;
  const small = el('small');
  if (s.rating) small.append(starRow(s.rating));
  if (s.notes) small.append(s.notes);
  return small;
}
const put = (into: HTMLElement, ...n: (HTMLElement | null)[]): void => {
  for (const x of n) if (x) into.append(x);
};
/** A day's words: one session beside its mark; two, a line each under the marks; more, one line for all. */
function wordsOf(v: Shown, d: number): HTMLElement {
  const { days } = v;
  const all = days.sits.slice(days.from[d], days.from[d + 1]);
  const s = all[0] as Sit;
  if (all.length === 1) {
    const end = s.marks.at(-1) ?? { h: s.h, len: 0 };
    const left = s.h + (end.h + end.len - s.h) / 2 > 12;
    const x0 = xAt(v, s.h);
    const x1 = Math.max(x0 + 4, xAt(v, end.h + end.len));
    const w = el('span', left ? 'w l' : 'w');
    if (left) Object.assign(w.style, { right: `${v.W - x0 + 12}px`, left: `${v.G}px` });
    else Object.assign(w.style, { left: `${x1 + 12}px`, right: '14px' });
    put(w, lineOf(s), saidOf(s));
    return w;
  }
  const w = el('span', 'w under');
  if (all.length === 2) {
    for (const x of all) {
      const ln = el('span', 'ln');
      put(ln, lineOf(x), saidOf(x));
      w.append(ln);
    }
    return w;
  }
  const notes = all.filter((x) => x.notes).length;
  const ln = el('span', 'ln');
  const b = el('b', all.every((x) => !x.mine) ? 'o' : '');
  b.append(el('span', null, countSaid(all.length)), timeEl('em', '', totalSaid(days.secs[d] ?? 0)));
  ln.append(b);
  if (notes) ln.append(el('small', null, `${notes} with notes`));
  w.append(ln);
  return w;
}
function rowOf(v: Shown, r: Rows, w: Want): HTMLElement {
  const { days } = v;
  const box = el('li', `it ${w.k}`);
  const button = (label: string, go: () => void, cls = ''): HTMLButtonElement => {
    const b = el('button', cls);
    b.type = 'button';
    b.setAttribute('aria-label', label);
    // a press with a pointer is a place, taken by the page (time.ts); one with none behind it (a key, a
    // screen reader) means the button pressed
    b.addEventListener('click', (e) => {
      if (v.laid.scale === 'days' || e.detail === 0 || !r.pointed()) go();
    });
    box.append(b);
    return b;
  };
  const sum = (n: number, secs: number): string => (n ? `${countSaid(n)}, ${spokenLength(secs)}` : 'No sessions');
  if (w.k === 'year') {
    const y = w.y;
    button(`${y.y}, ${sum(y.n, y.secs)}`, () => r.goYear(y)).append(el('span', null, String(y.y)));
  } else if (w.k === 'month') {
    const m = w.m;
    if (m.m === 0 || m.d === 0) box.classList.add('jan');
    button(`${MONTHS[m.m]} ${m.y}, ${sum(m.n, m.secs)}`, () => r.goMonth(m)).append(
      el('span', null, (MONTHS[m.m] ?? '').slice(0, 3)),
    );
  } else if (w.k === 'mhead') {
    const m = w.m;
    box.append(
      el('h2', null, `${MONTHS[m.m]} ${m.y}`),
      timeEl('span', '', m.n ? `${countSaid(m.n)}, ${totalSaid(m.secs)}` : ''),
    );
  } else if (w.k === 'empty') box.append(el('span', 'd', 'Today'));
  else {
    const all = days.sits.slice(days.from[w.d], days.from[w.d + 1]);
    const today = days.first + days.today;
    const b = button(daySpoken(all, days.secs[w.d] ?? 0, today), () => r.openDay(w.d), all.length > 1 ? 'full' : '');
    b.append(el('span', 'd', dayName(days.first + w.d, today, true)), wordsOf(v, w.d));
  }
  return box;
}
/** Make the rows near the scroll `s` be there, in the order of time, and take the far ones away. */
export function drawRows(v: Shown, r: Rows, s: number): void {
  const want = wanted(v, s);
  for (const [key, node] of r.pool) {
    if (want.has(key)) continue;
    // the keyboard stays where it is: kept, off screen (hidden, it would lose the focus)
    if (node.contains(document.activeElement)) continue;
    if (r.held.some((x) => x instanceof Node && node.contains(x))) {
      node.style.visibility = 'hidden';
      continue;
    }
    node.remove();
    r.pool.delete(key);
  }
  let before: HTMLElement | null = null;
  for (const [key, w] of want) {
    let node = r.pool.get(key);
    if (!node) {
      node = rowOf(v, r, w);
      r.pool.set(key, node);
      if (before) before.after(node);
      else r.box.prepend(node);
    }
    node.style.visibility = '';
    node.style.transform = `translateY(${w.top}px)`;
    node.style.height = `${w.h}px`;
    if (w.k === 'sit') node.firstElementChild?.classList.toggle('on', w.d === v.day);
    if (w.k === 'month') node.classList.toggle('tight', w.h < 17 * v.k);
    before = node;
  }
}
/** The hours named along the top: noon and six to each side of it; all of them where there is room. */
export function drawHours(box: HTMLElement, v: Shown): void {
  box.replaceChildren(
    ...[3, 6, 9, 12, 15, 18, 21]
      .filter((h) => v.W > 700 || h % 6 === 0)
      .map((h) => {
        const s = timeEl('span', '', clockSaid(h));
        s.style.left = `${xAt(v, h)}px`;
        return s;
      }),
  );
}
