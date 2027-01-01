// Where each day's row is down the page, at each distance (DESIGN.md, "Time"). One list; only how
// tall a day is changes. Pure.
import type { Days } from './days.ts';

export const SCALES = ['days', 'year', 'all'] as const;
export type Scale = (typeof SCALES)[number];
export const SCALE_SAID: Record<Scale, string> = { days: 'Days', year: 'Year', all: 'All' };
/** The distances there is enough to need: a few weeks of sessions are only their days. */
export const scalesFor = (N: number): readonly Scale[] => SCALES.slice(0, N > 400 ? 3 : N > 45 ? 2 : 1);

/** A day's row in Days, by how much it says (none, one session, two, more), at text size 1. */
const ROWS = [0, 46, 66, 48] as const;
/** An empty day in Days, and a month's head. */
const EMPTY = 5;
const HEAD = 50;

/** A distance as a number, so that between two can be drawn: All 0, Year 1, Days 2. */
export const distanceOf = (s: Scale): number => SCALES.length - 1 - SCALES.indexOf(s);
const clamp = (x: number, a: number, b: number): number => Math.max(a, Math.min(b, x));
/** The distance nearest to `t`. */
export const scaleAt = (t: number): Scale => SCALES[SCALES.length - 1 - clamp(Math.round(t), 0, 2)] as Scale;
/** A value for each of All, Year and Days, and between them in proportion. */
export const between = (t: number, all: number, year: number, days: number): number =>
  t <= 1 ? all + (year - all) * clamp(t, 0, 1) : year + (days - year) * clamp(t - 1, 0, 1);
/** How far two fingers spread to `ratio` of where they began go: four times as far apart is one distance. */
export const pinched = (ratio: number): number => Math.log(ratio) / Math.log(4);
/** Where letting go at `t` lands, having begun at `from`: a small movement goes back; more goes on, at
 * least one distance. `count`: how many distances there are. */
export function settleAt(from: number, t: number, count: number): number {
  const by = t - from;
  const to = Math.abs(by) > 0.18 ? Math.round(from) + Math.sign(by) * Math.max(1, Math.round(Math.abs(by))) : from;
  return clamp(Math.round(to), SCALES.length - count, 2);
}

export interface Laid {
  /** the distance it is at, or nearest to */
  scale: Scale;
  /** the distance itself */
  t: number;
  /** each day's top, and after them the bottom of the last */
  tops: Float64Array;
  /** the height of it all */
  full: number;
  /** a month's head, above its first day (Days) */
  headH: number;
  /** a day's own height beside its words' (an empty day's, all of it) */
  z: number;
}
/** `H`: the height that shows. `k`: how much larger the text is than usual. */
export function layOut(days: Days, at: Scale | number, H: number, k: number): Laid {
  const t = typeof at === 'number' ? at : distanceOf(at);
  const scale = scaleAt(t);
  // how far from Year to Days: the words' room grows with it
  const f = clamp(t - 1, 0, 1);
  const { N, form, months, today, found } = days;
  const year = H / Math.min(366, Math.max(120, N));
  const all = Math.min(H / N, year);
  // from All to Year by proportion, so that a pinch is even; from Year to Days by difference
  const z = t <= 1 ? all * (year / all) ** clamp(t, 0, 1) : year + ((found ? 0 : EMPTY) - year) * f;
  const headH = HEAD * k * f;
  const tops = new Float64Array(N + 1);
  // what is found may be in the first month alone, which then needs its head
  let y = found && months[0]?.n ? headH : 0;
  let m = 1;
  for (let d = 0; d < N; d++) {
    if (months[m]?.d === d) {
      if (!found || months[m]?.n) y += headH;
      m++;
    }
    tops[d] = y;
    // today has a row of its own though nothing was sat yet
    const rows = d === today && !found ? Math.max(1, form[d] ?? 0) : (form[d] ?? 0);
    y += z + (ROWS[rows] ?? 0) * k * f;
  }
  tops[N] = y;
  return { scale, t, tops, headH, z, full: y + 14 * f };
}
/** Where a day is: `d` may be part way down one. */
export function yAt(l: Laid, d: number): number {
  const i = Math.min(l.tops.length - 2, Math.max(0, Math.floor(d)));
  const top = l.tops[i] ?? 0;
  return top + (d - i) * ((l.tops[i + 1] ?? top) - top);
}
/** The day at a height, and how far down it (0 up to 1). */
export function dayAt(l: Laid, y: number): number {
  const N = l.tops.length - 1;
  let a = 0;
  let b = N;
  while (a < b) {
    const c = (a + b) >> 1;
    if ((l.tops[c + 1] ?? 0) <= y) a = c + 1;
    else b = c;
  }
  a = Math.min(a, N - 1);
  const top = l.tops[a] ?? 0;
  const h = (l.tops[a + 1] ?? top) - top;
  return a + Math.min(0.999, Math.max(0, h ? (y - top) / h : 0));
}
/** The days on screen at Year, from and to (not including), `s` scrolled: within the days there are, however
 * far it is rubber-banded or however short the list. */
export function onScreen(l: Laid, s: number, H: number): [number, number] {
  const N = l.tops.length - 1;
  const within = (x: number, least: number): number => Math.min(N, Math.max(least, x));
  const a = Math.min(N - 1, within(Math.round(dayAt(l, s + 1)), 0));
  const b = l.full <= H + 2 ? N : within(Math.round(dayAt(l, s + H - 1)) + 1, a + 1);
  return [a, b];
}
