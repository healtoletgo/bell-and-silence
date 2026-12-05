import {
  airAt,
  at,
  type Cut,
  clamp,
  cross,
  type Drop,
  type Frame,
  inkField,
  type Mesh,
  minus,
  type Piece,
  plus,
  random,
  scale,
  smooth,
  stretchDrop,
  type Vec,
} from './ink.ts';

// Surface addresses are triangle indices and two barycentric weights. A piece is allowed to breathe,
// bend or turn between samples. The addresses always read the posed geometry.
interface Place {
  a: number;
  b: number;
  c: number;
  u: number;
  v: number;
  drift: Vec;
  size: number;
}
interface AddressSet {
  count: number;
  places: Place[];
}

function addresses(surface: Mesh, count: number, number: number): Place[] {
  const rng = random(number);
  const sums: number[] = [];
  const { indices, points } = surface;
  let total = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const a = at(points, indices[i] ?? 0);
    const b = at(points, indices[i + 1] ?? 0);
    const c = at(points, indices[i + 2] ?? 0);
    total += Math.hypot(...cross(minus(b, a), minus(c, a)));
    sums.push(total);
  }
  if (total < 1e-9) return [];
  return Array.from({ length: count }, (_, i) => {
    const draw = ((i + rng()) / count) * total;
    let lo = 0;
    let hi = sums.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if ((sums[mid] ?? 0) < draw) lo = mid + 1;
      else hi = mid;
    }
    const t = lo * 3;
    const u = Math.sqrt(rng());
    const v = rng();
    return {
      a: indices[t] ?? 0,
      b: indices[t + 1] ?? 0,
      c: indices[t + 2] ?? 0,
      u: u * (1 - v),
      v: u * v,
      drift: [(rng() - 0.38) * 0.56, 0.16 + rng() * 0.38, 0],
      size: 0.8 + 0.4 * rng(),
    };
  });
}

function place(surface: Mesh, { a, b, c, u, v }: Place): Vec {
  const p = at(surface.points, a);
  return plus(p, plus(scale(minus(at(surface.points, b), p), u), scale(minus(at(surface.points, c), p), v)));
}

// This is also the carrier shader's release front. The noise is bounded and spatially continuous.
function releaseAt(p: Vec, { axis, start, extent }: Cut): number {
  const coordinate = p[0] * axis[0] + p[1] * axis[1] + p[2] * axis[2];
  const grain = Math.sin(p[0] * 31 + p[1] * 23) * Math.sin(p[1] * 17 - p[2] * 27) * 0.027;
  return clamp((coordinate - start) / extent + grain, 0.045, 0.92);
}

export function looseInk(number: number, budget: number, bead: number, depth: number) {
  const cache = new WeakMap<Mesh, AddressSet>();
  return (pieces: readonly Piece[], frame: Frame, cut: Cut, cohesion: number): readonly Piece[] => {
    if (cut.progress <= 0) return pieces;
    const surfaces = pieces.flatMap(({ shape, material }) => (shape.kind === 'mesh' ? [{ shape, material }] : []));
    const drops: Drop[] = [];
    // Every group uses a bounded set of addresses. Thin detail can share its parent’s emitted ink.
    const perSurface = Math.max(1, Math.floor(budget / Math.max(1, surfaces.length)));
    for (const [j, { shape, material }] of surfaces.entries()) {
      if (
        surfaces.length > budget &&
        Math.floor((j * budget) / surfaces.length) === Math.floor(((j - 1) * budget) / surfaces.length)
      )
        continue;
      let record = cache.get(shape);
      if (record?.count !== perSurface) {
        record = { count: perSurface, places: addresses(shape, perSurface, number + j * 109) };
        cache.set(shape, record);
      }
      for (const address of record.places) {
        const p = place(shape, address);
        const birth = releaseAt(p, cut);
        const since = cut.progress - birth;
        if (since < -0.025) continue;
        const reach = smooth(-0.018, Math.min(1 - birth, 0.32), since);
        const drift = airAt(frame, p);
        const travel = plus(scale(address.drift, reach), scale(drift, reach * reach * 0.23));
        const moving = plus(p, travel);
        const size = bead * address.size;
        const opacity = material.opacity ?? 1;
        const weight = smooth(-0.025, 0.038, since);
        const neck = 0.42 * (1 - smooth(0.06, 0.31, reach)) * cohesion;
        drops.push(...stretchDrop({ point: moving, radius: size, weight, colour: material.colour, opacity }, p, neck));
      }
    }
    const base = surfaces[0]?.material;
    if (!base) return pieces;
    const released = inkField(drops, depth, cohesion);
    if (cut.progress < 0.999) released.carrier = { pieces: surfaces, cut };
    return [
      ...pieces.filter((piece) => piece.shape.kind !== 'mesh'),
      { shape: released, material: { ...base, opacity: 1, glow: Math.max(0.63, base.glow ?? 0) } },
    ];
  };
}
