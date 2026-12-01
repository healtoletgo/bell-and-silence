// The six families: each a function from a seed to a nebula, composed of lobes, filaments and
// knots only. The same seed gives the same nebula; another seed, a variant of the same family.
import type { Filament, Form, Hex, Knot, Lobe, Nebula, Point } from './types.ts';

/** A small seeded random source (mulberry32): 0..1. */
export function random(seed: number): () => number {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
type Rand = () => number;
const between = (r: Rand, lo: number, hi: number): number => lo + (hi - lo) * r();

const lobe = (at: Point, radii: Point, angle: number, peak: number, falloff = 2): Lobe => ({
  form: 'lobe',
  at,
  radii,
  angle,
  peak,
  falloff,
});
const filament = (
  from: Point,
  via: Point,
  to: Point,
  width: number,
  taper: number,
  peak: number,
  dust = 0,
): Filament => ({
  form: 'filament',
  from,
  via,
  to,
  width,
  taper,
  peak,
  dust,
});
/** An arc of a circle as one filament (a quadratic curve through its middle): up to a third of the way round. */
function arc(c: Point, radius: number, from: number, sweep: number, width: number, peak: number): Filament {
  const p = (th: number): Point => [c[0] + radius * Math.cos(th), c[1] + radius * Math.sin(th)];
  const mid = from + sweep / 2;
  // the control point that makes the curve pass through the arc's middle
  const m = p(mid);
  const a = p(from);
  const b = p(from + sweep);
  const via: Point = [2 * m[0] - (a[0] + b[0]) / 2, 2 * m[1] - (a[1] + b[1]) / 2];
  return filament(a, via, b, width, 0.35, peak);
}
const knot = (at: Point, radius: number, bright: number, colour: Hex): Knot => ({ at, radius, bright, colour });

interface Look {
  outer: Hex;
  inner: Hex;
  glow: number;
  absorption: number;
  core: number;
}
function nebula(
  seed: number,
  forms: Form[],
  knots: Knot[],
  look: Look,
  texture: Partial<Nebula['turbulence']>,
): Nebula {
  const r = random(seed ^ 0x5bd1e995);
  return {
    place: { x: 0.5, y: 0.5, size: 0.45, aspect: 1, angle: between(r, -0.4, 0.4) },
    forms,
    knots,
    turbulence: { warp: 0.6, broad: 0.6, fine: 0.4, strands: 0.2, strandAngle: between(r, 0, Math.PI), ...texture },
    colour: look,
    motion: { breathing: 0.6, evolution: 0.02, drift: 0.02 },
    seed,
  };
}

/** A soft, clumped cloud: several overlapping lobes, a cavity or two. */
export function diffuseCloud(seed: number): Nebula {
  const r = random(seed);
  const forms: Form[] = [];
  for (let i = 0; i < 6; i++)
    forms.push(
      lobe(
        [between(r, -0.5, 0.5), between(r, -0.35, 0.35)],
        [between(r, 0.25, 0.55), between(r, 0.2, 0.4)],
        between(r, 0, Math.PI),
        between(r, 0.35, 0.7),
        between(r, 1.2, 2.2),
      ),
    );
  forms.push(lobe([between(r, -0.3, 0.3), between(r, -0.2, 0.2)], [0.18, 0.14], 0, -0.7, 2.5));
  const knots = [knot([between(r, -0.3, 0.3), between(r, -0.2, 0.2)], 0.06, 0.8, '#ffe6f2')];
  return nebula(seed, forms, knots, { outer: '#3a5ba8', inner: '#d27aa8', glow: 0.9, absorption: 0.35, core: 0.9 }, {});
}

/** A long ribbon of gas, curving across, with fainter strands beside it. */
export function cosmicRibbon(seed: number): Nebula {
  const r = random(seed);
  const bend = between(r, -0.6, 0.6);
  const forms: Form[] = [
    filament([-0.95, between(r, -0.3, 0.3)], [0, bend], [0.95, between(r, -0.3, 0.3)], 0.16, 0.6, 0.9),
    filament(
      [-0.8, between(r, -0.2, 0.2) + 0.12],
      [0.1, bend + 0.15],
      [0.85, between(r, -0.2, 0.2) + 0.1],
      0.07,
      0.8,
      0.45,
    ),
    filament([-0.7, -0.12], [-0.1, bend - 0.2], [0.75, -0.1], 0.05, 0.8, 0.35),
  ];
  const knots = [knot([between(r, -0.4, 0.4), bend * 0.5], 0.08, 1.0, '#fff2d0')];
  return nebula(
    seed,
    forms,
    knots,
    { outer: '#2a8a9a', inner: '#e8b070', glow: 0.75, absorption: 0.25, core: 0.75 },
    {
      strands: 0.6,
    },
  );
}

/** A hollow shell: a ring of arcs, uneven, the middle carved away, a star at its heart. */
export function hollowShell(seed: number): Nebula {
  const r = random(seed);
  const forms: Form[] = [];
  const n = 5;
  const start = between(r, 0, Math.PI * 2);
  for (let i = 0; i < n; i++) {
    const sweep = (Math.PI * 2) / n;
    forms.push(
      arc(
        [0, 0],
        between(r, 0.5, 0.62),
        start + i * sweep,
        sweep * 1.08,
        between(r, 0.07, 0.14),
        between(r, 0.5, 0.95),
      ),
    );
  }
  forms.push(lobe([0, 0], [0.75, 0.75], 0, 0.18, 1.5));
  forms.push(lobe([0, 0], [0.42, 0.42], 0, -0.8, 2.5));
  const knots = [knot([0, 0], 0.06, 1.4, '#ffffff')];
  return nebula(
    seed,
    forms,
    knots,
    { outer: '#6a3fa0', inner: '#ff9a6a', glow: 1.0, absorption: 0.3, core: 0.55 },
    {
      broad: 0.45,
    },
  );
}

/** Dark columns of dense gas rising into a lit cloud: absorption shows them. */
export function stellarPillars(seed: number): Nebula {
  const r = random(seed);
  // the lit cloud the columns stand in, wide enough to be behind them all
  const forms: Form[] = [lobe([0, -0.05], [1.05, 0.75], 0, 0.45, 1.3)];
  for (let i = 0; i < 3; i++) {
    const x = between(r, -0.55, 0.55);
    forms.push(
      filament(
        [x, 0.8],
        [x + between(r, -0.15, 0.15), 0.3],
        [x + between(r, -0.1, 0.1), between(r, -0.3, 0.05)],
        between(r, 0.07, 0.11),
        0.45,
        1.6,
        1,
      ),
    );
  }
  // the star above the columns' tips, lighting the faces turned to it
  const knots = [knot([between(r, -0.3, 0.3), -0.55], 0.07, 1.1, '#fff0c8')];
  return nebula(
    seed,
    forms,
    knots,
    { outer: '#2c6e80', inner: '#f2b870', glow: 0.9, absorption: 2.0, core: 0.55 },
    {
      fine: 0.6,
    },
  );
}

/** A vortex: a bright core and arms winding out from it (each arm a few filaments along a spiral). */
export function spiralVortex(seed: number): Nebula {
  const r = random(seed);
  const forms: Form[] = [lobe([0, 0], [0.22, 0.22], 0, 0.9, 2)];
  const arms = 2 + Math.floor(r() * 2);
  const twist = between(r, 2.2, 3.2);
  const point = (a: number, k: number): Point => {
    const rad = 0.1 + 0.8 * k;
    const th = a + twist * k;
    return [rad * Math.cos(th), rad * Math.sin(th)];
  };
  for (let i = 0; i < arms; i++) {
    const a = (i / arms) * Math.PI * 2 + r();
    for (const [k0, k1] of [
      [0, 0.35],
      [0.35, 0.7],
      [0.7, 1],
    ] as const)
      forms.push(filament(point(a, k0), point(a, (k0 + k1) / 2), point(a, k1), 0.1 * (1.2 - k0), 0.3, 0.7 - 0.3 * k0));
  }
  const knots = [knot([0, 0], 0.07, 1.3, '#fff4ff')];
  return nebula(
    seed,
    forms.slice(0, 12),
    knots,
    { outer: '#4a3aa8', inner: '#ffd0f0', glow: 1.0, absorption: 0.3, core: 0.6 },
    {
      strands: 0.35,
    },
  );
}

/** A ghostly veil: wide, faint, strand-laced filaments, no knots. */
export function ghostlyVeil(seed: number): Nebula {
  const r = random(seed);
  const forms: Form[] = [];
  for (let i = 0; i < 4; i++) {
    const y = between(r, -0.5, 0.5);
    forms.push(
      filament(
        [-1, y],
        [between(r, -0.3, 0.3), y + between(r, -0.5, 0.5)],
        [1, y + between(r, -0.3, 0.3)],
        between(r, 0.15, 0.3),
        0.7,
        between(r, 0.3, 0.5),
      ),
    );
  }
  return nebula(
    seed,
    forms,
    [],
    { outer: '#5a7ab8', inner: '#c8e0ff', glow: 0.6, absorption: 0.15, core: 1.2 },
    {
      strands: 0.8,
      fine: 0.5,
    },
  );
}

/** The families, by name. */
export const FAMILIES = {
  'Diffuse Cloud': diffuseCloud,
  'Cosmic Ribbon': cosmicRibbon,
  'Hollow Shell': hollowShell,
  'Stellar Pillars': stellarPillars,
  'Spiral Vortex': spiralVortex,
  'Ghostly Veil': ghostlyVeil,
} as const satisfies Record<string, (seed: number) => Nebula>;
