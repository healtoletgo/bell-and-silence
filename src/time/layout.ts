// Where everything in Time is down the page, at each of its five distances, and the one anchor that
// says where one is (DESIGN.md, "Time"). One number says how near: All 0, Year 1, Month 2, Day 3,
// Session 4, and at every one earlier is above and later below. All, Year and Month are one list, a row
// a day, where only how tall a day is changes. Day is a ribbon of days with the empty hours closed up;
// Session a ribbon of sessions. Pure: sizes and measured heights are passed in.
import type { Days, Sit } from './days.ts';
import { isOther, spans } from './other.ts';
import type { Session } from './session.ts';

export const SCALES = ['all', 'year', 'month', 'day', 'session'] as const;
export type Scale = (typeof SCALES)[number];
export const SCALE_SAID: Record<Scale, string> = {
  all: 'All',
  year: 'Year',
  month: 'Month',
  day: 'Day',
  session: 'Session',
};
export const distanceOf = (s: Scale): number => SCALES.indexOf(s);
const clamp = (x: number, a: number, b: number): number => Math.max(a, Math.min(b, x));
/** The distance nearest to `t`. */
export const scaleAt = (t: number): Scale => SCALES[clamp(Math.round(t), 0, 4)] as Scale;
/** A value for each of All, Year and Month, and between them in proportion. */
export const between = (t: number, all: number, year: number, month: number): number =>
  t <= 1 ? all + (year - all) * clamp(t, 0, 1) : year + (month - year) * clamp(t - 1, 0, 1);
/** How far two fingers spread to `ratio` of where they began go: four times as far apart is one distance. */
export const pinched = (ratio: number): number => Math.log(ratio) / Math.log(4);
/** Where letting go at `t` lands, having begun at `from`: from a whole distance a small movement goes
 * back and more goes on, at least one distance; from part way, the nearest. */
export function settleAt(from: number, t: number): number {
  const by = t - from;
  const to = !Number.isInteger(from)
    ? Math.round(t)
    : Math.abs(by) > 0.18
      ? from + Math.sign(by) * Math.max(1, Math.round(Math.abs(by)))
      : from;
  return clamp(to, 0, 4);
}

/** What layout needs to know of the screen. */
export interface Metrics {
  /** the height that shows, the hours' strip at its top included */
  H: number;
  /** how much larger the text is than usual */
  k: number;
  /** heights of sessions' pages as measured, by id; one not here is estimated */
  heights: ReadonlyMap<string, number>;
}
/** The strip at the top where Month names the hours: rows begin under it. */
export const hoursTall = (k: number): number => 24 * k;
/** The one line near the top: what lies across it is where one is, at Day and at Session. */
export const lineAt = (k: number): number => 64 * k;

// ---------- All, Year, Month ----------
/** A day's row in Month, by how much it says (none, one session, two, more), at text size 1. */
export const ROWS = [0, 46, 66, 48] as const;
/** An empty day in Month, and a month's head. */
export const EMPTY = 5;
export const HEAD = 50;

export interface Laid {
  /** the distance, 0 to 2 */
  t: number;
  /** each day's top, and after them the bottom of the last */
  tops: Float64Array;
  /** the height of it all */
  full: number;
  /** a month's head, above its first day (Month) */
  headH: number;
  /** a day's own height beside its words' (an empty day's, all of it) */
  z: number;
}
export function layOut(days: Days, t: number, m: Pick<Metrics, 'H' | 'k'>): Laid {
  const { k } = m;
  const pad = hoursTall(k);
  const H = Math.max(1, m.H - pad);
  // how far from Year to Month: the words' room grows with it
  const f = clamp(t - 1, 0, 1);
  const { N, form, months, today, found } = days;
  const year = H / Math.min(366, Math.max(120, N));
  const all = Math.min(H / N, year);
  // from All to Year by proportion, so that a pinch is even; from Year to Month by difference
  const z = t <= 1 ? all * (year / all) ** clamp(t, 0, 1) : year + ((found ? 0 : EMPTY) - year) * f;
  const headH = HEAD * k * f;
  const tops = new Float64Array(N + 1);
  // what is found may be in the first month alone, which then needs its head
  let y = pad + (found && months[0]?.n ? headH : 0);
  let next = 1;
  for (let d = 0; d < N; d++) {
    if (months[next]?.d === d) {
      if (!found || months[next]?.n) y += headH;
      next++;
    }
    tops[d] = y;
    // today has a row of its own though nothing was sat yet
    const rows = d === today && !found ? Math.max(1, form[d] ?? 0) : (form[d] ?? 0);
    y += z + (ROWS[rows] ?? 0) * k * f;
  }
  tops[N] = y;
  return { t, tops, headH, z, full: Math.max(m.H, y + 14 * f) };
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

// ---------- a session as a line ----------
/** A session drawn out: what played as parts of its line (0 to 1), and each bell of its record on it. */
export interface Line {
  /** the wall time the line covers, ms */
  span: number;
  parts: { a: number; b: number }[];
  /** `f` down the line; `wall` when it rang, or would have */
  bells: { f: number; wall: number; played: boolean }[];
}
/** The moments of the bells in what was laid out, in seconds of the score. */
function bellTimes(it: Session['played'], into: number[]): void {
  if (it.kind === 'bell' && it.t != null) into.push(it.t);
  for (const c of it.runs ?? it.children ?? []) bellTimes(c, into);
}
export function lineOf(s: Sit): Line {
  const x = s.s;
  const played = spans(x);
  const from = played[0]?.from ?? 0;
  const bells: { wall: number; played: boolean }[] = [];
  if (!isOther(x) && x.played) {
    const times: number[] = [];
    bellTimes(x.played, times);
    for (const t of times.sort((a, b) => a - b)) {
      const at = x.stretches.find((y) => t >= y.at - 1e-6 && t <= y.to + 1e-6);
      // one that did not ring stands where it would have: after the stretch before it
      const before = at ?? x.stretches.findLast((y) => y.to < t) ?? x.stretches[0];
      if (!before) continue;
      bells.push({ wall: before.wall + (t - before.at) * 1000, played: !!at });
    }
  }
  const until = Math.max(from + 1000, ...played.map((p) => p.to), ...bells.map((b) => b.wall));
  const span = until - from;
  const f = (wall: number): number => clamp((wall - from) / span, 0, 1);
  return {
    span,
    parts: played.map((p) => ({ a: f(p.from), b: f(p.to) })),
    bells: bells.map((b) => ({ ...b, f: f(b.wall) })),
  };
}

/** When a session ended, in hours of the day it began: past 24 when it went over midnight. */
export const endOf = (s: Sit): number => {
  const l = lineOf(s);
  return s.h + (Math.max(0, ...l.parts.map((p) => p.b)) * l.span) / 3_600_000;
};

// ---------- Day and Session ----------
/** From a session's start to its last stretch's end, in hours of its day, cut at the day's edge. */
export const hoursOf = (s: Sit): number => Math.max(0, ...s.marks.map((m) => m.h + m.len - s.h));

/** One session in the two ribbons. Offsets `a`, `b`, `mid` are from its day's hinge (Day); `A`, `B`,
 * `top4` from the top of all (Session). */
export interface Slot {
  /** its place in `days.sits` */
  i: number;
  d: number;
  a: number;
  b: number;
  mid: number;
  row: number;
  top4: number;
  A: number;
  B: number;
  end4: number;
}
/** A day of the Day ribbon, or a run of days with nothing in them closed up to one line. */
export interface Block {
  run: boolean;
  /** the first day and the last (a day: both it) */
  d: number;
  until: number;
  top: number;
  h: number;
  /** where its midnight is: under its name */
  hinge: number;
  /** hours' height, the empty ones closed up */
  total: number;
  top4: number;
  slots: Slot[];
  /** stretches of the clock: from hour to hour, down the Day ribbon (p, from the hinge) and the Session one (q) */
  segs: { h0: number; h1: number; p0: number; p1: number; q0: number; q1: number }[];
}
export interface Ribbon {
  blocks: Block[];
  /** each day's block; none for an empty day of what is found */
  days: (Block | undefined)[];
  /** each session, by its place in `days.sits` */
  slots: Slot[];
  /** the heights of all: Day's and Session's */
  full3: number;
  full4: number;
  /** a day's name above its midnight, and room under its last */
  head: number;
  tail: number;
  /** a session's clock above its line */
  lab: number;
}
/** What a session's page is likely to need before it has been measured. */
function estimate(s: Sit, k: number): number {
  if (!s.mine) return 140 * k + 30;
  const notes = Math.ceil((s.notes?.length ?? 0) / 34);
  return 190 * k + 125 + Math.max(0, notes - 2) * 23 * k + (s.also.length ? 34 * k : 0);
}
export function ribbonOf(days: Days, m: Metrics): Ribbon {
  const { H, k, heights } = m;
  const head = 44 * k;
  const tail = 12 * k;
  const lab = 44 * k;
  const pv = 44 * k;
  const long = Math.max(150 * k, H - 84 * k - lab - 24 * k);
  const blocks: Block[] = [];
  const byDay: (Block | undefined)[] = new Array(days.N);
  const slots: Slot[] = new Array(days.sits.length);
  let y3 = 0;
  let y4 = 0;
  let run: Block | null = null;
  for (let d = 0; d < days.N; d++) {
    const first = days.from[d] ?? 0;
    const end = days.from[d + 1] ?? first;
    if (first === end) {
      // an empty day of what is found takes no room
      if (days.found) continue;
      // today keeps a line of its own
      if (!run || d === days.today || run.until === days.today) {
        run = { run: true, d, until: d, top: y3, h: 44 * k, hinge: y3, total: 0, top4: y4, slots: [], segs: [] };
        blocks.push(run);
        y3 += run.h;
        y4 += run.h;
      }
      run.until = d;
      byDay[d] = run;
      continue;
    }
    run = null;
    const sits = days.sits.slice(first, end);
    const rows = sits.map((s) => Math.max(46 * k, hoursOf(s) * pv + 8 * k));
    let busy = 0;
    let until = 0;
    for (const s of sits) {
      const b = s.h + hoursOf(s);
      busy += Math.max(0, b - Math.max(until, s.h));
      until = Math.max(until, b);
    }
    // every session has room to be read and pressed; the empty hours share what is left of a screen
    const last = Math.max(24, until);
    const room = H - 56 * k - head - tail - rows.reduce((a, b) => a + b, 0);
    const hour = Math.max(6 * k, room / Math.max(0.1, last - busy));
    const block: Block = {
      run: false,
      d,
      until: d,
      top: y3,
      h: 0,
      hinge: y3 + head,
      total: 0,
      top4: y4,
      slots: [],
      segs: [],
    };
    let y = 0;
    let h0 = 0;
    let p0 = 0;
    let q0 = y4;
    until = 0;
    sits.forEach((s, n) => {
      const hours = hoursOf(s);
      const h1 = s.h + hours;
      const row = rows[n] ?? 46 * k;
      y += Math.max(0, s.h - until) * hour;
      until = Math.max(until, h1);
      const len = Math.max(4, hours * pv);
      const a = y + (row - len) / 2;
      const b = a + len;
      y += row;
      // as long as it was, up to three quarters of an hour, which is a screen
      const long4 = Math.max(90 * k, Math.min(1, lineOf(s).span / 2_700_000) * long);
      const says = heights.get(s.id) ?? estimate(s, k);
      const A = y4 + lab;
      const slot: Slot = { i: first + n, d, a, b, mid: (a + b) / 2, row, top4: y4, A, B: A + long4, end4: 0 };
      y4 += lab + Math.max(long4, says) + 24 * k;
      slot.end4 = y4;
      block.slots.push(slot);
      slots[slot.i] = slot;
      block.segs.push({ h0, h1: s.h, p0, p1: a, q0, q1: A }, { h0: s.h, h1, p0: a, p1: b, q0: A, q1: slot.B });
      h0 = h1;
      p0 = b;
      q0 = slot.B;
    });
    block.total = y + Math.max(0, last - until) * hour;
    block.segs.push({ h0, h1: last, p0, p1: block.total, q0, q1: y4 });
    block.h = head + block.total + tail;
    y3 += block.h;
    blocks.push(block);
    byDay[d] = block;
  }
  // the last day and session can each be brought to the top
  const lastDay = blocks.findLast((b) => !b.run);
  const lastSlot = slots.at(-1);
  return {
    blocks,
    days: byDay,
    slots,
    full3: Math.max(H, y3, lastDay ? lastDay.top + H : 0),
    full4: Math.max(H, y4, lastSlot ? lastSlot.top4 + H : 0),
    head,
    tail,
    lab,
  };
}
/** How far down its day's Day ribbon (`p`, from the hinge) or the Session one (`q`) an hour is. */
export function downAt(b: Block, h: number, key: 'p' | 'q' = 'p'): number {
  const g = b.segs.find((s) => h <= s.h1 && s.h1 > s.h0) ?? b.segs.at(-1);
  if (!g) return 0;
  const a = g[`${key}0`];
  return a + (g[`${key}1`] - a) * clamp((h - g.h0) / (g.h1 - g.h0 || 1), 0, 1);
}

// ---------- the anchor ----------
/**
 * Where one is: the distance, the day and session held (none: the latest), and `y`, where what is held
 * sits, as a fraction of the height that shows (the day's top, at Session the session's).
 */
export interface Anchor {
  day: number | null;
  sel: string | null;
  y: number;
}
export interface Held {
  /** the day, a row index */
  d: number;
  /** the session, a place in `days.sits` */
  i: number;
}
/** The session that stands for `id`: itself, or the one it is another app's record of; -1 none. */
export function standOf(days: Days, id: string): number {
  const i = days.sits.findIndex((s) => s.id === id);
  return i >= 0 ? i : days.sits.findIndex((s) => s.also.some((x) => x.id === id));
}
/** The day with a session nearest to `d`. */
export function nearestDay(days: Days, d: number): number | null {
  const at = clamp(Math.floor(d), 0, days.N - 1);
  for (let n = 0; n < days.N; n++)
    for (const x of [at - n, at + n])
      if (x >= 0 && x < days.N && (days.from[x + 1] ?? 0) > (days.from[x] ?? 0)) return x;
  return null;
}
/** What is held now. A session gone: the record that took it in, the first of its day, or of the nearest
 * day with any. None when there are no sessions. */
export function stand(days: Days, a: Pick<Anchor, 'day' | 'sel'>): Held | null {
  if (a.sel !== null) {
    const i = standOf(days, a.sel);
    const s = days.sits[i];
    if (s) return { d: s.day - days.first, i };
  }
  if (a.day === null) {
    const s = days.sits.at(-1);
    return s ? { d: s.day - days.first, i: days.sits.length - 1 } : null;
  }
  const d = nearestDay(days, a.day - days.first);
  return d === null ? null : { d, i: days.from[d] ?? 0 };
}
/** The session to go to when `id` is deleted: another app's record of it, the next that day, the
 * previous; none: the anchor's day finds the nearest. */
export function afterDelete(days: Days, id: string): string | null {
  const i = standOf(days, id);
  const s = days.sits[i];
  if (!s) return null;
  const near = [days.sits[i + 1], days.sits[i - 1]].find((x) => x?.day === s.day);
  return s.also[0]?.id ?? near?.id ?? null;
}

/** Everything one distance needs to place an anchor or read one. */
export type View = { t: 0 | 1 | 2; list: Laid } | { t: 3 | 4; ribbon: Ribbon };
export const fullOf = (v: View): number => ('list' in v ? v.list.full : v.t === 3 ? v.ribbon.full3 : v.ribbon.full4);

/** The last in a list whose `at` is no later than `y`. */
function lastAt<T>(all: readonly T[], y: number, at: (x: T) => number): number {
  let a = 0;
  let b = all.length - 1;
  while (a < b) {
    const c = (a + b + 1) >> 1;
    if (at(all[c] as T) <= y) a = c;
    else b = c - 1;
  }
  return a;
}
/** The session across the line at Session (or the first). */
export const slotAt = (r: Ribbon, y: number): Slot | undefined => r.slots[lastAt(r.slots, y, (x) => x.top4)];
/** The day with sessions across the line at Day, else the nearest, and of it the session there. */
export function dayBlockAt(r: Ribbon, y: number): { block: Block; slot: Slot } | null {
  const at = lastAt(r.blocks, y, (b) => b.top);
  for (let n = 0; n < r.blocks.length; n++)
    for (const b of [r.blocks[at - n], r.blocks[at + n]]) {
      if (!b || b.run) continue;
      const slot = b.slots.find((s) => b.hinge + s.mid + s.row / 2 > y) ?? b.slots.at(-1);
      if (slot) return { block: b, slot };
    }
  return null;
}

/** The anchor as it is read from the page, `scroll` down. At All, Year and Month the day held stays
 * held while it can be seen, else it is the one at the middle. */
export function placeAt(v: View, days: Days, scroll: number, was: Anchor, m: Pick<Metrics, 'H' | 'k'>): Anchor {
  const { H, k } = m;
  const idOf = (i: number): string | null => days.sits[i]?.id ?? null;
  const atEnd = scroll >= fullOf(v) - H - 2;
  if (!days.sits.length) return { day: null, sel: null, y: 0 };
  if (v.t === 4) {
    const s = slotAt(v.ribbon, scroll + lineAt(k));
    if (!s) return was;
    return { day: days.first + s.d, sel: idOf(s.i), y: (s.top4 - scroll) / H };
  }
  if (v.t === 3) {
    const x = dayBlockAt(v.ribbon, scroll + lineAt(k));
    if (!x) return was;
    return { day: days.first + x.block.d, sel: idOf(x.slot.i), y: (x.block.top - scroll) / H };
  }
  if (!('list' in v)) return was;
  const { list } = v;
  let held = stand(days, was);
  const y = held ? yAt(list, held.d) - scroll : Number.NaN;
  if (!held || y < -12 || y > H - (v.t === 2 ? 24 : 0)) {
    const d = nearestDay(days, dayAt(list, scroll + H * 0.45));
    held = d === null ? null : { d, i: days.from[d] ?? 0 };
  }
  if (!held) return was;
  // at the end with the latest held: still the latest, whatever comes in
  if (atEnd && held.d === (days.sits.at(-1)?.day ?? 0) - days.first) return { day: null, sel: null, y: 0 };
  return { day: days.first + held.d, sel: idOf(held.i), y: (yAt(list, held.d) - scroll) / H };
}
/** The scroll that puts what the anchor holds where it says. */
export function scrollFor(v: View, days: Days, a: Anchor, m: Pick<Metrics, 'H' | 'k'>): number {
  const { H } = m;
  const most = Math.max(0, fullOf(v) - H);
  const latest = a.day === null && a.sel === null;
  const held = stand(days, a);
  if (v.t <= 2 && (latest || !held)) return most;
  if (!held) return 0;
  const y = latest ? 0 : a.y * H;
  if ('list' in v) return clamp(yAt(v.list, held.d) - y, 0, most);
  const slot = v.ribbon.slots[held.i];
  const block = v.ribbon.days[held.d];
  if (!slot || !block) return 0;
  if (v.t === 4) return clamp(slot.top4 - y, 0, most);
  return clamp(block.top - y, 0, most);
}
