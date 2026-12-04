// The size rule (ink and light, The size rule: the mechanics). Detail follows size on screen. Each kind's list of steps,
// ordered by the ladder, is read each frame: a step shows from an on-screen size, fading over a small margin so nothing
// flickers. Under a cost budget, steps go by rung, farthest first; the steps of an indicator go last, whatever its rung.
import { smooth } from './time.ts';

export interface Step {
  name: string;
  /** shown from this size on screen, in CSS px */
  from: number;
  /** the ladder: 1 hands, 2 face, 3 body, 4 the world around us, 5 the sky and past it */
  rung: number;
  /** what it costs to draw, in any unit the budget is in */
  cost?: number;
}
/** The margin either side of a step's size, as a share of it. */
export const MARGIN = 0.08;

/** How much of each step shows (0..1) at a size on screen, and, under a budget, which give way (farthest rung first). */
export function detail(list: readonly Step[], sizePx: number, o: { budget?: number } = {}): Map<string, number> {
  const out = new Map<string, number>();
  for (const s of list) out.set(s.name, smooth(s.from * (1 - MARGIN), s.from * (1 + MARGIN), sizePx));
  if (o.budget === undefined) return out;
  const gone = budget([{ id: '', steps: list.filter((s) => (out.get(s.name) ?? 0) > 0), indicator: false }], o.budget);
  for (const key of gone) out.set(key.slice(1), 0);
  return out;
}

/**
 * Under one budget, many things: which steps give way. Every step of a thing that is not an indicator goes before any
 * step of an indicator; within each, the farthest rung first, then the finest step.
 */
export function budget(
  things: readonly { id: string; steps: readonly Step[]; indicator: boolean }[],
  limit: number,
): Set<string> {
  const all = things.flatMap((t) => t.steps.map((s) => ({ key: `${t.id}/${s.name}`, s, ind: t.indicator })));
  let cost = all.reduce((a, x) => a + (x.s.cost ?? 0), 0);
  const order = [...all].sort((a, b) => Number(a.ind) - Number(b.ind) || b.s.rung - a.s.rung || b.s.from - a.s.from);
  const gone = new Set<string>();
  for (const x of order) {
    if (cost <= limit) break;
    gone.add(x.key);
    cost -= x.s.cost ?? 0;
  }
  return gone;
}
