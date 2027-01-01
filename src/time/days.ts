// Sessions by the day and the hour they were sat (DESIGN.md, "Time"). Yours by the clock of the zone
// it was sat in; another app's by the phone's (their records carry none). A day is a calendar date,
// numbered, so a day of 23 or 25 hours is one day like any other. Pure: the clock and the zone are passed in.
import { covered, isOther, nameOf, spans, startedAt } from './other.ts';
import type { Sat } from './same.ts';
import type { Rating } from './session.ts';

const DAY = 86_400_000;

/** A moment as a clock on the wall shows it: which day (days since 1970's first) and the hour, 0 to 24. */
export interface Civil {
  day: number;
  h: number;
}
const formats = new Map<string, Intl.DateTimeFormat | Error>();
function formatOf(tz: string): Intl.DateTimeFormat | Error {
  let f = formats.get(tz);
  if (!f) {
    try {
      // an empty or missing zone would silently be this one's
      if (!tz) throw new RangeError('no time zone kept');
      f = new Intl.DateTimeFormat('en-US-u-ca-gregory-hc-h23', {
        timeZone: tz,
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
        hour: 'numeric',
        minute: 'numeric',
        second: 'numeric',
      });
    } catch (err) {
      // not swallowed: every caller is given it, to say, and reads by the phone's zone instead
      f = err as Error;
    }
    formats.set(tz, f);
  }
  return f;
}
/** Told of each zone that could not be read, and why. */
export type BadZone = (tz: string, why: Error) => void;
export function civil(ms: number, tz: string, phone: string, bad: BadZone): Civil {
  let f = formatOf(tz);
  if (f instanceof Error) {
    bad(tz, f);
    f = formatOf(phone);
    if (f instanceof Error) throw f;
  }
  let y = 0;
  let mo = 0;
  let d = 0;
  let h = 0;
  for (const p of f.formatToParts(ms)) {
    if (p.type === 'year') y = +p.value;
    else if (p.type === 'month') mo = +p.value;
    else if (p.type === 'day') d = +p.value;
    else if (p.type === 'hour') h += +p.value % 24;
    else if (p.type === 'minute') h += +p.value / 60;
    else if (p.type === 'second') h += +p.value / 3600;
  }
  return { day: Date.UTC(y, mo - 1, d) / DAY, h };
}

/** A session as the page needs it. */
export interface Sit extends Sat {
  id: string;
  mine: boolean;
  /** the day its first stretch began, and the hour then */
  day: number;
  h: number;
  /** the zone its times are said in */
  tz: string;
  name: string;
  /** the time covered, seconds: pauses are not in it */
  secs: number;
  /** each stretch that played, in hours of its day, cut at the day's edge */
  marks: { h: number; len: number }[];
  notes?: string;
  rating?: Rating;
}
export interface Month {
  /** its first day shown, and the day after its last: indexes into the days */
  d: number;
  end: number;
  y: number;
  /** 0 January */
  m: number;
  n: number;
  secs: number;
}
export interface Days {
  /** in the order of day, then hour */
  sits: Sit[];
  /** the day the first row is, and how many rows */
  first: number;
  N: number;
  /** today's row (the last, unless a session is dated after it: sat further east) */
  today: number;
  /** where each day's sessions begin in `sits` (N + 1 of them) */
  from: Int32Array;
  /** how much a row says: none, one session, two, or more */
  form: Uint8Array;
  /** the time covered each day, seconds */
  secs: Float64Array;
  months: Month[];
  years: { y: number; d: number; end: number; n: number; secs: number }[];
  /** only what was found: an empty day takes no room, and a month of none has no head */
  found?: boolean;
}

export function workOut(sats: readonly Sat[], phone: string, now: number, bad: BadZone): Days {
  const sits: Sit[] = sats.map((x) => {
    const s = x.s;
    const other = isOther(s);
    const tz = other ? phone : s.tz;
    const start = civil(startedAt(s), tz, phone, bad);
    const played = spans(s);
    const marks = played.map((p, i) => {
      // the first stretch is the start itself: no second look at the clock
      const at = i ? civil(p.from, tz, phone, bad) : start;
      const h = Math.min(24, Math.max(0, at.h + (at.day - start.day) * 24));
      return { h, len: Math.min((p.to - p.from) / 3_600_000, 24 - h) };
    });
    return {
      ...x,
      id: s.id,
      mine: !other,
      day: start.day,
      h: start.h,
      tz,
      name: nameOf(s),
      secs: covered(played),
      marks,
      ...(!other && s.notes ? { notes: s.notes } : {}),
      ...(!other && s.rating ? { rating: s.rating } : {}),
    };
  });
  sits.sort((a, b) => a.day - b.day || a.h - b.h || (a.id < b.id ? -1 : 1));
  const todayAt = civil(now, phone, phone, bad).day;
  const first = Math.min(sits[0]?.day ?? todayAt, todayAt);
  const last = Math.max(sits.at(-1)?.day ?? todayAt, todayAt);
  return byDay(sits, first, todayAt - first, last - first + 1);
}
/** The same calendar with fewer of its sessions (`keep`, by place in `days.sits`). */
export function only(days: Days, keep: (s: Sit, i: number) => boolean): Days {
  return { ...byDay(days.sits.filter(keep), days.first, days.today, days.N), found: true };
}
/** Sessions in the order of day then hour, by the day. */
function byDay(sits: Sit[], first: number, today: number, N: number): Days {
  const from = new Int32Array(N + 1);
  for (const s of sits) from[s.day - first + 1] = (from[s.day - first + 1] ?? 0) + 1;
  for (let d = 0; d < N; d++) from[d + 1] = (from[d + 1] ?? 0) + (from[d] ?? 0);
  const form = new Uint8Array(N);
  const secs = new Float64Array(N);
  for (let d = 0; d < N; d++) {
    const a = from[d] ?? 0;
    const b = from[d + 1] ?? 0;
    form[d] = Math.min(b - a, 3);
    if (b - a === 1) secs[d] = sits[a]?.secs ?? 0;
    else if (b > a) secs[d] = covered(sits.slice(a, b).flatMap((x) => spans(x.s)));
  }
  const months: Month[] = [];
  for (let d = 0; d < N; d++) {
    const date = new Date((first + d) * DAY);
    if (d === 0 || date.getUTCDate() === 1)
      months.push({ d, end: N, y: date.getUTCFullYear(), m: date.getUTCMonth(), n: 0, secs: 0 });
  }
  const years: Days['years'] = [];
  months.forEach((m, i) => {
    m.end = months[i + 1]?.d ?? N;
    m.n = (from[m.end] ?? 0) - (from[m.d] ?? 0);
    for (let d = m.d; d < m.end; d++) m.secs += secs[d] ?? 0;
    const y = years.at(-1);
    if (y?.y === m.y) {
      y.end = m.end;
      y.n += m.n;
      y.secs += m.secs;
    } else years.push({ y: m.y, d: m.d, end: m.end, n: m.n, secs: m.secs });
  });
  return { sits, first, N, today, from, form, secs, months, years };
}
