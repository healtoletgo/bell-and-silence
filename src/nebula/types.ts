// A nebula: a field of gas, made of soft forms, lit from within by knots. Plain data (JSON), no GPU
// state: the renderer (renderer.ts) turns it into light and shade. Coordinates inside a nebula run
// -1..1 across it; `place` puts it on the canvas. DESIGN.md, "Nebulae".

/** A colour, `#rrggbb`. */
export type Hex = `#${string}`;
export type Point = readonly [number, number];

/** A soft ellipse of gas. A negative `peak` carves it away instead (a cavity). */
export interface Lobe {
  form: 'lobe';
  at: Point;
  /** half-widths along its own axes */
  radii: Point;
  /** radians */
  angle: number;
  /** -1..1: how much gas, or (below 0) how much is taken away */
  peak: number;
  /** how quickly it thins toward its edge: 1 soft .. 4 sharp */
  falloff: number;
  /** 0..1: how much of it is dust, which shades the light behind it and gives none (its edges lit by a knot near) */
  dust?: number;
}
/** A soft curve of gas from `from` to `to`, bent toward `via`; wide, it is a veil. A negative `peak` carves. */
export interface Filament {
  form: 'filament';
  from: Point;
  via: Point;
  to: Point;
  width: number;
  /** 0 even width .. 1 thinning to nothing at both ends */
  taper: number;
  peak: number;
  /** as a lobe's */
  dust?: number;
}
export type Form = Lobe | Filament;

/** A small light within the gas; it shines only where there is gas around it. */
export interface Knot {
  at: Point;
  radius: number;
  /** 0..2 */
  bright: number;
  colour: Hex;
}

export interface Nebula {
  /** where on the canvas (0..1 of each side), how big (a share of the longer side), squashed, turned */
  place: { x: number; y: number; size: number; aspect: number; angle: number };
  forms: readonly Form[];
  knots: readonly Knot[];
  /** the gas's texture: domain warp, broad clumps, fine grain, strands (with their direction), all 0..1 */
  turbulence: { warp: number; broad: number; fine: number; strands: number; strandAngle: number };
  /** thin gas is `outer`, dense gas turns to `inner` past `core` (density); `glow` its brightness, `absorption` how much it hides behind it */
  colour: { outer: Hex; inner: Hex; glow: number; absorption: number; core: number };
  /** breathing: how much it swells with the breath (0..1); evolution: how fast its texture changes; drift: how fast it moves (share of its size a minute) */
  motion: { breathing: number; evolution: number; drift: number };
  /** the seed of its texture: another seed, another nebula of the same shape */
  seed: number;
}

/** What the host says each frame. */
export interface Frame {
  /** seconds */
  time: number;
  /** the breath: 0 empty .. 1 full */
  breath: number;
  /** canvas size, CSS pixels */
  W: number;
  H: number;
  /** a still picture: no motion, time held at 0 */
  still: boolean;
}
