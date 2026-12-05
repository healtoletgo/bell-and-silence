// Any thing's ink divides into drops and gathers back: the same for a hill, a leaf, a petal, a hand or the sun. It is
// divide (split and move) in the ink core's words, run by one amount k from 0 (the form) to 1 (drops in the air), so
// sliding k back gathers them. Mass is kept over the whole thing: its beads weigh what it weighed (a drop too small for a bead of its own soaks
// away as its neighbours' beads, which carry its share, leave), and at k = 0 the form is exactly itself. Big drops split into more parts, so a hill gives many beads and a petal a
// few, all about one size. The form lets go from its top first (the front), and each part waits its own little while.
import { type Drop, hash01, radiusOf, smooth, split } from '../ink/index.ts';

export interface Release {
  /** 0 the form, 1 all of it in the air */
  k: number;
  /** the thing's number: its parts' places and timing */
  number: number;
  /** the air's drift at a height (px across, px up), how far a part travels at k = 1 */
  drift: (x: number, y: number) => [number, number];
  /** the size of a bead, px (its radius) */
  bead: number;
  /** the most parts this thing gives */
  most: number;
  /** places to settle on (another thing's form), or none to stay on the air: each bead rides the air to one of them */
  onto?: readonly (readonly [number, number])[] | undefined;
}

export function release(ds: readonly Drop[], r: Release): Drop[] {
  if (r.k <= 0) return [...ds];
  const total = ds.reduce((a, d) => a + d.mass, 0);
  const per = Math.max(r.bead * r.bead, total / r.most);
  let top = Number.POSITIVE_INFINITY;
  let bottom = Number.NEGATIVE_INFINITY;
  for (const d of ds) {
    top = Math.min(top, d.y - radiusOf(d));
    bottom = Math.max(bottom, d.y + radiusOf(d));
  }
  const tall = Math.max(1, bottom - top);
  const out: Drop[] = [];
  // the parts are shared out by mass, carrying the remainder from drop to drop, so a thing gives about `most` beads
  // however many drops it has; a drop that gets none soaks into the paper as its neighbours' beads leave
  let carry = 0;
  ds.forEach((d, i) => {
    carry += d.mass / per;
    const n = Math.min(40, Math.floor(carry));
    carry -= n;
    const rad = radiusOf(d);
    if (n === 0) {
      const front = (d.y - top) / tall;
      const u = smooth(0.44 * front, 0.44 * front + 0.45, r.k);
      if (u < 1) out.push({ ...d, mass: d.mass * (1 - u) });
      return;
    }
    const parts = split({ ...d, mass: n * per }, n);
    parts.forEach((p, j) => {
      const h = (c: number): number => hash01(r.number * 7919 + i * 131 + j * 17 + c);
      // where in the drop this part came from, and when it lets go: higher parts first
      const a = h(1) * Math.PI * 2;
      const q = Math.sqrt(h(2)) * rad * 0.82;
      const from: [number, number] = [d.x + Math.cos(a) * q, d.y + Math.sin(a) * q];
      const front = (from[1] - top) / tall;
      const start = 0.55 * front * 0.8 + 0.25 * h(3);
      const u = smooth(start, start + 0.45, r.k);
      if (u <= 0) {
        out.push(p);
        return;
      }
      const [dx, dy] = r.drift(from[0], from[1]);
      const spread = 0.6 + 0.8 * h(4);
      // loosen within the drop first, then drift on the air
      const loose = smooth(0, 0.25, u);
      const away = smooth(0.12, 1, u);
      const place = r.onto?.length ? r.onto[Math.floor(h(6) * r.onto.length)] : undefined;
      if (place) {
        // settle: from where it left to its place on the other thing, carried up on the air on the way
        const lift = Math.sin(Math.PI * away) * 0.6;
        out.push({
          ...p,
          x: from[0] + (place[0] - from[0]) * away + dx * lift * spread,
          y: from[1] + (place[1] - from[1]) * away - dy * lift * spread,
        });
        return;
      }
      // each bead also scatters its own way as it goes, so the form disperses rather than slanting as one piece
      const sx = (h(7) - 0.5) * (Math.abs(dx) + Math.abs(dy)) * 0.7;
      const sy = (h(8) - 0.5) * (Math.abs(dx) + Math.abs(dy)) * 0.5;
      out.push({
        ...p,
        x:
          d.x + (from[0] - d.x) * loose + (dx * spread + sx) * away + Math.sin(h(5) * 9 + away * 4) * rad * 0.08 * away,
        y: d.y + (from[1] - d.y) * loose - (dy * spread - sy) * away,
      });
    });
  });
  return out;
}
