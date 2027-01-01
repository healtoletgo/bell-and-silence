// Other apps' sessions, as the phone's health store has them (DESIGN.md, "Health"): a type of their
// own, so export, sync and delete cannot take one. They are read afresh and never kept: nothing here
// or in their reading (studio/others.ts) writes anywhere.
import * as T from './session.ts';

export interface OtherSession {
  id: string;
  source: { id: string; name: string };
  start: number;
  end: number;
}
/** What Time shows: ours, or theirs. */
export type OnLine = T.Session | OtherSession;
export const isOther = (x: OnLine): x is OtherSession => 'source' in x;

/** What played, on the wall: ours, each stretch from its wall instant; theirs, start to end. */
export const spans = (s: OnLine): { from: number; to: number }[] =>
  isOther(s)
    ? [{ from: s.start, to: s.end }]
    : s.stretches.map((x) => ({ from: x.wall, to: x.wall + Math.max(0, x.to - x.at) * 1000 }));
export const startedAt = (s: OnLine): number => (isOther(s) ? s.start : T.startedAt(s));
/** Its name in Time: theirs, the app's. */
export const nameOf = (s: OnLine): string => (isOther(s) ? s.source.name : s.name);
/** The time covered (seconds): overlaps count once. */
export function covered(all: readonly { from: number; to: number }[]): number {
  let ms = 0;
  let until = Number.NEGATIVE_INFINITY;
  for (const x of [...all].sort((a, b) => a.from - b.from)) {
    ms += Math.max(0, x.to - Math.max(x.from, until));
    until = Math.max(until, x.to);
  }
  return ms / 1000;
}

/**
 * The shell's answer, checked: the good ones, and what was wrong with each other, by its place and
 * field only (never an app's name, a title or a time: a report is a public issue).
 */
export function othersOf(x: unknown): { sessions: OtherSession[]; bad: string[] } {
  const list = typeof x === 'object' && x !== null && 'sessions' in x ? x.sessions : undefined;
  if (!Array.isArray(list)) throw new TypeError("other apps' sessions: the answer has no list of sessions");
  const sessions: OtherSession[] = [];
  const bad: string[] = [];
  list.forEach((e: unknown, i) => {
    const o = (typeof e === 'object' && e !== null ? e : {}) as Record<string, unknown>;
    const { id, app, appName, start, end } = o;
    const wrong = [
      typeof id !== 'string' || !id ? 'id' : '',
      typeof app !== 'string' || !app ? 'app' : '',
      typeof appName !== 'string' || !appName ? 'appName' : '',
      Number.isFinite(start) ? '' : 'start',
      Number.isFinite(end) && (end as number) > (start as number) ? '' : 'end',
    ].filter(Boolean);
    if (wrong.length) bad.push(`session ${i}: ${wrong.join(', ')}`);
    else
      sessions.push({
        id: `other:${id as string}`,
        source: { id: app as string, name: appName as string },
        start: start as number,
        end: end as number,
      });
  });
  return { sessions, bad };
}
