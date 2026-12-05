// The natural world in the ink core's words: a hill is a stroke along its ridge, wide enough to reach below the frame; a
// blade, a stem, a leaf and a petal are strokes with profiles; a plume is drops. Air moves strokes: each reads the air at
// its own root, a little late, and bends by it from the root outward, more where it is long and thin.
import { type Drop, drop, hash01, type Point, rng, stroke } from '../ink/index.ts';

/** The air at a place and time: the wind's gusts and the breath's out-breath, in px per unit of reach. */
export interface Air {
  wind: number;
  /** the out-breath's puff, 0..1 */
  out: number;
  t: number;
}
export function airAt(a: Air, x: number, w: number, lag = 0): number {
  const t = a.t / 1000 - lag;
  const gust = 0.55 + 0.3 * Math.sin(1.3 * t - (x / w) * 5.1) + 0.15 * Math.sin(2.9 * t + (x / w) * 9.7);
  return a.wind * gust + 0.25 * a.out;
}

/** A curved path from a root: up by `height`, leaning by `lean` (px at the tip), bowed sideways by `bow`. */
export function blade(root: Point, height: number, lean: number, bow: number, n = 10): Point[] {
  const out: Point[] = [];
  for (let i = 0; i <= n; i++) {
    const s = i / n;
    out.push([root[0] + bow * Math.sin(Math.PI * s) * 0.5 + lean * s * s, root[1] - height * s]);
  }
  return out;
}

/** A ridge: the top edge of a band of land, from left to right across the frame. */
export function ridge(number: number, layer: number, w: number, base: number, rise: number): (x: number) => number {
  const r = rng(number, `ridge:${layer}`);
  const a = [r(), r(), r(), r(), r(), r()];
  return (x) => {
    const u = x / w;
    return (
      base -
      rise *
        (0.55 * Math.sin(u * (2.1 + (a[0] ?? 0) * 1.3) * Math.PI + (a[1] ?? 0) * 6) +
          0.28 * Math.sin(u * (4.7 + (a[2] ?? 0) * 2) * Math.PI + (a[3] ?? 0) * 6) +
          0.12 * Math.sin(u * (11 + (a[4] ?? 0) * 4) * Math.PI + (a[5] ?? 0) * 6))
    );
  };
}

/**
 * A band of land: rows of ink laid along its ridge, each lower row coarser than the one above, so the top row draws the
 * ridge's detail and the rows below fill the band down past the frame. All one ink, so the rows run together into one body.
 */
export function land(top: (x: number) => number, w: number, h: number): Drop[] {
  const out: Drop[] = [];
  let r = h * 0.011;
  let below = 0; // how far below the ridge this row's upper edge lies
  while (below < h) {
    const half = 3.8 * r;
    const path: Point[] = [];
    const step = Math.max(r * 0.8, w / 120);
    for (let x = -0.12 * w; x <= 1.12 * w; x += step) path.push([x, top(x) + below + half]);
    out.push(...stroke(path, () => r));
    below += half * 1.1;
    r *= 2;
  }
  return out;
}

/** A clump of grass at a root: blades fanning out, each its own lean in the air. */
export function grass(
  number: number,
  key: string,
  root: Point,
  size: number,
  count: number,
  air: (lag: number) => number,
): Drop[] {
  const r = rng(number, `grass:${key}`);
  const out: Drop[] = [];
  for (let i = 0; i < count; i++) {
    const spread = (r() - 0.5) * size * 0.5;
    const height = size * (0.45 + 0.55 * r());
    const curl = (r() - 0.5) * size * 0.9;
    const stiff = 0.6 + 0.8 * r();
    const lean = curl + (air(0.15 + r() * 0.4) * height * 0.32) / stiff;
    const wide = size * (0.012 + 0.012 * r());
    const path = blade([root[0] + spread, root[1]], height, lean, (r() - 0.5) * size * 0.2);
    out.push(...stroke(path, (s) => (wide * (1 - s) ** 0.85 + size * 0.0015) / 3.8));
  }
  return out;
}

/** A plume: a slender stem and a feathery head of fine drops along its last stretch, nodding in the air. */
export function plume(number: number, key: string, root: Point, size: number, air: (lag: number) => number): Drop[] {
  const r = rng(number, `plume:${key}`);
  const height = size * (0.8 + 0.3 * r());
  const lean = (r() - 0.5) * size * 0.25 + air(0.3) * height * 0.22;
  const path = blade(root, height, lean, (r() - 0.5) * size * 0.12, 20);
  const out = stroke(path, (s) => (size * 0.0045 * (1 - 0.5 * s)) / 3.8);
  // the head: fine drops either side of the stem's last fifth, longest in its middle, a little warm where light catches
  const n = path.length - 1;
  for (let i = 0; i < 260; i++) {
    const s = 0.68 + 0.32 * r() ** 0.8;
    const j = Math.min(n - 1, Math.floor(s * n));
    const p = path[j] ?? root;
    const q = path[j + 1] ?? p;
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    const nx = -(q[1] - p[1]) / len;
    const ny = (q[0] - p[0]) / len;
    const u = (s - 0.68) / 0.32;
    const reach =
      size * 0.06 * Math.sin(Math.PI * Math.min(1, u * 0.9 + 0.1)) ** 0.7 * (r() < 0.5 ? -1 : 1) * r() ** 0.6;
    // each fibre hangs a little downwind and down
    const fall = size * 0.03 * Math.abs(reach / (size * 0.06)) + size * 0.004 * r();
    out.push(
      drop(p[0] + nx * reach + lean * 0.05 * u, p[1] + ny * reach + fall, (size * (0.0016 + 0.0012 * r())) ** 2, {
        warmth: 0.05 + 0.15 * r(),
      }),
    );
  }
  return out;
}

export interface Flower {
  stem: Drop[];
  leaves: Drop[];
  petals: Drop[];
  /** where the flower's centre is, for a light or a strand */
  head: Point;
}
/** A flowering stem: a stem, leaves along it, and a flower of petals opening with the breath. */
export function flower(
  number: number,
  root: Point,
  size: number,
  air: (lag: number) => number,
  open: number,
  grown = 1,
): Flower {
  const r = rng(number, 'flower');
  const g = Math.max(0.02, grown);
  const height = size * g;
  const lean = air(0.25) * height * 0.18 - size * 0.06;
  const path = blade(root, height, lean, size * 0.08, 16);
  const stem = stroke(path, (s) => (size * (0.011 * (1 - s) + 0.004)) / 3.8);
  const leaves: Drop[] = [];
  const along = (s: number): Point => {
    const i = Math.min(path.length - 2, Math.floor(s * (path.length - 1)));
    return path[i] ?? root;
  };
  // three leaves, each its own length, angle and droop, alternating up the stem
  const LEAVES = [
    { s: 0.2, len: 0.3, rise: 0.34, droop: 0.55 },
    { s: 0.38, len: 0.24, rise: 0.5, droop: 0.35 },
    { s: 0.58, len: 0.17, rise: 0.62, droop: 0.2 },
  ];
  LEAVES.forEach((L, i) => {
    const show = Math.max(0, Math.min(1, (g - L.s * 0.8) / 0.25));
    if (show <= 0) return;
    const base = along(L.s);
    const side = i % 2 === 0 ? 1 : -1;
    const len = size * L.len * show * (0.9 + 0.2 * r());
    const flutter = air(0.1 + 0.08 * i) * len * 0.14;
    const mid: Point = [base[0] + side * len * 0.5, base[1] - len * L.rise * 0.7 + flutter * 0.3];
    const tip: Point = [
      base[0] + side * len * (0.95 - 0.2 * L.droop),
      base[1] - len * L.rise + len * L.droop * 0.9 + flutter,
    ];
    const leafPath: Point[] = [];
    for (let k = 0; k <= 12; k++) {
      const u = k / 12;
      leafPath.push([
        (1 - u) ** 2 * base[0] + 2 * (1 - u) * u * mid[0] + u * u * tip[0],
        (1 - u) ** 2 * base[1] + 2 * (1 - u) * u * mid[1] + u * u * tip[1],
      ]);
    }
    // a leaf's profile: narrow at the stalk, widest a third of the way, to a point
    leaves.push(...stroke(leafPath, (u) => (len * 0.13 * Math.sin(Math.PI * u ** 0.75) ** 1.2 + size * 0.0015) / 3.8));
  });
  const head = path[path.length - 1] ?? root;
  const petals: Drop[] = [];
  const bloom = Math.max(0, Math.min(1, (g - 0.7) / 0.3));
  if (bloom > 0) {
    // a flower seen a little from below: petals all round, the far ones shorter (foreshortened), opening with the breath
    const n = 11;
    const turn = air(0.2) * 0.08;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + turn + 0.3;
      const tilt = 0.55 + 0.45 * Math.max(0, -Math.sin(a));
      const len = size * (0.085 + 0.025 * hash01(i * 31 + number)) * bloom * (0.85 + 0.15 * open);
      const tip: Point = [head[0] + Math.cos(a) * len, head[1] + Math.sin(a) * len * tilt * 0.75 - len * 0.12];
      const p: Point[] = [];
      for (let k = 0; k <= 8; k++) {
        const u = k / 8;
        p.push([
          head[0] + (tip[0] - head[0]) * u,
          head[1] + (tip[1] - head[1]) * u - Math.sin(Math.PI * u) * len * 0.08,
        ]);
      }
      petals.push(
        ...stroke(p, (u) => (len * 0.2 * Math.sin(Math.PI * Math.min(1, 0.15 + u * 0.9)) ** 0.8 + 0.4) / 3.8),
      );
    }
    // its centre: a small whorl of warm drops (the golden angle), in front of the petals
    for (let i = 0; i < 14; i++) {
      const q = Math.sqrt(i + 0.5) * size * 0.0065 * bloom;
      const t = i * 2.39996;
      petals.push(
        drop(head[0] + Math.cos(t) * q, head[1] + Math.sin(t) * q * 0.75 - size * 0.006, (size * 0.0055 * bloom) ** 2, {
          warmth: 0.85,
        }),
      );
    }
  }
  return { stem, leaves, petals, head };
}

/** A leaf: a stroke from its stalk, widest a third of the way, to a point, curving as it hangs. */
function leafAt(base: Point, a: number, len: number, curl: number): Drop[] {
  const path: Point[] = [];
  let x = base[0];
  let y = base[1];
  const n = 10;
  for (let k = 0; k <= n; k++) {
    path.push([x, y]);
    const b = a + curl * (k / n);
    x += (Math.cos(b) * len) / n;
    y += (Math.sin(b) * len) / n;
  }
  return stroke(path, (u) => (len * 0.15 * Math.sin(Math.PI * u ** 0.7) ** 1.1 + len * 0.01) / 3.8);
}

export interface Branch {
  wood: Drop[];
  leaves: Drop[];
}
/** A branch reaching in from the frame's edge (the foreground study's): a stem sagging along its length, twigs bending
    under their own weight, leaves hanging from them; the air sways the stem from its base and the leaves most. */
export function branch(
  number: number,
  key: string,
  from: Point,
  heading: number,
  len: number,
  air: (lag: number) => number,
): Branch {
  const r = rng(number, `branch:${key}`);
  const side = Math.cos(heading) >= 0 ? 1 : -1;
  const sag = side * (0.3 + 0.25 * r());
  const sway = air(0.5) * 0.05;
  const N = 24;
  const stem: { p: Point; a: number }[] = [{ p: from, a: heading }];
  let [x, y] = from;
  for (let i = 0; i < N; i++) {
    const s = (i + 0.5) / N;
    const a = heading + sag * s * s + sway * (0.3 + 0.7 * s);
    x += (Math.cos(a) * len) / N;
    y += (Math.sin(a) * len) / N;
    stem.push({ p: [x, y], a });
  }
  const thick = len * 0.024;
  const wood = stroke(
    stem.map((q) => q.p),
    (s) => (thick * (1 - s) ** 0.8 + len * 0.002) / 3.8,
  );
  const leaves: Drop[] = [];
  const nt = 7 + Math.floor(r() * 3);
  const leafLen = len * (0.055 + 0.015 * r());
  for (let i = 0; i < nt; i++) {
    const s = 0.16 + (0.8 * (i + r() * 0.6)) / nt;
    const base = stem[Math.min(N, Math.round(s * N))] ?? stem[N];
    if (!base) continue;
    const t = i % 2 ? 1 : -1;
    const tlen = len * (0.16 + 0.14 * r()) * (1 - 0.35 * s);
    const droop = 0.45 + 0.4 * r();
    const flutter = air(0.2 + 0.1 * r()) * 0.12;
    const rel = t * (0.5 + 0.4 * r());
    const tw: { p: Point; a: number }[] = [{ p: base.p, a: base.a + rel }];
    let [tx, ty] = base.p;
    for (let k = 0; k < 6; k++) {
      const u = (k + 0.5) / 6;
      let a = base.a + rel + flutter * u;
      a += (Math.PI / 2 - wrapAngle(a)) * droop * 0.35 * u;
      tx += (Math.cos(a) * tlen) / 6;
      ty += (Math.sin(a) * tlen) / 6;
      tw.push({ p: [tx, ty], a });
    }
    wood.push(
      ...stroke(
        tw.map((q) => q.p),
        (u) => (thick * 0.35 * (1 - u) + len * 0.0015) / 3.8,
      ),
    );
    // leaves hang singly along the twig's outer part, each its own way, pulled toward down, a few at its tip
    const nl = 3 + Math.floor(r() * 4);
    for (let j = 0; j < nl; j++) {
      const at = tw[Math.min(6, 2 + Math.floor(r() * 5))] ?? tw[6];
      if (!at) continue;
      let a = at.a + (r() < 0.5 ? -1 : 1) * (0.6 + 0.7 * r());
      a += (Math.PI / 2 - wrapAngle(a)) * (0.45 + 0.35 * r());
      a += air(0.1 + 0.1 * r()) * 0.3 * (r() - 0.3);
      leaves.push(...leafAt(at.p, a, leafLen * (0.7 + 0.6 * r()), (r() - 0.5) * 0.7));
    }
  }
  return { wood, leaves };
}
const wrapAngle = (a: number): number => ((((a + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;
