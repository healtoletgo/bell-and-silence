// When a practice's bells ring, as its line and its arc draw them: which of them chance decides,
// where their marks stand, and what a screen reader hears of them.
import * as K from '../score/index.ts';

export interface Bell {
  /** 0..1 of the span the bells are placed in */
  at: number;
  /** whether when it rings (or whether it does) is left to chance */
  chance: boolean;
}

/** Each strike's time, by which strike of which bell it is. */
function strikes(events: K.Layout['events']): Map<string, number> {
  const nth = new Map<string, number>();
  const at = new Map<string, number>();
  for (const e of events) {
    if (e.kind !== 'bell') continue;
    const i = nth.get(e.id) ?? 0;
    nth.set(e.id, i + 1);
    at.set(`${e.id} ${i}`, e.t);
  }
  return at;
}
/** The strikes in one way the chances could fall: `k` of the way along each. */
const fallen = (S: K.Store, id: string, want: K.Range, k: number): Map<string, number> =>
  strikes(
    K.layout(S, id, want, {
      draw: (_, r) => r.min + k * (r.max - r.min),
      pick: (_, n) => Math.floor(k * (n - 1)),
    }).events,
  );

/**
 * The bells of one laying out (`events`), within `span` seconds. Each is by chance for itself: when
 * its own time moves as the chances fall another way, or it may not ring at all.
 */
export function bellsOf(S: K.Store, id: string, want: K.Range, events: K.Layout['events'], span: number): Bell[] {
  const early = fallen(S, id, want, 0);
  const late = fallen(S, id, want, 1);
  return [...strikes(events)]
    .filter(([, t]) => t <= span)
    .map(([key, t]) => {
      const a = early.get(key);
      const b = late.get(key);
      return { at: t / span, chance: a === undefined || b === undefined || Math.abs(a - b) > 1 };
    })
    .sort((a, b) => a.at - b.at);
}

/** What a screen reader hears of a practice's bells, which are only drawn. */
export function bellsSaid(bells: readonly Bell[], len: number): string {
  if (bells.some((b) => b.chance)) return 'bells by chance';
  // with no end they go on as long as it does
  if (!Number.isFinite(len) && bells.some((b) => b.at > 0.5)) return 'bells';
  return bells.length === 1 ? '1 bell' : `${bells.length} bells`;
}

/**
 * Where marks stand, in order, when each must be `gap` from the last: pushed on, and back again from
 * `end` if they run past it. Closer only when there is not room for them all.
 */
export function spaced(at: readonly number[], gap: number, end: number): number[] {
  const g = at.length > 1 ? Math.min(gap, end / (at.length - 1)) : gap;
  let last = Number.NEGATIVE_INFINITY;
  const out = at.map((x) => {
    last = Math.max(x, last + g);
    return last;
  });
  let next = end;
  for (let i = out.length - 1; i >= 0; i--) {
    out[i] = Math.min(out[i] as number, next);
    next = (out[i] as number) - g;
  }
  return out;
}
