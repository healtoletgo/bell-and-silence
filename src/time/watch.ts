// The watch's sessions (DESIGN.md, "Recording" and "Health"): the watch plays a practice as the phone
// laid it out for the catalog (a draw), keeps a record of what it played, and sends it to the phone,
// which makes it a session as the player's are and merges it in. Pure: native.ts keeps the draws
// and passes records in.
import type { Item, LayoutOptions } from '../score/index.ts';
import type { How, Played, Session, Stretch } from './session.ts';

/** What the watch alone knows of a session it played (ios/App/Watch/Player.swift `Record`): the
 *  rest is the draw it played (`drawn`), kept on the phone. */
export interface WatchRecord {
  id: string;
  /** the practice id the phone sent */
  of: string;
  /** which draw of it was played (a Draw's `drawn`) */
  drawn: number;
  tz: string;
  stretches: Stretch[];
  /** closed: the watch sends only a session that has ended */
  how: How;
  written: number;
  /** the draw itself, when the watch laid it from what it was built with: the phone never drew it */
  part?: Played;
}
/** A practice laid out for the catalog, kept until no watch session can be of it: `drawn` names it
 *  (the instant it was drawn, ms), `used` once a session of it came (the next catalog draws anew). */
export interface Draw {
  drawn: number;
  used?: boolean;
  part: Played;
}
/** Each practice's draws, oldest first. */
export type Draws = Record<string, Draw[]>;

const HOWS: readonly How[] = ['complete', 'stopped', 'interrupted'];
const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isStretch = (x: unknown): x is Stretch => isObj(x) && isNum(x['at']) && isNum(x['to']) && isNum(x['wall']);

const isPlayed = (x: unknown): x is Played => {
  if (!isObj(x)) return false;
  const { of, name, played, objects, want } = x;
  return (
    typeof of === 'string' &&
    typeof name === 'string' &&
    isObj(played) &&
    typeof played['kind'] === 'string' &&
    isNum(played['len']) &&
    isObj(objects) &&
    isObj(want) &&
    isNum(want['min']) &&
    isNum(want['max'])
  );
};

/** A record as the watch sent it (parsed JSON), or null when it is not one. */
export function watchRecordOf(x: unknown): WatchRecord | null {
  if (!isObj(x)) return null;
  const { id, of, drawn, tz, stretches, how, written, part } = x;
  if (part !== undefined && !isPlayed(part)) return null;
  if (typeof id !== 'string' || !id || typeof of !== 'string' || !of || !isNum(drawn) || typeof tz !== 'string')
    return null;
  if (!Array.isArray(stretches) || !stretches.every(isStretch) || !HOWS.includes(how as How) || !isNum(written))
    return null;
  return { id, of, drawn, tz, stretches, how: how as How, written, ...(part ? { part } : {}) };
}

/**
 * The session the watch played: its draw (the phone's own, or the one the record carries), and the record.
 * Without either (the phone's storage
 * cleared), the practice as one item of the length played, named as the store names it now (`name`),
 * written a moment earlier: a session the watch sent again after its draw was let go does not replace
 * the whole one already kept (merge.ts `later`).
 */
export function sessionOf(r: WatchRecord, draw: Draw | undefined, name: string): Session {
  const { drawn: _drawn, part: sent, ...own } = r;
  const part = draw?.part ?? sent;
  if (part) return { ...own, ...part };
  const len = Math.max(0, ...r.stretches.map((x) => x.to));
  const played: Item = { path: [], id: r.of, kind: 'score', len, known: true, at: 0, atKnown: true, t: 0 };
  return {
    ...own,
    written: own.written - 1,
    name,
    played,
    objects: { [r.of]: { id: r.of, proto: 'score', own: { name } } },
    want: { min: len, max: len },
  };
}

/** What the shell says of a watch: what holds the bells sent for one (the phone, by an id that a new phone
 *  does not share), and the watches there are to send to now. */
export interface WatchThere {
  phone: string;
  watches: string[];
}

/** The bells already sent for a watch: to which (the phone's id and the watches'), and their keys. */
export interface Sent {
  to: string;
  keys: string[];
}
/**
 * The bells the watch there has, from what was kept (JSON; null when nothing was), or null when there is
 * no watch to send to. Another phone (one restored from a backup) or another watch has none. A watch out
 * of reach that this phone has sent to is still one: what is sent waits for it.
 */
export function sentTo(kept: string | null, at: WatchThere): Sent | null {
  const x: unknown = kept === null ? null : JSON.parse(kept);
  // an earlier build's list of keys names no watch: they are sent anew
  const old = isObj(x) && typeof x['to'] === 'string' && Array.isArray(x['keys']) ? (x as unknown as Sent) : null;
  if (!at.watches.length) return old?.to.startsWith(`${at.phone} `) ? old : null;
  const to = [at.phone, ...[...at.watches].sort()].join(' ');
  return { to, keys: old?.to === to ? old.keys : [] };
}

/** How many of a practice's draws are kept: what a watch may still hold, though it was away while the practice changed. */
export const KEPT_DRAWS = 5;
/**
 * The draws worth keeping: the last few of each practice there still is. A session of one let go is still
 * kept, as one item of the length played (sessionOf), or with the draw it carries.
 */
export const pruned = (d: Draws, there: (id: string) => boolean): Draws =>
  Object.fromEntries(
    Object.entries(d)
      .filter(([id]) => there(id))
      .map(([id, mine]) => [id, mine.slice(-KEPT_DRAWS)]),
  );

/** A watch's session this build cannot read, kept on the phone as it came, with the draw it names when
 *  that can be told, until a build that reads it. */
export interface Unread {
  json: string;
  draw?: Draw;
}
/** The unread with `json` among them, or null when it already is. */
export function setAside(kept: Unread[], json: string, x: unknown, draws: Draws): Unread[] | null {
  if (kept.some((u) => u.json === json)) return null;
  const draw =
    isObj(x) && typeof x['of'] === 'string' && isNum(x['drawn'])
      ? draws[x['of']]?.find((d) => d.drawn === x['drawn'])
      : undefined;
  return [...kept, { json, ...(draw ? { draw } : {}) }];
}

/** The draw a record was played from. */
export const drawOf = (d: Draws, r: WatchRecord): Draw | undefined => d[r.of]?.find((x) => x.drawn === r.drawn);

/**
 * The draws once a record of one has come: its practice's older draws go (the watch sends its
 * sessions in the order they ended, and plays one at a time, so none of an older draw is still to
 * come), and this one is used (the next catalog draws the practice anew).
 */
export function heard(d: Draws, r: WatchRecord): Draws {
  const mine = d[r.of];
  if (!mine) return d;
  return {
    ...d,
    [r.of]: mine.filter((x) => x.drawn >= r.drawn).map((x) => (x.drawn === r.drawn ? { ...x, used: true } : x)),
  };
}

/** Chance drawn from a seed: the same seed lays a practice out the same way again (mulberry32). */
export function chanceFrom(seed: number): Required<LayoutOptions> {
  let a = seed >>> 0;
  const next = (): number => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    draw: (_, r) => r.min + next() * (r.max - r.min),
    pick: (_, n) => Math.floor(next() * n),
  };
}
