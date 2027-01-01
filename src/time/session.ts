// A session: one play of a score as the whole, remembered (DESIGN.md, "Time: remembered and
// intended"). What it played is kept as it was laid out, cut to what played, with the least of
// each object the drawing needs, so it draws without the store and never changes when the score
// does. Pure: the clock is passed in, so every rule here is tested.
import type { Item, Obj, Range, Store } from '../score/index.ts';
import * as K from '../score/index.ts';

/** How a session ended: played through, stopped by Close, or found unclosed (never extended). */
export type How = 'complete' | 'stopped' | 'interrupted';
/** One stretch that played: from a position to a position, begun at a wall instant (ms since 1970). */
export interface Stretch {
  at: number;
  to: number;
  wall: number;
}
export interface Session {
  id: string;
  /** the score played; it may be deleted later, and the session stays whole */
  of: string;
  /** its name then */
  name: string;
  /** the layout Play made, whole: what played is the stretches (drawn cut, by `playedPart`) */
  played: Item;
  /** each object in it, flattened to what drawing it needs (its kind, name, glyph, duration, repeat) */
  objects: Record<string, Obj>;
  /** the duration asked; ∞ for a piece played open */
  want: Range;
  /** the time zone it was played in */
  tz: string;
  stretches: Stretch[];
  /** null while it is the open session */
  how: How | null;
  /** when it was last written (ms): an open one not written for INTERRUPTED_AFTER is interrupted */
  written: number;
  /** what you wrote about it (Time writes these and its rating; the player, its stretches and how) */
  notes?: string;
  /** how it was, 1 to RATING_MAX; none when absent */
  rating?: Rating;
}
/** Each rating, 1 to RATING_MAX: the one list of them. */
export const RATINGS = [1, 2, 3, 4, 5] as const;
export type Rating = (typeof RATINGS)[number];
/** The most a rating can be: a rating is 1 to this. */
export const RATING_MAX = RATINGS.length;
/** A rating as read from anywhere (a file, another device): an integer 1 to RATING_MAX, else none. */
export const ratingOf = (x: unknown): Rating | undefined =>
  typeof x === 'number' && Number.isInteger(x) && x >= 1 && x <= RATING_MAX ? (x as Rating) : undefined;
/** What Time writes of a session, its own (what you say about it); the player writes the rest. */
export const TIME_OWN = ['notes', 'rating'] as const;
type TimeOwn = Pick<Session, (typeof TIME_OWN)[number]>;
/** A session without what Time writes. */
function withoutTime(s: Session): Session {
  const out = { ...s };
  for (const k of TIME_OWN) delete out[k];
  return out;
}
/**
 * What the player writes of a session over what is kept: its own (stretches, how, all but what Time
 * writes), and what Time writes (TIME_OWN, and the name it may have changed) as it is kept, never its own older copy.
 */
export function withKept(s: Session, was: Session | undefined): Session {
  const own: TimeOwn = {};
  for (const k of TIME_OWN) if (was?.[k] !== undefined) Object.assign(own, { [k]: was[k] });
  return { ...withoutTime(s), ...own, name: was?.name ?? s.name };
}
/** It, with these notes (none when they are empty), written now. */
export function withNotes(s: Session, notes: string, now: number): Session {
  const { notes: _was, ...rest } = s;
  const v = notes.trim();
  return v ? { ...rest, notes: v, written: now } : { ...rest, written: now };
}
/** It, renamed (kept as it was when the name is empty), written now. */
export function withName(s: Session, name: string, now: number): Session {
  const v = name.trim();
  return v && v !== s.name ? { ...s, name: v, written: now } : s;
}
/** It, with this rating (none when null), written now. */
export function withRating(s: Session, rating: Rating | null, now: number): Session {
  const { rating: _was, ...rest } = s;
  return rating ? { ...rest, rating, written: now } : { ...rest, written: now };
}
/** A deleted session: kept as its id, so a merge can tell deleted from never had. */
export interface Tombstone {
  id: string;
  deleted: number;
}
export type Kept = Session | Tombstone;
export const isTombstone = (k: Kept): k is Tombstone => 'deleted' in k;

/** How often the open session is written while it plays (ms); the watch's too (ios/App/Watch/Player.swift Record.checkpoint). */
export const CHECKPOINT_MS = 15_000;
/**
 * A play is kept (written, and so on the line, synced, in Health) once it has played this long (s), or
 * when it plays to its end: before that, leaving the player is Cancel and keeps nothing. The watch
 * keeps every play (a hole, named in DESIGN.md "Recording").
 */
export const KEEP_S = 30;
/** An open session not written for this long is not playing anywhere (another tab writes every CHECKPOINT_MS). */
export const INTERRUPTED_AFTER = 2 * CHECKPOINT_MS;

/** A new session id: the time and a random tail, unique without coordination (the watch makes them so too: Player.swift Record.newId). */
export const sessionId = (now: number): string =>
  `s${now.toString(36)}${Math.floor(Math.random() * 36 ** 5)
    .toString(36)
    .padStart(5, '0')}`;

/** Each object in a laid-out tree, flattened to what drawing it needs. */
function objectsOf(S: Store, root: Item): Record<string, Obj> {
  const out: Record<string, Obj> = {};
  const visit = (it: Item): void => {
    if (it.kind !== 'fill' && !out[it.id]) {
      const kind = K.kindOf(S, it.id);
      if (kind) {
        const own: Obj['own'] = { name: K.displayName(S, it.id) };
        const icon = K.resolve(S, it.id, 'icon');
        if (icon) own.icon = icon;
        const duration = K.resolve(S, it.id, 'duration');
        if (duration) own.duration = duration;
        const repeat = K.resolve(S, it.id, 'repeat');
        if (repeat != null) own.repeat = repeat;
        out[it.id] = { id: it.id, proto: kind, own };
      }
    }
    for (const c of it.children ?? []) visit(c);
    for (const r of it.runs ?? []) visit(r);
  };
  visit(root);
  return out;
}
/**
 * Every object drawing it asks for: those it keeps, and a plain stand-in of its kind for each it names and does
 * not. A silence that filled the time left was never kept with a session, nor the practice when what played was a
 * draft of it. `has`: what the store has anyway (the built-ins).
 */
export function objectsIn(s: Session, has: (id: string) => boolean): Record<string, Obj> {
  // a plain bell (or any bare kind) was kept as made from itself: the built-in is what it was
  const out = Object.fromEntries(Object.entries(s.objects).filter(([id, o]) => o.proto !== id));
  const stand = (id: string, proto: string, own: Obj['own']): void => {
    if (!out[id] && !has(id)) out[id] = { id, proto, own };
  };
  stand(s.of, 'score', { name: s.name });
  const visit = (it: Item): void => {
    stand(it.id, it.kind === 'fill' ? 'silence' : it.kind, {});
    for (const c of it.children ?? []) visit(c);
    for (const c of it.runs ?? []) visit(c);
  };
  visit(s.played);
  return out;
}
/** A tree cut at a position: what starts after it is left out (a run, a child; a bell at it struck), and what runs past it ends there. */
export function cutAt(it: Item, until: number): Item {
  const keep = (c: Item): boolean => c.t == null || c.t <= until;
  const out: Item = { ...it };
  if (it.t != null && it.t + it.len > until) out.len = Math.max(0, until - it.t);
  if (it.children) out.children = it.children.filter(keep).map((c) => cutAt(c, until));
  if (it.runs) out.runs = it.runs.filter(keep).map((c) => cutAt(c, until));
  return out;
}

/** What a session is of, known before it plays: the score, its name, the layout Play made, its objects, the duration asked. */
export type Played = Pick<Session, 'of' | 'name' | 'played' | 'objects' | 'want'>;
/** What a session of this score, laid out so, would be of (the player's, and the watch's: native.ts keeps it per draw). */
export function playedOf(S: Store, id: string, played: Item, want: Range): Played {
  return {
    // of the practice in the catalog: itself, or what its draft (or its copy set for one run) is of
    of: K.isCatalog(S, id) ? id : (K.basedOn(S, id) ?? id),
    // its own name, without what was changed (Sit, not Sit · 20s): the session says how long itself
    name: K.nameParts(S, id).base,
    played,
    objects: objectsOf(S, played),
    want,
  };
}
/** A session started as its first stretch starts. */
export function start(S: Store, id: string, played: Item, want: Range, now: number, at: number): Session {
  return {
    id: sessionId(now),
    ...playedOf(S, id, played, want),
    tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
    stretches: [{ at, to: at, wall: now }],
    how: null,
    written: now,
  };
}
/** A stretch begins (Resume, or Play again after Close): it is the open session again. */
export const begin = (s: Session, now: number, at: number): Session => ({
  ...s,
  stretches: [...s.stretches, { at, to: at, wall: now }],
  how: null,
  written: now,
});
/** The last stretch has reached `pos` (a checkpoint, or its end). */
export function reach(s: Session, now: number, pos: number): Session {
  const last = s.stretches.at(-1);
  if (!last) return s;
  return { ...s, stretches: [...s.stretches.slice(0, -1), { ...last, to: Math.max(last.to, pos) }], written: now };
}
/** It ends, and how (Resume may make it open again: so what it played is kept whole). */
export const close = (s: Session, now: number, how: How): Session => ({ ...s, how, written: now });
/** What it played, as drawn: the tree cut where its furthest stretch got to. */
export const playedPart = (s: Session): Item => cutAt(s.played, Math.max(0, ...s.stretches.map((x) => x.to)));
/** An open session found not playing (not written for INTERRUPTED_AFTER): interrupted where it was last written. */
export const stale = (s: Session, now: number): boolean => s.how === null && now - s.written > INTERRUPTED_AFTER;

/** Time played: the stretches' lengths (a pause is between them; silence within one is practice). */
export const timePlayed = (s: Session): number => s.stretches.reduce((a, x) => a + Math.max(0, x.to - x.at), 0);
/**
 * Rule one, for a play found stale (and for what is worth writing while it is open): it has played
 * KEEP_S (a pause not counted), or played to its end. Done does not ask this (doneKeeps).
 */
export const kept = (s: Session): boolean => s.how === 'complete' || timePlayed(s) >= KEEP_S;
/** Rule two, for Done and Again: any time played keeps it (Done is a person saying they sat). */
export const doneKeeps = (s: Session): boolean => timePlayed(s) > 0;
/** Whether a stretch of it reached the end of what was laid out (never an open piece, which has none). */
export const reachedEnd = (s: Session): boolean =>
  Number.isFinite(s.played.len) && s.stretches.some((x) => x.to >= s.played.len - 1e-6);
/**
 * Done at `at`: the session closed (complete when it had played to its end, else stopped), to be
 * written, with Resume offered when stopped; null when no time was played (nothing is kept).
 */
export function leave(s: Session, now: number, at: number): Session | null {
  const r = reach(s, now, at);
  const c = close(r, now, reachedEnd(r) ? 'complete' : 'stopped');
  return doneKeeps(c) ? c : null;
}
/** When it began: its first stretch's wall instant. */
export const startedAt = (s: Session): number => s.stretches[0]?.wall ?? s.written;
/** Whether a position was played: within a stretch (what End skipped, or what came after a stop, was not). */
export const playedAt = (s: Session, pos: number): boolean => s.stretches.some((x) => pos >= x.at && pos <= x.to);

/** What a session's samples say of it in Apple Health: what played, its notes and its rating. */
export interface About {
  name: string;
  notes?: string;
  rating?: Rating;
}
export const aboutOf = (s: Session): About => ({
  name: s.name,
  ...(s.notes ? { notes: s.notes } : {}),
  ...(s.rating ? { rating: s.rating } : {}),
});
/** Whether two Abouts say the same: every key, the same value. */
export function sameAbout(a: About, b: About): boolean {
  const ka = Object.keys(a) as (keyof About)[];
  return ka.length === Object.keys(b).length && ka.every((k) => a[k] === b[k]);
}
/** A sample of mindful time, as Apple Health keeps it: its own id, from, to (ms). */
export interface Mindful {
  id: string;
  start: number;
  end: number;
}
/**
 * What a session is in Apple Health: each stretch that played a second or more (its pauses are not
 * practice), once the session is final; `${session}:${i}` names each, so it is written once.
 */
export function mindfulOf(s: Session): Mindful[] {
  if (s.how === null) return [];
  return s.stretches
    .map((x, i) => ({ id: `${s.id}:${i}`, start: x.wall, end: x.wall + (x.to - x.at) * 1000 }))
    .filter((m) => m.end - m.start >= 1000);
}
