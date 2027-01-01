// How sessions are set out on Time's line (drawn by studio/timeline.ts): worked out once for a list, however long,
// so that drawing any stretch of it is only looking it up.
import { covered, isOther, type OnLine, spans, startedAt } from './other.ts';

/** How thick a session's mark is, pixels: yours, and another app's. */
export const YOURS = 14;
export const THEIRS = 6;
/** Between two of yours beside each other. */
const GAP = 4;

/** A session as the line needs it, worked out once: what it played, from its first moment to its last, and how far
 * from the line's middle its mark is, pixels. */
export interface Mark {
  s: OnLine;
  spans: { from: number; to: number }[];
  from: number;
  to: number;
  off: number;
}
/** The sessions set out on the line: in the order they began, where their marks are, and their labels' groups. */
export interface Plan {
  marks: Mark[];
  /** how far from the line's middle the furthest mark is */
  widest: number;
  /** the longest of them, ms: how far back one still going on may have begun */
  longest: number;
  groups: Mark[][];
}
/** Kept by the list it was made from, so drawing again (a label selected, a turn) does not work it out again. */
const plans = new WeakMap<readonly OnLine[], { room: number; plan: Plan }>();
/** `room`: how far apart (ms) two labels must begin to stand apart. */
export function planOf(sessions: readonly OnLine[], room: number): Plan {
  const had = plans.get(sessions);
  if (had && had.room === room) return had.plan;
  const marks: Mark[] = sessions
    .map((s) => {
      const x = spans(s);
      const from = startedAt(s);
      return { s, spans: x, from, to: Math.max(from, ...x.map((y) => y.to)), off: 0 };
    })
    .sort((a, b) => a.from - b.from);
  // tracks, by overlap in time only: longest first, each on the nearest track where it overlaps
  // nothing. Yours are on the line, and beside it when they overlap; other apps' are thin strokes beside
  // yours, never on the line. Only sessions that run into each other can share a stretch, so each
  // such cluster is set out by itself
  let widest = 0;
  const tracked = (these: Mark[], place: (m: Mark, track: number) => void): number => {
    const taken: { from: number; to: number }[][] = [];
    const byLength = these.map((m) => ({ m, length: covered(m.spans) })).sort((a, b) => b.length - a.length);
    for (const { m } of byLength) {
      let k = taken.findIndex((tr) => !tr.some((x) => m.spans.some((y) => y.from < x.to && x.from < y.to)));
      if (k < 0) k = taken.push([]) - 1;
      taken[k]?.push(...m.spans);
      place(m, k);
    }
    return taken.length;
  };
  const setOut = (these: Mark[]): void => {
    const mine = these.filter((m) => !isOther(m.s));
    const yours = tracked(mine, (m, k) => {
      m.off = k * (YOURS + GAP);
    });
    const first = Math.max(0, yours - 1) * (YOURS + GAP) + YOURS / 2 + 2 + THEIRS / 2;
    tracked(
      these.filter((m) => isOther(m.s)),
      (m, k) => {
        m.off = first + k * (THEIRS + 2);
      },
    );
    for (const m of these) widest = Math.max(widest, m.off);
  };
  let cluster: Mark[] = [];
  let until = Number.NEGATIVE_INFINITY;
  for (const m of marks) {
    if (m.from >= until && cluster.length) {
      setOut(cluster);
      cluster = [];
    }
    cluster.push(m);
    until = Math.max(until, m.to);
  }
  if (cluster.length) setOut(cluster);
  // labels, by distance only (across every track): a session begins a new label when it begins
  // clear of the last label's room, else it joins it
  const groups: Mark[][] = [];
  let groupFrom = Number.NEGATIVE_INFINITY;
  for (const m of marks) {
    const g = groups.at(-1);
    if (g && m.from < groupFrom + room) g.push(m);
    else {
      groups.push([m]);
      groupFrom = m.from;
    }
  }
  const longest = marks.reduce((n, m) => Math.max(n, m.to - m.from), 0);
  const plan = { marks, widest, longest, groups };
  plans.set(sessions, { room, plan });
  return plan;
}
/** The first of `list` (in time order) that begins at `ms` or after. */
export function firstFrom(list: readonly { from: number }[], ms: number): number {
  let lo = 0;
  let hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((list[mid]?.from ?? 0) < ms) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
