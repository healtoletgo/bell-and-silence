// Names: lengths said plainly, and an object's display name ("Name · word" for one change).
import { malletName } from '../presets.ts';
import { formOf, KIND } from './kinds.ts';
import { changedKeys, kindOf, obj, resolve } from './model.ts';
import type { Duration, Kind, PropKey, Range, Repeat, Store } from './types.ts';

// Time is said two ways, told apart in plain text as well as on screen:
// - a duration (how long): its parts with a space between, no zero padding: 5s, 1m 5s, 1h 30m;
// - a position (when, from the start): its parts joined by colons, zero padded: 0m:05s, 1h:00m:05s.
// Unit letters are lowercase, h m s; the screen sets them smaller and quieter (see setTime).

/** A duration: each of hours, minutes and seconds that is not zero, space between (2h, 1h 30m, 2m 5s). */
export function fmtSeconds(sec: number): string {
  if (sec === Number.POSITIVE_INFINITY) return '∞';
  const all = Math.round(sec);
  if (all < 60) return `${all}s`;
  const h = Math.floor(all / 3600);
  const m = Math.floor(all / 60) % 60;
  const s = all % 60;
  return [h ? `${h}h` : '', m ? `${m}m` : '', s ? `${s}s` : ''].filter(Boolean).join(' ');
}
/**
 * A length as people type it, in seconds; null when it is not one. Any of hours, minutes and
 * seconds ("1 h 30 min", "1h30m", "90 min", "45 s", "1.5 h"), or a clock ("1:30:00", "2:30");
 * a bare number is minutes.
 */
export function parseSeconds(text: string): number | null {
  const t = text.trim().toLowerCase();
  if (!t) return null;
  const clock = t.match(/^(\d+):(\d{1,2})(?::(\d{1,2}))?$/);
  if (clock) {
    const [a, b, c] = [Number(clock[1]), Number(clock[2]), clock[3] === undefined ? null : Number(clock[3])];
    return c === null ? a * 60 + b : a * 3600 + b * 60 + c;
  }
  if (/^\d+(\.\d+)?$/.test(t)) return Number(t) * 60;
  const unit: Record<string, number> = { h: 3600, m: 60, s: 1 };
  // parts may be joined by spaces or colons: 1h 30m, 1h:30m:00s
  const re = /(\d+(?:\.\d+)?)\s*(hours?|hrs|hr|h|minutes?|mins|min|m|seconds?|secs|sec|s)(?![a-z])[\s:]*/y;
  let total = 0;
  let at = 0;
  while (at < t.length) {
    re.lastIndex = at;
    const m = re.exec(t);
    if (!m) return null;
    total += Number(m[1]) * (unit[(m[2] ?? 's')[0] ?? 's'] ?? 1);
    at = re.lastIndex;
  }
  return total;
}
/** A position: minutes and seconds (0m:05s), with hours past an hour (1h:00m:05s), colons between, padded. */
export function fmtClock(t: number): string {
  if (t === Number.POSITIVE_INFINITY) return '∞';
  const s = Math.round(t);
  const ss = `${String(s % 60).padStart(2, '0')}s`;
  if (s >= 3600) return `${Math.floor(s / 3600)}h:${String(Math.floor(s / 60) % 60).padStart(2, '0')}m:${ss}`;
  return `${Math.floor(s / 60)}m:${ss}`;
}
// A civil time and a date: when in a day, and which day (Time). Lowercase am/pm with no space before
// it; a date's year only when it is not the one around it.
export const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;
/** A civil time: 7:30am, 12pm, 4:05pm (minutes only when not :00); with seconds, 4:05:12pm (seconds only when not :00). */
export function fmtCivil(d: Date, seconds = false): string {
  const h = d.getHours();
  const m = d.getMinutes();
  const s = seconds ? d.getSeconds() : 0;
  const h12 = h % 12 === 0 ? 12 : h % 12;
  const mm = m || s ? `:${String(m).padStart(2, '0')}` : '';
  return `${h12}${mm}${s ? `:${String(s).padStart(2, '0')}` : ''}${h < 12 ? 'am' : 'pm'}`;
}
/** A date: Dec 1 2026; Dec 1 within `year` (the year around it). */
export function fmtDate(d: Date, year?: number): string {
  const md = `${(MONTHS[d.getMonth()] ?? '').slice(0, 3)} ${d.getDate()}`;
  return d.getFullYear() === year ? md : `${md} ${d.getFullYear()}`;
}
/** A duration that is not known exactly: its least and most (10–20m when both are whole minutes). */
export function fmtRange(r: Range): string {
  if (r.min === r.max) return fmtSeconds(r.min);
  if (r.min >= 60 && r.max < 3600 && r.min % 60 === 0 && r.max % 60 === 0) return `${r.min / 60}–${r.max / 60}m`;
  return `${fmtSeconds(r.min)}–${fmtSeconds(r.max)}`;
}

/** What can be typed for fill, a duration's or a repeat's: the room that is left. ∞ is how it is shown. */
const FILL_WORDS: ReadonlySet<string> = new Set(['fill', '∞', 'all', 'inf']);
const isFillWord = (t: string): boolean => FILL_WORDS.has(t);

/** A duration as it is said and typed: exactly (20m), between (5–10m: chosen by chance), or fill. */
export function fmtDuration(v: Duration): string {
  return v === 'fill' ? 'fill' : fmtRange(v);
}
/**
 * A duration as it is typed: `20m`, `1h 30m`; a range `5–10m` (or `5m-10m`, `5m to 10m`), whose
 * bare left end takes the right end's unit (`30–45s` is seconds), put in order, and exact when its
 * ends are the same; or `fill`. Null when it is none of these.
 */
export function parseDuration(text: string): Duration | null {
  const t = text.trim().toLowerCase();
  if (!t) return null;
  if (isFillWord(t)) return 'fill';
  const ends = t.split(/\s*(?:–|—|-|\bto\b)\s*/);
  if (ends.length > 2) return null;
  let [a = '', b] = ends;
  if (b !== undefined && /^\d+(\.\d+)?$/.test(a)) {
    const unit = b.match(/^\d+(?:\.\d+)?\s*([a-z]+)/)?.[1];
    if (unit) a = `${a}${unit}`;
  }
  const lo = parseSeconds(a);
  const hi = b === undefined ? lo : parseSeconds(b);
  if (lo == null || hi == null || !Number.isFinite(lo) || !Number.isFinite(hi) || lo < 0 || hi < 0) return null;
  return { min: Math.round(Math.min(lo, hi)), max: Math.round(Math.max(lo, hi)) };
}
/** A repeat as it is typed: a count (`3`, `3×`; 1 is once, null), or fill (∞). Undefined when it is neither. */
export function parseRepeat(text: string): Repeat | undefined {
  const t = text.trim().toLowerCase().replace(/×$/, '').trim();
  if (isFillWord(t)) return 'fill';
  const k = Number(t);
  if (!t || !Number.isInteger(k) || k < 1) return undefined;
  return k === 1 ? null : k;
}
/** The longest length that can be typed: a day. */
export const MAX_TYPED_SECONDS = 24 * 3600;
/** What a kind's duration can be typed as, from its forms: "20m, or 5–10m for a range, or ∞". */
export function durationHint(kind: Kind): string {
  const said = KIND[kind].durations.map((f) => (f === 'exact' ? '20m' : f === 'between' ? '5–10m for a range' : '∞'));
  return said.join(', or ');
}
/**
 * What a duration's ∞ means for a kind: the time that is left; a score's makes it a piece, as long
 * as its place gives (it goes inside other scores).
 */
export const fillSaid = (kind: Kind): string =>
  kind === 'score' ? 'As long as the space it is in' : 'As long as there is time';
/** The words for the forms of a time a kind's duration takes, for the ▾ that chooses one: "Exactly or between" (fill is its ∞). */
export function durationForms(kind: Kind): string {
  const w = KIND[kind].durations.filter((f) => f !== 'fill').map((f) => (f === 'exact' ? 'exactly' : f));
  const said = w.length > 1 ? `${w.slice(0, -1).join(', ')} or ${w[w.length - 1]}` : (w[0] ?? '');
  return said.charAt(0).toUpperCase() + said.slice(1);
}
/** Whether a kind takes a duration of this form. */
export function takesDuration(kind: Kind, v: Duration): boolean {
  return KIND[kind].durations.includes(formOf(v));
}

/** What each property is called when a change is described; the rest are said from their keys. */
const SAID: Partial<Record<PropKey, string>> = {
  contact: 'mallet',
  holdIn: 'hold after the inhale',
  holdOut: 'hold after the exhale',
  highsRing: 'ring of the highs',
  roomAmount: 'room amount',
  shimmerDepth: 'shimmer depth',
  choices: 'what it chooses from',
  contents: 'what is in it',
};
const said = (key: PropKey): string => SAID[key] ?? key.replace(/[A-Z]/g, (c) => ` ${c.toLowerCase()}`);
/**
 * What was changed here, said plainly: each property it sets over what it is based on, with a word
 * for how when there is one ("mallet: felt", "force: soft", "notes"). The mallet's two values are one.
 */
export function changesSaid(S: Store, id: string): string[] {
  const ch = changedKeys(S, id).filter((k) => k !== 'shape' || !changedKeys(S, id).includes('contact'));
  return ch.map((k) => {
    if (k === 'contact' || k === 'shape') {
      const contact = resolve(S, id, 'contact');
      return typeof contact === 'number' ? `mallet: ${malletName(contact)}` : 'mallet';
    }
    const w = changeWord(S, id, k);
    return w ? `${said(k)}: ${w}` : said(k);
  });
}

/** A repeat in words, as a change says it: once, as many as fit, 3×. */
export function repeatWord(v: Repeat): string {
  return v == null ? 'once' : v === 'fill' ? 'as many as fit' : `${v}×`;
}
/** A word for one change; null when there is no short word. */
function changeWord(S: Store, id: string, key: PropKey): string | null {
  const o = obj(S, id);
  const inherited = <K extends PropKey>(k: K) => (o.proto ? resolve(S, o.proto, k) : undefined);
  switch (key) {
    case 'duration': {
      const v = resolve(S, id, 'duration');
      return v === 'fill' ? '∞' : v ? fmtRange(v) : null;
    }
    case 'repeat':
      return repeatWord(resolve(S, id, 'repeat') ?? null);
    case 'force': {
      const v = resolve(S, id, 'force');
      const inh = inherited('force');
      return typeof v === 'number' && typeof inh === 'number' ? (v < inh ? 'soft' : 'firm') : null;
    }
    case 'pitch': {
      const v = resolve(S, id, 'pitch');
      const inh = inherited('pitch');
      if (typeof v !== 'number') return null;
      return typeof inh === 'number' ? (v < inh ? 'deep' : 'high') : 'retuned';
    }
    case 'ring': {
      const v = resolve(S, id, 'ring');
      const inh = inherited('ring');
      return typeof v === 'number' && typeof inh === 'number' ? (v < inh ? 'short' : 'long') : null;
    }
    case 'choices': {
      const k = kindOf(S, id);
      return k ? `own ${KIND[k].plural.toLowerCase()}` : null;
    }
    default:
      return null;
  }
}

/** The name it is shown by: its own, or the one derived from its prototype and its changes. */
export function displayName(S: Store, id: string): string {
  const { base, change } = nameParts(S, id);
  return change ? `${base} · ${change}` : base;
}
/** The name it would have without a name of its own: "Base", or "Base · word" for one change. */
export function derivedName(S: Store, id: string): string {
  const { base, change } = derivedParts(S, id);
  return change ? `${base} · ${change}` : base;
}
/**
 * Its name in two parts, for showing them apart: the name itself, and the word for its one change
 * (null when it has a name of its own, no change, or no short word for it).
 */
export function nameParts(S: Store, id: string): { base: string; change: string | null } {
  const own = obj(S, id).own.name;
  return own ? { base: own, change: null } : derivedParts(S, id);
}
function derivedParts(S: Store, id: string): { base: string; change: string | null } {
  const o = obj(S, id);
  // a text with nothing to say is called what it is
  if (kindOf(S, id) === 'text' && !(resolve(S, id, 'choices') ?? []).some((c) => String(c).trim()))
    return { base: 'Blank', change: null };
  const base = o.proto ? displayName(S, o.proto) : o.id.charAt(0).toUpperCase() + o.id.slice(1);
  const ch = changedKeys(S, id).filter((k) => k !== 'name');
  const first = ch[0];
  if (first === undefined) return { base, change: null };
  // the mallet is two values that change together, named by the mallet it is nearest ("felt mallet")
  const contact = resolve(S, id, 'contact');
  const w = ch.every((k) => k === 'contact' || k === 'shape')
    ? typeof contact === 'number'
      ? `${malletName(contact)} mallet`
      : 'new mallet'
    : ch.length === 1
      ? changeWord(S, id, first)
      : null;
  // with no short word for the change, the name stays plain: the dot beside it says it changed
  return { base, change: w };
}

/** The first line of a thing's notes: what a list has room for (all of them are on its page). */
export const firstLine = (S: Store, id: string): string => (resolve(S, id, 'notes') ?? '').trim().split('\n')[0] ?? '';
