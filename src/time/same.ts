// One session, however many apps kept it (DESIGN.md, "Time"): the one rule, used by Time, a day's
// list and Sync. Two records are one when they overlap for over half of the longer. Yours stands for
// the session and two of yours are never one; else the longest stands, ties by start then id. Each is
// compared with the one that stands only, so a run of overlaps never chains into one long session.
import { type OnLine, type OtherSession, spans } from './other.ts';
import type { Session } from './session.ts';

/** A session as it counts: the record that stands for it, and the other apps' records of it. */
export interface Sat {
  s: OnLine;
  also: OtherSession[];
}

type Span = { from: number; to: number };
const DAY = 86_400_000;
const overlaps = (a: Span, b: Span): boolean =>
  Math.min(a.to, b.to) - Math.max(a.from, b.from) > Math.max(a.to - a.from, b.to - b.from) / 2;

export function sameSessions(ours: readonly Session[], theirs: readonly OtherSession[]): Sat[] {
  const out: Sat[] = [];
  // what each stand is compared by, filed under the day (UTC) it begins: years of both stay quick
  const days = new Map<number, { span: Span; of: Sat; mine: boolean; rank: number }[]>();
  const file = (sat: Sat, span: Span, mine: boolean): void => {
    const d = Math.floor(span.from / DAY);
    let list = days.get(d);
    if (!list) {
      list = [];
      days.set(d, list);
    }
    list.push({ span, of: sat, mine, rank: out.length });
  };
  for (const s of ours) {
    const sat: Sat = { s, also: [] };
    const x = spans(s);
    const first = x[0];
    const last = x.at(-1);
    // each stretch, and from the first to the last: another app may have kept either
    if (first && last) {
      for (const span of x) file(sat, span, true);
      if (x.length > 1) file(sat, { from: first.from, to: last.to }, true);
    }
    out.push(sat);
  }
  const longest = [...theirs].sort(
    (a, b) => b.end - b.start - (a.end - a.start) || a.start - b.start || (a.id < b.id ? -1 : 1),
  );
  for (const o of longest) {
    const span = { from: o.start, to: o.end };
    const length = o.end - o.start;
    // one that matches is under twice as long, so it began no earlier than this, and before the end
    let best: { of: Sat; mine: boolean; shared: number; rank: number } | null = null;
    for (let d = Math.floor((o.start - 2 * length) / DAY); d <= Math.floor(o.end / DAY); d++)
      for (const x of days.get(d) ?? []) {
        if (!overlaps(span, x.span)) continue;
        const shared = Math.min(span.to, x.span.to) - Math.max(span.from, x.span.from);
        const better =
          !best ||
          (x.mine !== best.mine
            ? x.mine
            : x.mine
              ? shared > best.shared || (shared === best.shared && x.rank < best.rank)
              : x.rank < best.rank);
        if (better) best = { of: x.of, mine: x.mine, shared, rank: x.rank };
      }
    if (best) best.of.also.push(o);
    else {
      const sat: Sat = { s: o, also: [] };
      file(sat, span, false);
      out.push(sat);
    }
  }
  return out;
}
