// A person in ink, at a distance: a pose (named joints, anatomy's words) and strokes along it. Skin, clothes and bones are
// three inks laid along one pose, each with its own profile and material, so each is styled on its own. Profiles nest
// (bone inside skin inside clothes) everywhere along every limb, so bone never shows through the skin's edge. Units:
// the person's standing height is 1, y up, the origin between the sitting bones.
import { type Drop, type Point, stroke, swell } from '../ink/index.ts';

export type Pose = Readonly<Record<string, Point>>;

/** Sitting cross-legged (easy pose), front view, hands resting on the knees. */
export const easyPose: Pose = {
  pelvis: [0, 0.05],
  belly: [0, 0.15],
  waist: [0, 0.215],
  chest: [0, 0.315],
  neck: [0, 0.41],
  chin: [0, 0.47],
  crown: [0, 0.585],
  'shoulder.L': [-0.118, 0.392],
  'shoulder.R': [0.118, 0.392],
  'elbow.L': [-0.19, 0.238],
  'elbow.R': [0.19, 0.238],
  'wrist.L': [-0.258, 0.112],
  'wrist.R': [0.258, 0.112],
  'knuckle.L': [-0.29, 0.088],
  'knuckle.R': [0.29, 0.088],
  'fingertip.L': [-0.33, 0.078],
  'fingertip.R': [0.33, 0.078],
  'hip.L': [-0.078, 0.06],
  'hip.R': [0.078, 0.06],
  'knee.L': [-0.3, 0.07],
  'knee.R': [0.3, 0.07],
  'ankle.L': [0.1, 0.036],
  'ankle.R': [-0.1, 0.036],
  'toe.L': [0.2, 0.03],
  'toe.R': [-0.2, 0.03],
};

/** A limb: joints in order and the skin's half-width at each (standing-height units), linear between. */
interface Limb {
  /** which part of the person it belongs to: a part's limbs run together as one ink; parts only touch */
  part: Part;
  joints: readonly string[];
  skin: readonly number[];
  /** clothes cover it (in this outfit): their half-width is the skin's and this much more */
  clothed?: number;
  /** the bone inside, as a share of the skin (0: no bone drawn) */
  bone?: number;
}
/** The person's parts, each its own ink: they overlap and only touch, nearer in front. */
export type Part = 'trunk' | 'leg.L' | 'leg.R' | 'arm.L' | 'arm.R';
export const PARTS: readonly { part: Part; depth: number }[] = [
  { part: 'trunk', depth: 0 },
  { part: 'leg.L', depth: 0.002 },
  { part: 'leg.R', depth: 0.003 },
  { part: 'arm.L', depth: 0.006 },
  { part: 'arm.R', depth: 0.006 },
];
const sides = (f: (side: 'L' | 'R') => Limb): Limb[] => [f('L'), f('R')];
const LIMBS: Limb[] = [
  // the trunk: hips, belly, waist, ribs, chest, the base of the neck
  {
    part: 'trunk',
    joints: ['pelvis', 'belly', 'waist', 'chest', 'neck'],
    skin: [0.092, 0.084, 0.066, 0.079, 0.052],
    clothed: 0.014,
    bone: 0.12,
  },
  {
    part: 'trunk',
    joints: ['shoulder.L', 'neck', 'shoulder.R'],
    skin: [0.034, 0.042, 0.034],
    clothed: 0.012,
    bone: 0.3,
  },
  { part: 'trunk', joints: ['neck', 'chin'], skin: [0.029, 0.027], bone: 0.35 },
  ...sides((s) => ({
    part: `arm.${s}` as Part,
    joints: [`shoulder.${s}`, `elbow.${s}`, `wrist.${s}`, `knuckle.${s}`, `fingertip.${s}`],
    skin: [0.033, 0.024, 0.017, 0.02, 0.006],
    clothed: 0.011,
    bone: 0.33,
  })),
  ...sides((s) => ({
    part: `leg.${s}` as Part,
    joints: [`hip.${s}`, `knee.${s}`, `ankle.${s}`, `toe.${s}`],
    skin: [0.066, 0.042, 0.024, 0.012],
    clothed: 0.016,
    bone: 0.28,
  })),
];

/** The drop radius that lays a row this half-width: a stroke reaches 3.8 times its profile either side of its path (measured). */
const RADIUS = 1 / 3.8;
const lerpWidth = (ws: readonly number[], s: number): number => {
  const x = s * (ws.length - 1);
  const i = Math.min(ws.length - 2, Math.floor(x));
  const a = ws[i] ?? 0;
  const b = ws[i + 1] ?? a;
  return a + (b - a) * (x - i);
};

/** A limb's path through its joints, smoothed (a curve through each joint, sampled). */
function pathOf(pose: Pose, joints: readonly string[]): { path: Point[]; at: number[] } {
  const pts = joints.map((j) => pose[j] ?? ([0, 0] as Point));
  const path: Point[] = [];
  const at: number[] = [];
  const per = 8;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)] as Point;
    const p1 = pts[i] as Point;
    const p2 = pts[i + 1] as Point;
    const p3 = pts[Math.min(pts.length - 1, i + 2)] as Point;
    for (let k = 0; k < per; k++) {
      const t = k / per;
      // Catmull-Rom, so the limb bends through its joints rather than kinking at them
      const c = (a: number, b: number, c2: number, d: number): number =>
        0.5 * (2 * b + (-a + c2) * t + (2 * a - 5 * b + 4 * c2 - d) * t * t + (-a + 3 * b - 3 * c2 + d) * t * t * t);
      path.push([c(p0[0], p1[0], p2[0], p3[0]), c(p0[1], p1[1], p2[1], p3[1])]);
      at.push((i + t) / (pts.length - 1));
    }
  }
  path.push(pts[pts.length - 1] as Point);
  at.push(1);
  return { path, at };
}

export type Layer = 'skin' | 'clothes' | 'bones';

/** The head, as its own stroke: an oval from the chin to the crown. */
function head(pose: Pose, layer: Layer): { path: Point[]; profile: (s: number) => number } | null {
  if (layer === 'clothes') return null;
  const chin = pose['chin'] ?? [0, 0.47];
  const crown = pose['crown'] ?? [0, 0.585];
  const k = layer === 'bones' ? 0.84 : 1;
  return {
    path: [
      [chin[0], chin[1] + 0.012],
      [crown[0], crown[1] - 0.014],
    ],
    profile: (s) => (0.012 + 0.04 * Math.sin(Math.PI * (0.08 + 0.84 * s)) ** 0.55) * k,
  };
}

/**
 * One layer of the person as drops, in page px: placed with its origin at `at`, `unit` px to the standing height. The
 * breath (expansion 0..1) swells the trunk about the ribs.
 */
export function person(
  layer: Layer,
  part: Part,
  o: { at: Point; unit: number; expansion: number; still: boolean; pose?: Pose },
): Drop[] {
  const pose = o.pose ?? easyPose;
  const out: Drop[] = [];
  const toPage = (p: Point): Point => [o.at[0] + p[0] * o.unit, o.at[1] - p[1] * o.unit];
  for (const limb of LIMBS) {
    if (limb.part !== part) continue;
    if (layer === 'clothes' && limb.clothed === undefined) continue;
    if (layer === 'bones' && !limb.bone) continue;
    const { path, at } = pathOf(pose, limb.joints);
    const width = (s: number): number => {
      const w = lerpWidth(limb.skin, s);
      if (layer === 'clothes') return w + (limb.clothed ?? 0) * (1 - 0.5 * s ** 3);
      if (layer === 'bones') return w * (limb.bone ?? 0);
      return w;
    };
    // the profile is read by how far along the path (s), which the joints divide evenly
    const total = path.length - 1;
    const page = path.map(toPage);
    const profile = (s: number): number => {
      const i = Math.min(total, Math.round(s * total));
      return width(at[i] ?? s) * RADIUS * o.unit;
    };
    let ds = stroke(page, profile);
    if (limb.joints[0] === 'pelvis' || limb.joints[1] === 'neck') {
      const ribs = toPage(pose['chest'] ?? [0, 0.3]);
      ds = swell(ds, o.expansion, 0.035, ribs, { still: o.still });
    }
    out.push(...ds);
  }
  const h = part === 'trunk' ? head(pose, layer) : null;
  if (h) out.push(...stroke(h.path.map(toPage), (s) => h.profile(s) * RADIUS * o.unit));
  return out;
}

/** Where a joint of the pose is on the page. */
export const jointAt = (joint: string, o: { at: Point; unit: number; pose?: Pose }): Point => {
  const p = (o.pose ?? easyPose)[joint] ?? [0, 0];
  return [o.at[0] + p[0] * o.unit, o.at[1] - p[1] * o.unit];
};
