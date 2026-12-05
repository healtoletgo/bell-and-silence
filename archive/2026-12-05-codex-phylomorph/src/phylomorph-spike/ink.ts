// A small scene and vocabulary for the spike. Forms depend on these types, never on WebGL.
export type Vec = readonly [number, number, number];
export type Colour = Vec;

export const clamp = (x: number, lo = 0, hi = 1): number => Math.max(lo, Math.min(x, hi));
export const mix = (a: number, b: number, u: number): number => a + (b - a) * u;
export function smooth(a: number, b: number, x: number): number {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}
export const plus = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const minus = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (v: Vec, k: number): Vec => [v[0] * k, v[1] * k, v[2] * k];
export const lerp = (a: Vec, b: Vec, u: number): Vec => plus(a, scale(minus(b, a), u));
export const cross = (a: Vec, b: Vec): Vec => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const unit = (v: Vec): Vec => scale(v, 1 / (Math.hypot(...v) || 1));
export const at = (a: Float32Array, i: number): Vec => [a[i * 3] ?? 0, a[i * 3 + 1] ?? 0, a[i * 3 + 2] ?? 0];

export function quadratic(a: Vec, b: Vec, c: Vec, u: number): Vec {
  return lerp(lerp(a, b, u), lerp(b, c, u), u);
}

export function random(seed: number): () => number {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let x = Math.imul(state ^ (state >>> 15), state | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Frame {
  time: number;
  breath: number;
  out: number;
  wind: number;
}

export interface Material {
  colour: Colour;
  opacity?: number;
  transmission?: number;
  tint?: Colour;
  glow?: number;
  outline?: number;
  texture?: number;
  lit?: number;
}

export interface Mesh {
  kind: 'mesh';
  points: Float32Array;
  normals: Float32Array;
  thickness: Float32Array;
  indices: Uint16Array;
  closed: boolean;
  version: number;
}

export interface Drop {
  point: Vec;
  radius: number;
  weight: number;
  colour?: Colour;
  opacity?: number;
}

/** A narrow neck and its head share the area of one bead until the neck retracts. */
export function stretchDrop(drop: Drop, source: Vec, neck: number): Drop[] {
  if (neck <= 0.025) return [drop];
  return [
    { ...drop, radius: drop.radius * Math.sqrt(1 - neck) },
    {
      ...drop,
      point: lerp(source, drop.point, 0.48),
      radius: drop.radius * Math.sqrt(neck),
    },
  ];
}

export interface Cut {
  /** Projection onto an authored direction, remapped to the 0..1 release front. */
  axis: Vec;
  start: number;
  extent: number;
  progress: number;
}

export interface Carrier {
  pieces: readonly { shape: Mesh; material: Material }[];
  cut: Cut;
}

export interface Field {
  kind: 'field';
  drops: readonly Drop[];
  depth: number;
  cohesion?: number;
  carrier?: Carrier;
}

export interface Light {
  kind: 'light';
  point: Vec;
  radius: number;
  strength: number;
}

export type Shape = Mesh | Field | Light;
export interface Piece {
  shape: Shape;
  material: Material;
  order?: number;
}
export interface Thing {
  pieces: readonly Piece[];
  inks?: Readonly<Record<string, Material>>;
  places?: Readonly<Record<string, Vec>>;
}
export type ReadPlace = (thing: string, place: string) => Vec | undefined;
export type ReadInk = (thing: string, place: string) => Material | undefined;
type Sampler = (frame: Frame, place: ReadPlace, ink: ReadInk) => Thing;

export class Scene {
  private readonly forms = new Map<string, Sampler>();

  add(id: string, sample: Sampler): void {
    if (this.forms.has(id)) throw new Error(`Duplicate ink thing: ${id}`);
    this.forms.set(id, sample);
  }

  sample(frame: Frame): ReadonlyMap<string, Thing> {
    const result = new Map<string, Thing>();
    const reading = new Set<string>();
    const get = (id: string): Thing | undefined => {
      const existing = result.get(id);
      if (existing) return existing;
      const sample = this.forms.get(id);
      if (!sample) return undefined;
      if (reading.has(id)) throw new Error(`Ink places form a cycle at ${id}`);
      reading.add(id);
      const thing = sample(
        frame,
        (parent, place) => get(parent)?.places?.[place],
        (parent, place) => get(parent)?.inks?.[place],
      );
      result.set(id, thing);
      reading.delete(id);
      return thing;
    };
    for (const id of this.forms.keys()) get(id);
    return result;
  }
}

export function mesh(count: number, indices: Uint16Array, closed = false): Mesh {
  return {
    kind: 'mesh',
    points: new Float32Array(count * 3),
    normals: new Float32Array(count * 3),
    thickness: new Float32Array(count).fill(0.55),
    indices,
    closed,
    version: 0,
  };
}

/** The same normal calculation serves the body, stems, tissue, and ink paths. */
export function normals(surface: Mesh): void {
  const { points, normals: n, indices } = surface;
  n.fill(0);
  for (let i = 0; i < indices.length; i += 3) {
    const a = (indices[i] ?? 0) * 3;
    const b = (indices[i + 1] ?? 0) * 3;
    const c = (indices[i + 2] ?? 0) * 3;
    const ux = (points[b] ?? 0) - (points[a] ?? 0);
    const uy = (points[b + 1] ?? 0) - (points[a + 1] ?? 0);
    const uz = (points[b + 2] ?? 0) - (points[a + 2] ?? 0);
    const vx = (points[c] ?? 0) - (points[a] ?? 0);
    const vy = (points[c + 1] ?? 0) - (points[a + 1] ?? 0);
    const vz = (points[c + 2] ?? 0) - (points[a + 2] ?? 0);
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    n[a] = (n[a] ?? 0) + nx;
    n[b] = (n[b] ?? 0) + nx;
    n[c] = (n[c] ?? 0) + nx;
    n[a + 1] = (n[a + 1] ?? 0) + ny;
    n[b + 1] = (n[b + 1] ?? 0) + ny;
    n[c + 1] = (n[c + 1] ?? 0) + ny;
    n[a + 2] = (n[a + 2] ?? 0) + nz;
    n[b + 2] = (n[b + 2] ?? 0) + nz;
    n[c + 2] = (n[c + 2] ?? 0) + nz;
  }
  for (let i = 0; i < n.length; i += 3) {
    const x = n[i] ?? 0;
    const y = n[i + 1] ?? 0;
    const z = n[i + 2] ?? 0;
    const s = 1 / (Math.hypot(x, y, z) || 1);
    n[i] = x * s;
    n[i + 1] = y * s;
    n[i + 2] = z * s;
  }
  surface.version++;
}

/** A sampled curved strip. A path can be drawn, carry a place, or supply an ink field. */
export function ribbon(
  steps: number,
  across = 6,
): {
  mesh: Mesh;
  draw(path: (u: number) => Vec, width: (u: number) => number, cup?: number): Mesh;
} {
  const ix: number[] = [];
  const row = across + 1;
  for (let i = 0; i < steps; i++) {
    for (let j = 0; j < across; j++) {
      const a = i * row + j;
      ix.push(a, a + row, a + 1, a + 1, a + row, a + row + 1);
    }
  }
  const surface = mesh((steps + 1) * row, new Uint16Array(ix));
  return {
    mesh: surface,
    draw(path, width, cup = 0) {
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const p = path(u);
        const direction = minus(path(Math.min(1, u + 0.01)), path(Math.max(0, u - 0.01)));
        const side = unit([direction[1], -direction[0], 0]);
        const w = width(u);
        for (let j = 0; j <= across; j++) {
          const v = (j / across) * 2 - 1;
          const a = i * row + j;
          const offset = plus(scale(side, w * v), [0, 0, cup * w * (1 - v * v)]);
          surface.points.set(plus(p, offset), a * 3);
          surface.thickness[a] = mix(0.75, 0.12, Math.abs(v)) * mix(1, 0.57, u);
        }
      }
      normals(surface);
      return surface;
    },
  };
}

/** An analytic air field. A compliant stem can sample it late; a free drop samples local flow. */
export function airAt(frame: Frame, p: Vec, lag = 0): Vec {
  const t = frame.time * 0.001 - lag;
  const gust = 0.56 + 0.3 * Math.sin(1.7 * t - p[0] * 1.25) + 0.14 * Math.sin(3.1 * t + p[1] * 2.3);
  const breath = 0.16 * frame.out * Math.exp(-0.68 * (p[0] + 0.25) ** 2);
  return [frame.wind * gust + breath, frame.wind * Math.sin(t * 2.4 - p[0]) * 0.17, 0];
}

export function inkField(drops: readonly Drop[], depth: number, cohesion = 0.55): Field {
  return { kind: 'field', drops, depth, cohesion };
}

export function lamp(point: Vec, radius: number, strength: number): Light {
  return { kind: 'light', point, radius, strength };
}
