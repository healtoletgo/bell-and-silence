import {
  type Colour,
  type Frame,
  inkField,
  mesh,
  normals,
  type Piece,
  random,
  smooth,
  type Thing,
  type Vec,
} from './ink.ts';
import type { Lighting, View } from './render.ts';
import { looseInk } from './wet.ts';

const darkHills: Colour[] = [
  [0.3, 0.37, 0.31],
  [0.25, 0.34, 0.29],
  [0.2, 0.29, 0.25],
  [0.16, 0.24, 0.2],
  [0.12, 0.2, 0.16],
];
const dayHills: Colour[] = [
  [0.65, 0.67, 0.55],
  [0.57, 0.61, 0.48],
  [0.47, 0.55, 0.44],
  [0.37, 0.48, 0.36],
  [0.27, 0.4, 0.28],
];

const ridge = (x: number, i: number): number =>
  Math.sin(x * (2.6 + i * 0.39) + i * 0.45) * 0.11 +
  Math.sin(x * 6.5 + i * 1.9) * 0.052 +
  Math.sin(x * 13.4 + 2 + i) * 0.023 +
  Math.sin(x * 26 + i * 4.2) * 0.007;

export function terrain() {
  const columns = 100;
  const index: number[] = [];
  for (let i = 0; i < columns; i++) {
    const a = i * 2;
    index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
  const hills = darkHills.map((_, j) => {
    const band = mesh((columns + 1) * 2, new Uint16Array(index));
    for (let i = 0; i <= columns; i++) {
      const x = (i / columns - 0.5) * 11;
      const y = 0.94 - j * 0.224 + ridge(x, j);
      const z = -0.72 + j * 0.105;
      band.points.set([x, -3.2, z, x, y, z], i * 6);
    }
    normals(band);
    return band;
  });
  const loosen = looseInk(8147, 44, 0.034, -0.42);
  return (frame: Frame, night: boolean, amount: number, cohesion: number): Thing => {
    const pieces: Piece[] = hills.map((shape, i) => ({
      shape,
      material: { colour: (night ? darkHills : dayHills)[i] ?? [0.22, 0.32, 0.21], lit: 0.15, transmission: 0.12 },
    }));
    return {
      pieces: loosen(pieces, frame, { axis: [0.31, -0.8, 0], start: -0.91, extent: 1.84, progress: amount }, cohesion),
    };
  };
}

export function skyInk() {
  const sides = 56;
  const indices = new Uint16Array(Array.from({ length: sides }, (_, i) => [0, i + 1, ((i + 1) % sides) + 1]).flat());
  const disc = mesh(sides + 1, indices);
  const meltSun = looseInk(11567, 28, 0.024, -0.9);
  const rng = random(470216);
  const stars = Array.from({ length: 49 }, () => [rng(), rng(), rng()] as const);
  let previous: Vec | undefined;

  return (frame: Frame, position: Vec, night: boolean, amount: number, cohesion: number): Thing => {
    if (position.some((x, i) => x !== previous?.[i])) {
      disc.points.set(position);
      for (let i = 0; i < sides; i++) {
        const a = (i / sides) * Math.PI * 2;
        disc.points.set(
          [position[0] + Math.cos(a) * 0.106, position[1] + Math.sin(a) * 0.106, position[2]],
          (i + 1) * 3,
        );
      }
      normals(disc);
      previous = position;
    }
    const sunMaterial = {
      colour: night ? ([0.97, 0.75, 0.41] as Colour) : ([0.98, 0.83, 0.52] as Colour),
      lit: 0,
      glow: 0.74,
    };
    const cut = {
      axis: [0.77, -0.28, 0] as Vec,
      start: position[0] * 0.77 - position[1] * 0.28 - 0.1,
      extent: 0.2,
      progress: amount,
    };
    const sun = meltSun([{ shape: disc, material: sunMaterial }], frame, cut, cohesion).map((part) => {
      if (part.shape.kind === 'field') return { ...part, shape: { ...part.shape, depth: position[2] } };
      return part;
    });
    const lights: Piece[] = night
      ? [
          {
            shape: inkField(
              stars.map(([x, y, r], i) => ({
                point: [
                  (x - 0.5) * 5.6 + amount * Math.sin(i * 7 + frame.time / 1700) * 0.18,
                  0.68 + y * 1.65 + amount * 0.17,
                  -1.25,
                ],
                radius: 0.0018 + 0.0036 * r * r,
                weight: 0.6 + 0.43 * r,
              })),
              -1.25,
              0.2,
            ),
            material: { colour: [0.75, 0.72, 0.53], opacity: 0.28, glow: 0.2 },
          },
        ]
      : [];
    return { pieces: [...lights, ...sun], places: { sun: position }, inks: { sun: sunMaterial } };
  };
}

// The backing is a wash of light. All bounded silhouettes, including the sun, are scene ink.
export function landscape(canvas: HTMLCanvasElement) {
  const g = canvas.getContext('2d');
  if (!g) throw new Error('Could not open the sky canvas.');
  let drawn = '';

  return (view: View, light: Lighting, night: boolean, amount: number): void => {
    const w = canvas.width;
    const h = canvas.height;
    const key = [w, h, night, ...light.position, light.behind, amount].join('/');
    if (drawn === key) return;
    drawn = key;
    const xOf = (x: number): number => (((x - view.cx) / view.x + 1) * w) / 2;
    const yOf = (y: number): number => ((1 - (y - view.cy) / view.y) * h) / 2;
    const sx = xOf(light.position[0]);
    const sy = yOf(light.position[1]);
    const sky = g.createLinearGradient(0, 0, 0, h);
    if (night) {
      sky.addColorStop(0, '#111d22');
      sky.addColorStop(0.49, '#293d39');
      sky.addColorStop(0.78, '#4a5340');
      sky.addColorStop(1, '#182a25');
    } else {
      sky.addColorStop(0, '#aab2a1');
      sky.addColorStop(0.54, '#d4c6a3');
      sky.addColorStop(0.76, '#c9ad77');
      sky.addColorStop(1, '#526950');
    }
    g.fillStyle = sky;
    g.fillRect(0, 0, w, h);
    const factor = (0.55 + light.behind * 0.45) * (1 - 0.52 * smooth(0, 1, amount));
    const bloom = g.createRadialGradient(sx, sy, w * 0.011, sx, sy, w * 0.34);
    bloom.addColorStop(0, `rgba(249,195,105,${factor * (night ? 0.56 : 0.48)})`);
    bloom.addColorStop(0.23, `rgba(237,178,85,${factor * 0.23})`);
    bloom.addColorStop(0.57, 'rgba(229,167,86,.04)');
    bloom.addColorStop(1, 'rgba(226,167,73,0)');
    g.fillStyle = bloom;
    g.fillRect(0, 0, w, h);
  };
}
