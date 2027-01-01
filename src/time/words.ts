// What Time and Sync say: days, hours, lengths, and a row as a screen reader hears it. Pure.
import { fmtCivil, fmtDate, fmtSeconds, MONTHS } from '../score/names.ts';
import { type BadZone, civil, type Sit } from './days.ts';
import { covered, isOther, nameOf, type OnLine, spans, startedAt } from './other.ts';

const DAY = 86_400_000;
export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;

/** A number of things, in figures: 1,204. The app's words are English, and so are its figures, whatever the device's. */
export const numberSaid = (n: number): string => n.toLocaleString('en');
/** A search that found nothing says what it looked for. */
export const nothingMatches = (query: string): string => `Nothing matches ‘${query.trim()}’.`;
/** An hour of the day (7.25) as a clock says it: 7:15am. */
export function clockSaid(h: number): string {
  const m = Math.floor(h * 60 + 1e-6) % 1440;
  // a day with no turn of the clocks in it, anywhere
  return fmtCivil(new Date(2000, 0, 1, Math.floor(m / 60), m % 60));
}
/** A length: to the second under a minute, else to the minute (30s, 45m, 1h 5m). */
export const lengthSaid = (secs: number): string => fmtSeconds(secs < 60 ? secs : Math.round(secs / 60) * 60);
/** A total: as a length, and past a hundred hours in hours alone. */
export const totalSaid = (secs: number): string =>
  secs >= 360_000 ? `${numberSaid(Math.floor(secs / 3600))}h` : lengthSaid(secs);
const plural = (n: number, one: string): string => `${numberSaid(n)} ${one}${n === 1 ? '' : 's'}`;
export const countSaid = (n: number): string => plural(n, 'session');
export const starsSaid = (n: number): string => plural(n, 'star');
/** A length read aloud: 1 hour 5 minutes. */
export function spokenLength(secs: number): string {
  if (secs < 60) return plural(Math.round(secs), 'second');
  const all = Math.round(secs / 60);
  const h = Math.floor(all / 60);
  const m = all % 60;
  return [h ? plural(h, 'hour') : '', m ? plural(m, 'minute') : ''].filter(Boolean).join(' ');
}
/** Names in a sentence: Calm; Calm and Watch; Calm, Watch and Oak. */
export const listSaid = (a: readonly string[]): string =>
  a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`;

/** A day by its number, as written: in a row short (Tue 13), on its own page whole. `today`: its number. */
export function dayName(day: number, today: number, short: boolean): string {
  if (day === today) return 'Today';
  if (day === today - 1) return 'Yesterday';
  const d = new Date(day * DAY);
  const w = WEEKDAYS[d.getUTCDay()] ?? '';
  if (short) return `${w.slice(0, 3)} ${d.getUTCDate()}`;
  const year = d.getUTCFullYear() === new Date(today * DAY).getUTCFullYear() ? '' : ` ${d.getUTCFullYear()}`;
  return `${w} ${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}${year}`;
}
const fullDate = (day: number): string => {
  const d = new Date(day * DAY);
  return `${WEEKDAYS[d.getUTCDay()]} ${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()} ${d.getUTCFullYear()}`;
};

const sitSpoken = (s: Sit): string =>
  [
    clockSaid(s.h),
    s.name,
    spokenLength(s.secs),
    s.mine ? '' : 'from another app',
    s.rating ? starsSaid(s.rating) : '',
    s.notes ?? '',
  ]
    .filter(Boolean)
    .join(', ');
/** A day's row as a screen reader hears it, by how many sessions it has. */
export function daySpoken(sits: readonly Sit[], secs: number, today: number): string {
  const first = sits[0];
  if (!first) return '';
  const near = first.day === today || first.day === today - 1 ? `${dayName(first.day, today, true)}, ` : '';
  const date = `${near}${fullDate(first.day)}`;
  if (sits.length === 1) return `${date}, ${sitSpoken(first)}`;
  if (sits.length === 2) return `${date}, 2 sessions. ${sits.map((s) => sitSpoken(s).replace(/\.$/, '')).join('. ')}`;
  const theirs = sits.filter((s) => !s.mine).length;
  const notes = sits.filter((s) => s.notes).length;
  const until = Math.max(...sits.flatMap((s) => s.marks.map((m) => m.h + m.len)));
  const from = theirs === 1 ? 'another app' : 'other apps';
  return [
    date,
    countSaid(sits.length),
    spokenLength(secs),
    `from ${clockSaid(first.h)} to ${clockSaid(until)}`,
    theirs ? `${theirs === sits.length ? 'all' : theirs} from ${from}` : '',
    notes ? `${notes} with notes` : '',
  ]
    .filter(Boolean)
    .join(', ');
}
export const sitLabel = sitSpoken;

/** A moment as a zone's clock shows it, as a Date whose own date and time are those (for saying only). */
function shown(ms: number, tz: string | undefined, phone: string, bad: BadZone): Date {
  const c = civil(ms, tz ?? phone, phone, bad);
  const d = new Date(c.day * DAY);
  const m = Math.floor(c.h * 60 + 1e-6);
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), Math.floor(m / 60), m % 60);
}
export interface Zones {
  /** the phone's */
  phone: string;
  bad: BadZone;
}
/** A date: Mon Nov 30 (with its year when it is not this one). */
export function dateSaid(ms: number, now: number, z: Zones, tz?: string): string {
  const d = shown(ms, tz, z.phone, z.bad);
  return `${(WEEKDAYS[d.getDay()] ?? '').slice(0, 3)} ${fmtDate(d, shown(now, undefined, z.phone, z.bad).getFullYear())}`;
}
/** A day as a person says it: Today, Yesterday, else its date. */
export function daySaid(ms: number, now: number, z: Zones, tz?: string): string {
  const day = civil(ms, tz ?? z.phone, z.phone, z.bad).day;
  const today = civil(now, z.phone, z.phone, z.bad).day;
  if (day === today) return 'Today';
  if (day === today - 1) return 'Yesterday';
  return dateSaid(ms, now, z, tz);
}
/** Sessions said together: the name they share, if they do; how many; and how long they played. */
export function groupSaid(g: readonly OnLine[]): { name: string; count: string; played: string } {
  const first = g[0] ? nameOf(g[0]) : '';
  const name = g.every((s) => nameOf(s) === first) ? first : '';
  return {
    name,
    count: g.length > 1 ? countSaid(g.length) : '',
    // the time covered: what overlaps counts once
    played: lengthSaid(covered(g.flatMap(spans))),
  };
}
/** When a session was: Today, 11:38am. Its start alone. */
export function whenSaid(s: OnLine, now: number, z: Zones): string {
  const tz = isOther(s) ? undefined : s.tz;
  const from = startedAt(s);
  return `${daySaid(from, now, z, tz)}, ${fmtCivil(shown(from, tz, z.phone, z.bad))}`;
}
/** A moment's time of day by a zone's clock: 11:38am. */
export const timeSaid = (ms: number, z: Zones, tz?: string): string => fmtCivil(shown(ms, tz, z.phone, z.bad));
