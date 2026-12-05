// The person: the Human Form explorer's body (MakeHuman's, CC0), posed by its rig and drawn as ink with a given outline.
// docs/phylomorph/body.bin holds what the explorer knows and the scene needs: the default body at rest (the skin, and the
// clothes over it), the skin weights, each point's part of the body, the rig, every labelled pose and every route between
// two of them as the explorer plays it (scripts/phylomorph-body.ts bakes it). Here a pose is read at a time (a pose, or a
// frame of a route between two), the bones are placed (fk), the skin and the clothes are skinned (dual quaternions, as the
// explorer's shader does) and seen from the front, and each region (the trunk with the head, each arm with its hand, each
// leg with its foot) gives drops, since the body's regions only touch.
import { type Drop, drop, type Point } from '../ink/index.ts';

/** the body's regions, as body.bin names them (the bake decides each point's): they only touch one another */
export type Region = 'trunk' | 'lower limb.L' | 'lower limb.R' | 'upper limb.L' | 'upper limb.R';
/** the order body.bin numbers them in (readBody refuses a file that says otherwise) */
export const REGIONS: readonly Region[] = ['trunk', 'lower limb.L', 'lower limb.R', 'upper limb.L', 'upper limb.R'];
export type Layer = 'skin' | 'clothes' | 'bones';

interface Header {
  fps: number;
  bones: string[];
  parents: number[];
  regions: Region[];
  nbody: number;
  ncloth: number;
  labels: Record<string, string>;
  poses: string[];
  routes: Record<string, number>;
  moving: number[];
  blocks: { name: string; type: string; off: number; n: number }[];
}
interface Mesh {
  /** rest places, 3 each */
  pos: Float32Array;
  skinI: Uint8Array;
  skinW: Uint8Array;
  /** each point's region */
  region: Uint8Array;
  /** each point's share of the surface, as a radius (metres) */
  size: Float32Array;
}
export interface Body {
  h: Header;
  rest: Float32Array;
  tail: Float32Array;
  still: Int16Array;
  skin: Mesh;
  clothes: Mesh;
  triangles: Uint16Array;
  /** the clips: a run of frames each, places (3 each) and the moving bones' turns (4 each, ×32767); 'poses' holds the
      labelled poses, one frame each, and 'a>b' the route from a to b */
  clips: Map<string, { p: Float32Array; q: Int16Array; n: number }>;
  /** the standing height, for the scene's unit */
  height: number;
  bone: Record<string, number>;
}

export function readBody(buf: ArrayBuffer): Body {
  const hl = new DataView(buf).getUint32(0, true);
  const h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl)).replace(/\0+$/, '')) as Header;
  if (h.regions.join() !== REGIONS.join()) throw new Error(`body.bin's regions are ${h.regions.join(', ')}`);
  const base = 4 + hl;
  const get = (name: string): ArrayBufferView => {
    const b = h.blocks.find((x) => x.name === name);
    if (!b) throw new Error(`body.bin has no ${name}`);
    const at = base + b.off;
    if (b.type === 'f32') return new Float32Array(buf, at, b.n / 4);
    if (b.type === 'i16') return new Int16Array(buf, at, b.n / 2);
    if (b.type === 'u16') return new Uint16Array(buf, at, b.n / 2);
    return new Uint8Array(buf, at, b.n);
  };
  const tri = get('tri') as Uint16Array;
  const mesh = (pos: Float32Array, skinI: Uint8Array, skinW: Uint8Array, region: Uint8Array): Mesh => ({
    pos,
    skinI,
    skinW,
    region,
    size: new Float32Array(pos.length / 3),
  });
  const skin = mesh(
    get('pos') as Float32Array,
    get('skin_i') as Uint8Array,
    get('skin_w') as Uint8Array,
    get('region') as Uint8Array,
  );
  // each skin point's share of the surface: a third of each triangle it is a corner of
  const area = new Float32Array(h.nbody);
  const P = skin.pos;
  for (let t = 0; t + 2 < tri.length; t += 3) {
    const a = (tri[t] ?? 0) * 3;
    const b = (tri[t + 1] ?? 0) * 3;
    const c = (tri[t + 2] ?? 0) * 3;
    const ux = (P[b] ?? 0) - (P[a] ?? 0);
    const uy = (P[b + 1] ?? 0) - (P[a + 1] ?? 0);
    const uz = (P[b + 2] ?? 0) - (P[a + 2] ?? 0);
    const vx = (P[c] ?? 0) - (P[a] ?? 0);
    const vy = (P[c + 1] ?? 0) - (P[a + 1] ?? 0);
    const vz = (P[c + 2] ?? 0) - (P[a + 2] ?? 0);
    const A = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 6;
    for (const v of [tri[t], tri[t + 1], tri[t + 2]]) if (v !== undefined && v < h.nbody) area[v] = (area[v] ?? 0) + A;
  }
  for (let i = 0; i < h.nbody; i++) skin.size[i] = Math.sqrt(area[i] ?? 0);
  const clothes = mesh(
    get('cloth_pos') as Float32Array,
    get('cloth_i') as Uint8Array,
    get('cloth_w') as Uint8Array,
    get('cloth_region') as Uint8Array,
  );
  // a cloth point's share: the mean skin point's (the garment is the skin's quads, lifted)
  let mean = 0;
  for (let i = 0; i < h.nbody; i++) mean += (skin.size[i] ?? 0) / h.nbody;
  clothes.size.fill(mean * 1.15);
  const clips = new Map<string, { p: Float32Array; q: Int16Array; n: number }>();
  const clip = (block: string, key: string): void => {
    const p = get(`${block}:p`) as Float32Array;
    clips.set(key, { p, q: get(`${block}:q`) as Int16Array, n: p.length / 3 });
  };
  clip('poses', 'poses');
  for (const k of Object.keys(h.routes)) clip(`route:${k}`, k);
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 1; i < P.length; i += 3) {
    lo = Math.min(lo, P[i] ?? 0);
    hi = Math.max(hi, P[i] ?? 0);
  }
  return {
    h,
    rest: get('rest') as Float32Array,
    tail: get('tail') as Float32Array,
    still: get('still') as Int16Array,
    skin,
    clothes,
    triangles: tri,
    clips,
    height: hi - lo,
    bone: Object.fromEntries(h.bones.map((b, i) => [b, i])),
  };
}

// ---- a pose: the root's place and every bone's turn in its parent's frame
export interface Pose {
  p: [number, number, number];
  q: Float32Array;
}
/** what plays: a labelled pose, held, or the route between two */
export type Clip = { kind: 'pose'; key: string } | { kind: 'route'; from: string; to: string };
/** how many frames a clip has */
export const framesOf = (body: Body, c: Clip): number =>
  c.kind === 'pose' ? 1 : (body.clips.get(`${c.from}>${c.to}`)?.n ?? 1);
export const hasClip = (body: Body, c: Clip): boolean =>
  c.kind === 'pose' ? body.h.poses.includes(c.key) : body.clips.has(`${c.from}>${c.to}`);
/** a clip's frame k (fractional: the two frames either side, blended) */
export function poseOf(body: Body, clip: Clip, frame: number): Pose {
  const key = clip.kind === 'pose' ? 'poses' : `${clip.from}>${clip.to}`;
  const k = clip.kind === 'pose' ? Math.max(0, body.h.poses.indexOf(clip.key)) : frame;
  const r = body.clips.get(key);
  if (!r) throw new Error(`no clip ${key}`);
  const NB = body.h.bones.length;
  const q = new Float32Array(NB * 4);
  for (let i = 0; i < NB * 4; i++) q[i] = (body.still[i] ?? 0) / 32767;
  const k0 = Math.max(0, Math.min(r.n - 1, Math.floor(k)));
  const k1 = Math.min(r.n - 1, k0 + 1);
  const u = Math.max(0, Math.min(1, k - k0));
  const M = body.h.moving.length;
  body.h.moving.forEach((b, m) => {
    const a = (k0 * M + m) * 4;
    const c = (k1 * M + m) * 4;
    let dot = 0;
    for (let j = 0; j < 4; j++) dot += (r.q[a + j] ?? 0) * (r.q[c + j] ?? 0);
    const s = dot < 0 ? -1 : 1;
    let l = 0;
    for (let j = 0; j < 4; j++) {
      const v = ((r.q[a + j] ?? 0) * (1 - u) + s * (r.q[c + j] ?? 0) * u) / 32767;
      q[b * 4 + j] = v;
      l += v * v;
    }
    l = Math.sqrt(l) || 1;
    for (let j = 0; j < 4; j++) q[b * 4 + j] = (q[b * 4 + j] ?? 0) / l;
  });
  const p: [number, number, number] = [0, 0, 0];
  for (let j = 0; j < 3; j++) p[j] = (r.p[k0 * 3 + j] ?? 0) * (1 - u) + (r.p[k1 * 3 + j] ?? 0) * u;
  return { p, q };
}

// ---- quaternions, [x, y, z, w]
type Q = [number, number, number, number];
type V = [number, number, number];
const qmul = (a: Q, b: Q): Q => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
const qrot = (q: Q, v: V): V => {
  const [x, y, z, w] = q;
  const cx = y * v[2] - z * v[1] + w * v[0];
  const cy = z * v[0] - x * v[2] + w * v[1];
  const cz = x * v[1] - y * v[0] + w * v[2];
  return [v[0] + 2 * (y * cz - z * cy), v[1] + 2 * (z * cx - x * cz), v[2] + 2 * (x * cy - y * cx)];
};
export const yawQ = (a: number): Q => [0, Math.sin(a / 2), 0, Math.cos(a / 2)];

/** where a pose puts each bone, in the world */
export interface Skeleton {
  wp: V[];
  wq: Q[];
  dq: Float32Array;
}
/** forward kinematics: each bone where the pose puts it, the whole turned by yaw about the vertical and moved by shift on the floor */
export function fk(body: Body, pose: Pose, yaw = 0, shift: [number, number] = [0, 0]): Skeleton {
  const NB = body.h.bones.length;
  const wp: V[] = [];
  const wq: Q[] = [];
  const R = yawQ(yaw);
  const rest = (i: number): V => [body.rest[i * 3] ?? 0, body.rest[i * 3 + 1] ?? 0, body.rest[i * 3 + 2] ?? 0];
  for (let i = 0; i < NB; i++) {
    const q: Q = [pose.q[i * 4] ?? 0, pose.q[i * 4 + 1] ?? 0, pose.q[i * 4 + 2] ?? 0, pose.q[i * 4 + 3] ?? 1];
    const par = body.h.parents[i] ?? -1;
    if (par < 0) {
      wq[i] = qmul(R, q);
      const p = qrot(R, pose.p);
      wp[i] = [p[0] + shift[0], p[1], p[2] + shift[1]];
    } else {
      const pq = wq[par] as Q;
      const pp = wp[par] as V;
      wq[i] = qmul(pq, q);
      const r = rest(i);
      const rp = rest(par);
      const d = qrot(pq, [r[0] - rp[0], r[1] - rp[1], r[2] - rp[2]]);
      wp[i] = [pp[0] + d[0], pp[1] + d[1], pp[2] + d[2]];
    }
  }
  const dq = new Float32Array(NB * 8);
  for (let i = 0; i < NB; i++) {
    const r = wq[i] as Q;
    const rr = qrot(r, rest(i));
    const p = wp[i] as V;
    const t: Q = [p[0] - rr[0], p[1] - rr[1], p[2] - rr[2], 0];
    const d = qmul(t, r);
    dq.set([r[0], r[1], r[2], r[3], d[0] * 0.5, d[1] * 0.5, d[2] * 0.5, d[3] * 0.5], i * 8);
  }
  return { wp, wq, dq };
}

/** a mesh skinned by a placing (the explorer's dual-quaternion blend), into out (3 each) */
export function skinned(m: Mesh, sk: Skeleton, out: Float32Array): Float32Array {
  const DQ = sk.dq;
  const n = m.pos.length / 3;
  for (let v = 0; v < n; v++) {
    const b0 = (m.skinI[v * 4] ?? 0) * 8;
    let rx = 0;
    let ry = 0;
    let rz = 0;
    let rw = 0;
    let dx = 0;
    let dy = 0;
    let dz = 0;
    let dw = 0;
    for (let k = 0; k < 4; k++) {
      const w0 = (m.skinW[v * 4 + k] ?? 0) / 255;
      if (!w0) continue;
      const b = (m.skinI[v * 4 + k] ?? 0) * 8;
      const dot =
        (DQ[b] ?? 0) * (DQ[b0] ?? 0) +
        (DQ[b + 1] ?? 0) * (DQ[b0 + 1] ?? 0) +
        (DQ[b + 2] ?? 0) * (DQ[b0 + 2] ?? 0) +
        (DQ[b + 3] ?? 0) * (DQ[b0 + 3] ?? 0);
      const w = dot < 0 ? -w0 : w0;
      rx += (DQ[b] ?? 0) * w;
      ry += (DQ[b + 1] ?? 0) * w;
      rz += (DQ[b + 2] ?? 0) * w;
      rw += (DQ[b + 3] ?? 0) * w;
      dx += (DQ[b + 4] ?? 0) * w;
      dy += (DQ[b + 5] ?? 0) * w;
      dz += (DQ[b + 6] ?? 0) * w;
      dw += (DQ[b + 7] ?? 0) * w;
    }
    const l = Math.hypot(rx, ry, rz, rw) || 1;
    rx /= l;
    ry /= l;
    rz /= l;
    rw /= l;
    dx /= l;
    dy /= l;
    dz /= l;
    dw /= l;
    const px = m.pos[v * 3] ?? 0;
    const py = m.pos[v * 3 + 1] ?? 0;
    const pz = m.pos[v * 3 + 2] ?? 0;
    const cx = ry * pz - rz * py + rw * px;
    const cy = rz * px - rx * pz + rw * py;
    const cz = rx * py - ry * px + rw * pz;
    out[v * 3] = px + 2 * (ry * cz - rz * cy) + 2 * (rw * dx - dw * rx + ry * dz - rz * dy);
    out[v * 3 + 1] = py + 2 * (rz * cx - rx * cz) + 2 * (rw * dy - dw * ry + rz * dx - rx * dz);
    out[v * 3 + 2] = pz + 2 * (rx * cy - ry * cx) + 2 * (rw * dz - dw * rz + rx * dy - ry * dx);
  }
  return out;
}

/** the view: from the front, turned by yaw about the vertical; metres to the scene by unit per standing height, the floor at `at` */
export interface View {
  at: Point;
  unit: number;
  yaw: number;
}
export function seen(body: Body, v: View, x: number, y: number, z: number): [number, number, number] {
  const c = Math.cos(v.yaw);
  const s = Math.sin(v.yaw);
  const k = v.unit / body.height;
  return [v.at[0] + (x * c + z * s) * k, v.at[1] - y * k, (-x * s + z * c) * k];
}

/** a layer's drops for each region, and each region's mean nearness (scene units, nearer larger) */
export function inkOf(
  body: Body,
  layer: Layer,
  sk: Skeleton,
  v: View,
  scratch: Float32Array,
  thickness: number,
): { drops: Drop[][]; near: number[] } {
  const R = body.h.regions.length;
  const drops: Drop[][] = Array.from({ length: R }, () => []);
  const near = new Array<number>(R).fill(0);
  const count = new Array<number>(R).fill(0);
  const k = v.unit / body.height;
  if (layer === 'bones') {
    // the rig's main bones, as strokes from head to tail inside the skin
    for (const [name, r, w] of BONE_STROKES) {
      const i = body.bone[name];
      if (i === undefined) continue;
      const a = sk.wp[i] as V;
      const q = sk.wq[i] as Q;
      const t = qrot(q, [
        (body.tail[i * 3] ?? 0) - (body.rest[i * 3] ?? 0),
        (body.tail[i * 3 + 1] ?? 0) - (body.rest[i * 3 + 1] ?? 0),
        (body.tail[i * 3 + 2] ?? 0) - (body.rest[i * 3 + 2] ?? 0),
      ]);
      const A = seen(body, v, a[0], a[1], a[2]);
      const B = seen(body, v, a[0] + t[0], a[1] + t[1], a[2] + t[2]);
      const n = Math.max(2, Math.ceil(Math.hypot(B[0] - A[0], B[1] - A[1]) / (w * k * 0.9)));
      const s = REGIONS.indexOf(r);
      for (let j = 0; j <= n; j++) {
        const u = j / n;
        const rr = w * k * thickness * (0.75 + 0.5 * (4 * (u - 0.5) ** 2));
        drops[s]?.push(drop(A[0] + (B[0] - A[0]) * u, A[1] + (B[1] - A[1]) * u, rr * rr));
      }
      near[s] = (near[s] ?? 0) + (A[2] + B[2]) / 2;
      count[s] = (count[s] ?? 0) + 1;
    }
  } else {
    const m = layer === 'skin' ? body.skin : body.clothes;
    skinned(m, sk, scratch);
    const n = m.pos.length / 3;
    for (let i = 0; i < n; i++) {
      const p = seen(body, v, scratch[i * 3] ?? 0, scratch[i * 3 + 1] ?? 0, scratch[i * 3 + 2] ?? 0);
      const s = m.region[i] ?? 0;
      const r = (m.size[i] ?? 0) * k * thickness;
      drops[s]?.push(drop(p[0], p[1], r * r));
      near[s] = (near[s] ?? 0) + p[2];
      count[s] = (count[s] ?? 0) + 1;
    }
  }
  return { drops, near: near.map((z, i) => z / Math.max(1, count[i] ?? 0)) };
}

/** a bone's head (where it turns) or tail (where the next begins), in the scene */
export function boneEnd(body: Body, sk: Skeleton, v: View, name: string, end: 'head' | 'tail'): Point {
  const i = body.bone[name] ?? 0;
  const a = sk.wp[i] as V;
  const t: V =
    end === 'head'
      ? [0, 0, 0]
      : qrot(sk.wq[i] as Q, [
          (body.tail[i * 3] ?? 0) - (body.rest[i * 3] ?? 0),
          (body.tail[i * 3 + 1] ?? 0) - (body.rest[i * 3 + 1] ?? 0),
          (body.tail[i * 3 + 2] ?? 0) - (body.rest[i * 3 + 2] ?? 0),
        ]);
  const p = seen(body, v, a[0] + t[0], a[1] + t[1], a[2] + t[2]);
  return [p[0], p[1]];
}

/** The heart sits left of centre and in front of the upper spine. The offset is in the chest's frame, in metres. */
export function heartOf(body: Body, sk: Skeleton, view: View): Point {
  const i = body.h.bones.indexOf('spine01');
  const centre = sk.wp[i];
  const turn = sk.wq[i];
  if (!centre || !turn) return boneEnd(body, sk, view, 'spine02', 'head');
  const d = qrot(turn, [0.035, 0.022, 0.09]);
  const [x, y] = seen(body, view, centre[0] + d[0], centre[1] + d[1], centre[2] + d[2]);
  return [x, y];
}

/** the rig's bones drawn as the Bones ink: name, region, half-width (metres) */
const BONE_STROKES: readonly [string, Region, number][] = [
  ['spine05', 'trunk', 0.022],
  ['spine04', 'trunk', 0.022],
  ['spine03', 'trunk', 0.022],
  ['spine02', 'trunk', 0.022],
  ['spine01', 'trunk', 0.022],
  ['neck01', 'trunk', 0.016],
  ['neck02', 'trunk', 0.016],
  ['neck03', 'trunk', 0.016],
  ['head', 'trunk', 0.05],
  ['clavicle.L', 'upper limb.L', 0.012],
  ['clavicle.R', 'upper limb.R', 0.012],
  ['upperarm01.L', 'upper limb.L', 0.016],
  ['upperarm01.R', 'upper limb.R', 0.016],
  ['lowerarm01.L', 'upper limb.L', 0.012],
  ['lowerarm01.R', 'upper limb.R', 0.012],
  ['lowerarm02.L', 'upper limb.L', 0.012],
  ['lowerarm02.R', 'upper limb.R', 0.012],
  ['upperleg01.L', 'lower limb.L', 0.022],
  ['upperleg01.R', 'lower limb.R', 0.022],
  ['upperleg02.L', 'lower limb.L', 0.022],
  ['upperleg02.R', 'lower limb.R', 0.022],
  ['lowerleg01.L', 'lower limb.L', 0.018],
  ['lowerleg01.R', 'lower limb.R', 0.018],
  ['lowerleg02.L', 'lower limb.L', 0.018],
  ['lowerleg02.R', 'lower limb.R', 0.018],
  ['foot.L', 'lower limb.L', 0.014],
  ['foot.R', 'lower limb.R', 0.014],
];
