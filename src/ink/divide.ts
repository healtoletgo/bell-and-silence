import { type Drop, type Point, radiusOf } from './drops.ts';
import { hash01 } from './number.ts';
import { clamp01, mix, smooth, TAU } from './time.ts';

export interface Division {
  amount: number;
  number: number;
  /** Maximum number of loose beads. The source keeps its own geometry while it fades. */
  budget: number;
  /** Preferred bead radius in the source's units. A budget can make the beads larger. */
  radius: number;
  /** Drift in the source's frame, as [right, down]. */
  drift: (x: number, y: number) => Point;
  onto?: readonly Point[] | undefined;
  still?: boolean;
}

/** Sample a whole form by mass. Each bead carries the same share, including the last fractional share. */
export function divideForm(drops: readonly Drop[], d: Division): readonly Drop[] {
  const amount = Number.isFinite(d.amount) ? clamp01(d.amount) : 0;
  const budget = Number.isFinite(d.budget) ? Math.floor(d.budget) : 0;
  if (amount === 0 || budget < 1 || !drops.length) return drops;

  let total = 0;
  let top = Infinity;
  let bottom = -Infinity;
  for (const source of drops) {
    if (source.mass <= 0) continue;
    total += source.mass;
    const r = radiusOf(source);
    top = Math.min(top, source.y - r);
    bottom = Math.max(bottom, source.y + r);
  }
  if (!(total > 0) || !Number.isFinite(total)) return drops;

  const count = Math.max(1, Math.min(budget, Math.round(total / Math.max(0.01, d.radius ** 2)) || 1));
  const share = total / count;
  const released = smooth(0, 0.92, amount);
  const result: Drop[] = [];
  if (released < 1) {
    for (const source of drops) result.push({ ...source, mass: source.mass * (1 - released) });
  }

  const height = Math.max(1, bottom - top);
  const places = d.onto;
  const n = places?.length ?? 0;
  const offset = Math.floor(hash01(d.number) * n);
  let i = 0;
  let end = 0;
  for (const source of drops) {
    if (source.mass <= 0) continue;
    end += source.mass;
    while (i < count && (i + 0.5) * share <= end) {
      const seed = d.number + Math.imul(i, 811);
      const angle = TAU * hash01(seed + 1);
      const r = Math.sqrt(hash01(seed + 2)) * radiusOf(source) * 0.82;
      const dx = Math.cos(angle) * r;
      const dy = Math.sin(angle) * r;
      const fromX = source.x + dx;
      const fromY = source.y + dy;
      const start = 0.4 * clamp01((fromY - top) / height) + 0.17 * hash01(seed + 3);
      const u = d.still ? 1 : smooth(start, Math.min(1, start + 0.43), amount);
      const spread = 0.6 + 0.8 * hash01(seed + 4);
      const [vx, vy] = d.drift(fromX, fromY);
      const target = n ? places?.[(offset + Math.floor(((i + 0.5) * n) / count)) % n] : undefined;
      const lift = u === 1 ? 0 : Math.sin(Math.PI * u) * 0.6;
      const scatter = Math.abs(vx) + Math.abs(vy);
      const x = target
        ? mix(fromX, target[0], u) + vx * lift * spread
        : fromX + (vx * spread + (hash01(seed + 7) - 0.5) * scatter * 0.7) * u;
      const y = target
        ? mix(fromY, target[1], u) + vy * lift * spread
        : fromY + (vy * spread + (hash01(seed + 8) - 0.5) * scatter * 0.5) * u;
      const loosen = smooth(0, 0.3, u);
      result.push({ ...source, mass: share * released, x: mix(source.x, x, loosen), y: mix(source.y, y, loosen) });
      i++;
    }
  }
  return result;
}
