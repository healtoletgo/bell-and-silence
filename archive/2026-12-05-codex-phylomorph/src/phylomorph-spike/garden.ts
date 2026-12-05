import {
  airAt,
  type Colour,
  type Frame,
  type Material,
  type Piece,
  plus,
  quadratic,
  random,
  ribbon,
  smooth,
  type Thing,
  type Vec,
} from './ink.ts';
import { looseInk } from './wet.ts';

const amber: Colour[] = [
  [0.79, 0.46, 0.17],
  [0.86, 0.56, 0.19],
  [0.94, 0.63, 0.21],
  [0.7, 0.34, 0.13],
];
const greens: Colour[] = [
  [0.29, 0.43, 0.23],
  [0.39, 0.5, 0.25],
  [0.3, 0.48, 0.33],
  [0.45, 0.52, 0.21],
];

interface PlantSettings {
  transmission: number;
  amount: number;
  dissolve: number;
  cohesion: number;
}

export function garden() {
  const looseFlower = looseInk(8139, 44, 0.024, 0.37);
  const looseGrass = looseInk(6721, 40, 0.014, -0.01);
  const stalk = ribbon(32, 4);
  const leafStrips = Array.from({ length: 8 }, () => ribbon(22, 7));
  const veins = Array.from({ length: 8 }, () => ribbon(18, 2));
  const petals = Array.from({ length: 11 }, () => ribbon(18, 6));
  const stem = { colour: [0.31, 0.43, 0.23] as Colour, transmission: 0.32, texture: 0.45 };
  const vein = { colour: [0.65, 0.65, 0.34] as Colour, transmission: 0.55, opacity: 0.64 };
  const rand = random(86105);
  const edges = Array.from({ length: 46 }, (_, i) => {
    const side = i % 2 === 0 ? -1 : 1;
    return {
      base: [side * (0.55 + rand() * 1.45), 0.02 + rand() * 0.12, -0.25 + rand() * 0.31] as Vec,
      height: 0.12 + rand() * 0.42,
      bend: (rand() - 0.5) * 0.56,
      width: 0.006 + rand() * 0.015,
      phase: rand() * Math.PI * 2,
      strip: ribbon(12, 2),
      colour: greens[Math.floor(rand() * greens.length)] ?? greens[0] ?? [0.3, 0.5, 0.2],
    };
  });

  return (frame: Frame, settings: PlantSettings): Thing => {
    const time = frame.time * 0.001;
    const sway = airAt(frame, [0.6, 1.2, 0.3], 0.22)[0] * 0.27 + frame.breath * 0.035;
    const growth = smooth(0, 1, settings.amount);
    const ground: Vec = [0.77, 0.13, 0.22];
    const bloom: Vec = plus(ground, [
      (-0.21 + sway) * growth,
      0.085 + (1.145 + 0.06 * frame.breath) * growth,
      0.11 * growth,
    ]);
    const stemBend = plus(ground, [(0.25 + sway * 0.38) * growth, 0.035 + 0.745 * growth, 0.01]);
    const centre = (u: number): Vec => quadratic(ground, stemBend, bloom, u);
    const pieces: Piece[] = [{ shape: stalk.draw(centre, (u) => 0.018 * (1 - u) + 0.006, 0.75), material: stem }];
    for (const [i, strip] of leafStrips.entries()) {
      const u0 = 0.22 + 0.077 * i;
      const size = smooth(u0 * 0.78, u0 * 0.92 + 0.21, growth);
      if (size <= 0.02) continue;
      const base = centre(u0);
      const side = i % 2 === 0 ? 1 : -1;
      const length = (0.32 - i * 0.021) * size;
      const flutter = airAt(frame, base, 0.15 + 0.09 * i)[1] * 0.52;
      const tip = plus(base, [
        side * length + flutter,
        0.14 * size + length * 0.38 + flutter * side,
        -0.041 + i * 0.011,
      ]);
      const mid = plus(base, [side * length * 0.45, 0.01 + i * 0.007, 0.055]);
      const path = (u: number): Vec => quadratic(base, mid, tip, u);
      const width = (u: number): number => 0.002 + Math.sin(Math.PI * u) ** 1.1 * length * 0.26;
      pieces.push({
        shape: strip.draw(path, width, 0.8),
        material: {
          colour: greens[i % greens.length] ?? [0.37, 0.48, 0.24],
          tint: [0.81, 0.94, 0.31],
          transmission: settings.transmission,
          texture: 0.31,
        },
      });
      const midrib = veins[i];
      if (midrib)
        pieces.push({
          shape: midrib.draw(
            (u) => plus(path(0.06 + u * 0.87), [0, 0, 0.008 + width(u) * 0.8]),
            (u) => 0.0029 * (1 - u) + 0.0005,
          ),
          material: vein,
        });
    }
    const flowerSize = smooth(0.56, 0.98, growth);
    let flowerEdge = bloom;
    let edgeInk: Material | undefined;
    for (const [i, strip] of petals.entries()) {
      if (flowerSize <= 0.02) break;
      const angle = (i / petals.length) * Math.PI * 2 + sway;
      const openness = 0.78 + 0.23 * frame.breath;
      const len = (0.17 + 0.056 * Math.sin(i * 8)) * openness * flowerSize;
      const x = Math.cos(angle);
      const y = Math.sin(angle);
      const z = 0.075 * Math.sin(angle + 1.4);
      const tip = plus(bloom, [x * len, y * len * 0.85 + 0.022, z]);
      const middle = plus(bloom, [x * len * 0.53 - y * 0.035, y * len * 0.47 + x * 0.024, 0.045 + z * 0.35]);
      const petal: Material = {
        colour: amber[i % amber.length] ?? [0.84, 0.52, 0.17],
        tint: [1, 0.63, 0.19],
        transmission: settings.transmission,
        glow: 0.1,
        texture: 0.55,
      };
      if (i === 6) {
        flowerEdge = quadratic(bloom, middle, tip, 0.93);
        edgeInk = petal;
      }
      pieces.push({
        shape: strip.draw(
          (u) => quadratic(bloom, middle, tip, u),
          (u) => 0.0015 + Math.sin(Math.PI * u) ** 0.83 * len * 0.24,
          0.58,
        ),
        material: petal,
      });
    }
    const budInk: Material = {
      colour: [0.91, 0.56, 0.2],
      tint: [1, 0.72, 0.38],
      transmission: settings.transmission,
      glow: 0.32,
    };
    const centreDrops = Array.from({ length: 13 }, (_, i) => {
      const a = i * 2.39996;
      const r = 0.0098 * Math.sqrt(i) * flowerSize;
      return {
        point: plus(bloom, [
          r * Math.cos(a) + settings.dissolve * 0.17 * Math.cos(a),
          r * Math.sin(a) + settings.dissolve * (0.13 + 0.18 * Math.sin(a)),
          0.085 * flowerSize,
        ]),
        radius: 0.004 + flowerSize * 0.009,
        weight: 0.26 + 0.74 * flowerSize,
      };
    });
    const middle = plus(bloom, [0, 0, 0.085 * flowerSize]);
    pieces.push({
      shape: { kind: 'field', drops: centreDrops, depth: middle[2] },
      material: budInk,
    });
    const meadow: Piece[] = [];
    for (const item of edges) {
      const { base, height, bend, width, phase, strip, colour } = item;
      const air = airAt(frame, base, 0.24 + phase * 0.12)[0] * (0.19 + 0.07 * Math.sin(time * 1.9 + phase));
      const reach = 0.24 + 0.76 * growth;
      const tip = plus(base, [(bend + air) * reach, height * reach, 0.03]);
      const mid = plus(base, [bend * 0.2 + air * 0.14, height * 0.74 * reach, 0.006]);
      meadow.push({
        shape: strip.draw(
          (u) => quadratic(base, mid, tip, u),
          (u) => width * (1 - u) ** 0.8 + 0.0005,
          0.62,
        ),
        material: { colour, tint: [0.87, 0.89, 0.34], transmission: settings.transmission * 0.8, texture: 0.36 },
      });
    }
    const cut = { axis: [0.18, -1, 0] as Vec, start: -1.7, extent: 1.7, progress: settings.dissolve };
    return {
      pieces: [
        ...looseFlower(pieces, frame, cut, settings.cohesion),
        ...looseGrass(meadow, frame, { ...cut, start: -0.6, extent: 0.82 }, settings.cohesion),
      ],
      places: { flowerEdge, bloom: middle, stem: ground, leaf: centre(0.66) },
      inks: {
        flowerEdge: edgeInk ?? budInk,
        bloom: budInk,
        leaf: { colour: greens[0] ?? [0.39, 0.5, 0.25], transmission: settings.transmission },
      },
    };
  };
}
