import {
  at,
  type Cut,
  type Frame,
  type Material,
  mesh,
  normals,
  type Piece,
  smooth,
  type Thing,
  type Vec,
} from './ink.ts';
import { looseInk } from './wet.ts';

interface PositionRange {
  lo: Vec;
  hi: Vec;
}
interface Asset {
  vertices: number;
  triangles: number;
  bones: string[];
  breathScale: number[];
  clothScale: number;
  garments: { v: [number, number]; t: [number, number] }[];
  pos: string;
  tri: string;
  joints: string;
  clothes_v: string;
  clothes_t: string;
  clothes_height: string;
  breath_i: string;
  breath_v: string;
  skeleton: {
    positions: string;
    indices: string;
    quant: PositionRange;
    bones: { at: Record<string, { joint: string; v: [number, number]; t: [number, number] }> }[];
  };
}
declare const BODY_ASSET: Asset;

function bytes(encoded: string): ArrayBuffer {
  return Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0)).buffer;
}

function unpack(encoded: string, range: PositionRange): Float32Array {
  return Float32Array.from(new Uint16Array(bytes(encoded)), (q, i) => {
    const lo = range.lo[i % 3] ?? 0;
    return lo + (q / 65535) * ((range.hi[i % 3] ?? 0) - lo);
  });
}

interface BodySettings {
  turn: number;
  opacity: number;
  clothes: boolean;
  bones: boolean;
  dissolve: number;
  transmission: number;
  night: boolean;
  cohesion: number;
}

export function body() {
  const asset = BODY_ASSET;
  const rest = new Float32Array(bytes(asset.pos));
  const skin = mesh(asset.vertices, new Uint16Array(bytes(asset.tri)).slice(0, asset.triangles * 3), true);
  const clothesOn = new Uint16Array(bytes(asset.clothes_v));
  const heights = new Uint8Array(bytes(asset.clothes_height));
  const clothIndices = new Uint16Array(bytes(asset.clothes_t));
  for (const { v, t } of asset.garments) {
    for (let i = t[0] * 3; i < t[1] * 3; i++) clothIndices[i] = (clothIndices[i] ?? 0) + v[0];
  }
  const clothes = mesh(clothesOn.length, clothIndices);
  const shirtStart = asset.garments[1]?.v[0] ?? clothesOn.length;

  const sparse = new Uint16Array(bytes(asset.breath_i));
  const breath = new Int16Array(bytes(asset.breath_v));
  const breathe = new Float32Array(asset.vertices * 3);
  for (let i = 0; i < sparse.length; i++) {
    const index = sparse[i] ?? 0;
    if (index >= asset.vertices) continue;
    for (let axis = 0; axis < 3; axis++) {
      // The full chest, rib and belly targets from the existing body asset.
      for (const [k, amount] of [
        [1, 0.85],
        [3, 0.7],
        [5, 0.55],
      ] as const) {
        const j = 3 * index + axis;
        breathe[j] = (breathe[j] ?? 0) + (breath[i * 36 + k * 3 + axis] ?? 0) * (asset.breathScale[k] ?? 0) * amount;
      }
    }
  }

  const boneRest = unpack(asset.skeleton.positions, asset.skeleton.quant);
  const boneIndices = new Uint16Array(bytes(asset.skeleton.indices));
  const joints = new Float32Array(bytes(asset.joints));
  for (const bone of asset.skeleton.bones) {
    for (const { joint, v, t } of Object.values(bone.at)) {
      const j = asset.bones.indexOf(joint) * 6;
      const center = [0, 0, 0];
      for (let i = v[0]; i < v[0] + v[1]; i++) {
        for (let k = 0; k < 3; k++) center[k] = (center[k] ?? 0) + (boneRest[i * 3 + k] ?? 0) / v[1];
      }
      for (let i = v[0]; i < v[0] + v[1]; i++) {
        for (let k = 0; k < 3; k++) {
          const p = i * 3 + k;
          boneRest[p] = (boneRest[p] ?? 0) * 0.97 + (center[k] ?? 0) * 0.03 + (joints[j + k] ?? 0);
        }
      }
      for (let i = t[0] * 3; i < (t[0] + t[1]) * 3; i++) boneIndices[i] = (boneIndices[i] ?? 0) + v[0];
    }
  }
  const bones = mesh(boneRest.length / 3, boneIndices, true);

  let fingertip = 0;
  let closest = Number.POSITIVE_INFINITY;
  const distalJoint = asset.bones.indexOf('finger2-3.L') * 6;
  const base = at(joints, distalJoint / 3);
  const end = at(joints, distalJoint / 3 + 1);
  const hand: Vec = [
    end[0] + (end[0] - base[0]) * 0.22,
    end[1] + (end[1] - base[1]) * 0.22,
    end[2] + (end[2] - base[2]) * 0.22,
  ];
  for (let i = 0; i < asset.vertices; i++) {
    const p = at(rest, i);
    const distance = Math.hypot(p[0] - hand[0], p[1] - hand[1], p[2] - hand[2]);
    if (distance < closest) {
      closest = distance;
      fingertip = i;
    }
  }

  const skinInk = looseInk(6521, 46, 0.031, 0.33);
  const boneInk = looseInk(6523, 34, 0.022, 0.23);
  const clothInk = looseInk(6527, 41, 0.025, 0.46);

  let previous: { fill: number; turn: number } | undefined;
  let bonesVersion = -1;
  const deform = (dest: Float32Array, from: Float32Array, angle: number, fill: number, delta?: Float32Array): void => {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    for (let i = 0; i < dest.length; i += 3) {
      const x = (from[i] ?? 0) + (delta?.[i] ?? 0) * fill;
      const y = (from[i + 1] ?? 0) + (delta?.[i + 1] ?? 0) * fill;
      const z = (from[i + 2] ?? 0) + (delta?.[i + 2] ?? 0) * fill;
      const raise = smooth(0.98, 1.43, y) * fill;
      dest[i] = x * c + z * s - 0.51;
      dest[i + 1] = y + raise * 0.021 + 0.13;
      dest[i + 2] = -x * s + z * c + 0.15 + raise * 0.012;
    }
  };

  return (frame: Frame, settings: BodySettings): Thing => {
    if (previous?.fill !== frame.breath || previous.turn !== settings.turn) {
      deform(skin.points, rest, settings.turn, frame.breath, breathe);
      normals(skin);
      for (let i = 0; i < clothesOn.length; i++) {
        const id = (clothesOn[i] ?? 0) * 3;
        const lift = (heights[i] ?? 0) * asset.clothScale + 0.005 + (i >= shirtStart ? 0.002 : 0);
        for (let k = 0; k < 3; k++) {
          clothes.points[i * 3 + k] = (skin.points[id + k] ?? 0) + (skin.normals[id + k] ?? 0) * lift;
        }
        clothes.thickness[i] = 0.54;
      }
      normals(clothes);
      previous = { fill: frame.breath, turn: settings.turn };
    }
    if (settings.bones && bonesVersion !== skin.version) {
      deform(bones.points, boneRest, settings.turn, frame.breath);
      normals(bones);
      bonesVersion = skin.version;
    }
    const flesh: Material = {
      colour: settings.night ? [0.43, 0.67, 0.59] : [0.51, 0.68, 0.59],
      opacity: settings.opacity,
      transmission: settings.transmission,
      tint: [0.66, 0.98, 0.82],
      texture: 0.16,
      glow: 0.22,
    };
    const ivory: Material = { colour: [0.84, 0.78, 0.57], glow: 0.19 };
    const fabric: Material = {
      colour: settings.night ? [0.28, 0.48, 0.38] : [0.36, 0.5, 0.37],
      opacity: 0.7,
      transmission: settings.transmission,
      tint: [0.91, 0.73, 0.33],
      texture: 0.65,
      glow: 0.37,
    };
    const cut: Cut = { axis: [0.22, -1, 0], start: -1.93, extent: 1.94, progress: settings.dissolve };
    const pieces: Piece[] = [
      ...skinInk([{ shape: skin, material: flesh, order: 0.26 }], frame, cut, settings.cohesion),
    ];
    if (settings.bones) pieces.push(...boneInk([{ shape: bones, material: ivory }], frame, cut, settings.cohesion));
    if (settings.clothes)
      pieces.push(...clothInk([{ shape: clothes, material: fabric, order: 0.4 }], frame, cut, settings.cohesion));
    return {
      pieces,
      places: { hand: at(skin.points, fingertip), chest: [-0.51, 1.36, 0.35], feet: [-0.51, 0.13, 0.15] },
      inks: { hand: flesh, skin: flesh, clothes: fabric, bones: ivory },
    };
  };
}
