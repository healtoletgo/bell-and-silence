import {
  bloom,
  type Drop,
  drop,
  type Frame,
  hash01,
  hex,
  lay,
  noise,
  type Point,
  palettes,
  type Scene,
  smooth,
  stroke,
  TAU,
} from '../../ink/index.ts';
import { airAt, blade, branch, flower, grass, land, plume, ridge } from '../nature.ts';
import { css, skyNow } from '../sky.ts';
import { canvas, choice, demo, point, press, pulse, size, slider } from './study.ts';

const el = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;
const green = hex('#54754b');
const young = hex('#9eba65');
const straw = hex('#bda767');
const wood = hex('#695342');
const groundInk = hex('#394832');
const plantNumber = 4217;
const between = (a: Point, b: Point, u: number): Point => [a[0] + u * (b[0] - a[0]), a[1] + u * (b[1] - a[1])];
const clamp = (n: number): number => Math.min(1, Math.max(0, n));
const start = performance.now();
let time = 0.39;
let growth = 0.84;
let sun = 0.57;
let back = true;
let wind = 0.5;
let airKind: 'gusts' | 'steady' | 'breath' = 'gusts';
let seedKind: 'plume' | 'foxtail' | 'wheat' = 'plume';
let leafKind: 'oval' | 'lance' | 'toothed' = 'oval';
let branchKind: 'broadleaf' | 'conifer' = 'broadleaf';
const noWind = () => 0;

function air(f: Frame, x: number, delay = 0): number {
  if (airKind === 'steady' || f.still) return wind * 0.5;
  if (airKind === 'breath') return wind * Math.sin(((f.t - delay * 1000) / 8000) * TAU);
  return airAt({ wind, out: 0.2, t: f.t }, x, f.w, delay);
}

function leaf(a: Point, b: Point, width: number): Drop[] {
  const profile = (u: number): number => {
    const w = Math.sin(Math.PI * u) ** (leafKind === 'lance' ? 1.45 : 0.72);
    const teeth = leafKind === 'toothed' ? 0.83 + 0.17 * Math.cos(TAU * u * 8) : 1;
    return Math.max(0.01, width * w * teeth * (leafKind === 'lance' ? 0.65 : 1));
  };
  const m = between(a, b, 0.52);
  return stroke([a, [m[0], m[1] - width * 1.3], b], profile);
}

function light(s: Scene, at: () => Point, strength: (f: Frame) => number, radius: number, depth: () => number): void {
  s.add({ at: () => ({ box: at() }), depth, light: (f) => ({ radius: size(f) * radius, strength: strength(f) }) });
}

const sky = el('sky');
const orbit = (t: number): Point => [0.5 - Math.cos(TAU * t) * 0.39, 0.62 - Math.abs(Math.sin(TAU * t)) * 0.46];
const high = () => (time < 0.5 ? orbit(time)[1] : 0.72);
function paint(): void {
  const colour = skyNow(high());
  sky.style.background = `linear-gradient(${css(colour.top)}, ${css(colour.horizon)} 74%)`;
  const p = palettes.gilded;
  landscape.set({
    night: time > 0.5,
    palette: { ...p, day: { ...p.day, ground: colour.horizon }, night: { ...p.night, ground: colour.horizon } },
  });
}
const landscape = demo('landscape-view', (s) => {
  for (let i = 2; i >= 0; i--) {
    s.add({
      depth: -0.34 - i * 0.92,
      material: () => ({ colour: skyNow(high()).hills[2 - i] ?? groundInk, lit: 0.55 }),
      drops: (f) => {
        const rise = 0.1 + (f.still ? 0 : pulse(f, 8000) * (0.014 - i * 0.004));
        return land(ridge(plantNumber, i, f.w, f.h * (0.9 - i * 0.14), f.h * rise), f.w, f.h);
      },
    });
  }
  s.add({
    depth: -3,
    material: { opacity: 0.5, lit: 0 },
    drops: (f) =>
      Array.from({ length: 24 }, (_, i) => {
        const [x, y] = orbit((i + 0.5) / 48);
        return drop(x * f.w, y * f.h, (size(f) * 0.0047) ** 2, { warmth: 0.6 });
      }),
  });
  s.add({
    depth: -3.8,
    material: () => ({ colour: time < 0.5 ? hex('#f8bc63') : hex('#e2e6ce'), lit: 0, glow: 0.7 }),
    drops: (f) => {
      const [x, y] = orbit(time);
      const r = size(f) * 0.064;
      if (time < 0.5) return [drop(x * f.w, y * f.h, r * r, { warmth: 0.44 })];
      const crescent: Drop[] = [];
      for (let i = 0; i < 48; i++) {
        const a = Math.PI * (0.26 + (i / 48) * 1.25);
        const width = r * 0.28 * Math.sin((Math.PI * (i + 1)) / 49);
        crescent.push(drop(x * f.w + Math.cos(a) * r, y * f.h + Math.sin(a) * r, width * width));
      }
      return crescent;
    },
  });
  s.add({
    depth: -4,
    material: { lit: 0, glow: 0.25 },
    drops: (f) =>
      time < 0.5
        ? []
        : Array.from({ length: 50 }, (_, i) => {
            const q = plantNumber + i * 404;
            const strength = f.still ? 0.6 : 0.24 + 0.6 * noise(q, i, f.t, 2400);
            return drop(f.w * hash01(q), f.h * 0.59 * hash01(q + 1), (size(f) * (0.002 + 0.004 * hash01(q + 2))) ** 2, {
              weight: strength,
            });
          }),
  });
  light(
    s,
    () => orbit(time),
    () => (time < 0.5 ? 0.55 : 0.37),
    0.58,
    () => -3.7,
  );
  s.add({
    depth: -3.65,
    at: () => ({ box: orbit(time) }),
    light: (f) => bloom(drop(0, 0, (size(f) * 0.11) ** 2), (time * 4) % 1, f),
  });
});
paint();

function controls(
  range: string,
  button: string,
  period: number,
  read: () => number,
  write: (v: number) => void,
  running: string,
  idle: string,
  loop: boolean,
): void {
  let task = 0;
  const set = (v: number): void => {
    (el(range) as HTMLInputElement).valueAsNumber = v;
    write(v);
  };
  const stop = (): void => {
    cancelAnimationFrame(task);
    task = 0;
    el(button).textContent = idle;
    el(button).setAttribute('aria-pressed', 'false');
  };
  slider(range, (v) => {
    stop();
    set(v);
  });
  press(button, () => {
    if (task) {
      stop();
      return;
    }
    const when = performance.now() - (read() === 1 ? 0 : read()) * period;
    const step = (now: number): void => {
      const v = (now - when) / period;
      set(loop ? v % 1 : Math.min(1, v));
      if (loop || v < 1) task = requestAnimationFrame(step);
      else stop();
    };
    el(button).textContent = running;
    el(button).setAttribute('aria-pressed', 'true');
    task = requestAnimationFrame(step);
  });
}
controls(
  'land-time',
  'land-play',
  26000,
  () => time,
  (v) => {
    time = v;
    paint();
  },
  'Pause',
  'Play',
  true,
);

const sunlight = demo(
  'backlight',
  (s) => {
    const root = (f: Frame) => point(f, 0.58, 0.95);
    s.add({
      depth: -2,
      material: { colour: hex('#f7c990'), lit: 0, glow: 0.7 },
      drops: (f) => [drop(f.w * sun, f.h * 0.42, (size(f) * 0.13) ** 2, { warmth: 0.75 })],
    });
    light(
      s,
      () => [sun, 0.42],
      () => 0.95,
      0.8,
      () => (back ? -1.5 : 2.5),
    );
    s.add({
      material: { colour: hex('#426139'), translucency: 1 },
      drops: (f) => {
        const u = size(f);
        const path = blade(root(f), u * 0.82, -u * 0.37, u * 0.18, 20);
        const p = path[11] ?? root(f);
        const q = path[16] ?? root(f);
        return [
          ...stroke(path, (j) => u * (0.016 - j * 0.01)),
          ...leaf(p, [p[0] - u * 0.47, p[1] - u * 0.18], u * 0.05),
          ...leaf(q, [q[0] + u * 0.44, q[1] - u * 0.1], u * 0.047),
        ];
      },
    });
    s.add({
      depth: 0.7,
      material: { colour: straw, translucency: 1 },
      drops: (f) => plume(plantNumber, 'light', point(f, 0.82, 1), size(f) * 0.69, noWind),
    });
  },
  { live: false },
);
slider('light-place', (v) => {
  sun = v;
  sunlight.draw();
});
choice<'front' | 'back'>('light-side', (v) => {
  back = v === 'back';
  sunlight.draw();
});

interface Plant {
  stem: Drop[];
  leaves: Drop[];
  head: Drop[];
}
const plant = (stem: Drop[] = [], leaves: Drop[] = [], head: Drop[] = []): Plant => ({ stem, leaves, head });

function seedHead(root: Point, u: number, age: number, drift: number): Plant {
  const stemSize = 0.12 + 0.82 * smooth(0, 0.55, age);
  const stalk = blade(root, u * stemSize, u * drift * 0.18, u * 0.08, 12);
  const stem = stroke(stalk, (k) => u * (0.007 - 0.003 * k));
  const node = stalk[6] ?? root;
  const tip = stalk.at(-1) ?? root;
  const leaves = leaf(node, [node[0] - u * 0.24 * age, node[1] - u * 0.13 * age], u * 0.012 * age);
  const open = smooth(0.42, 0.85, age);
  if (!open) return plant(stem, leaves);
  if (seedKind === 'plume') {
    const p = plume(plantNumber, 'head', root, u * stemSize, () => drift);
    return plant(
      stem,
      leaves,
      p.filter((d) => d.y < tip[1] + u * 0.14).map((d) => ({ ...d, mass: d.mass * open })),
    );
  }
  const n = seedKind === 'foxtail' ? 39 : 14;
  const crown: Drop[] = [];
  for (let i = 0; i < n; i++) {
    const h = i / n;
    const x = tip[0] + u * (i % 2 ? -1 : 1) * Math.sin(h * Math.PI) * (seedKind === 'foxtail' ? 0.046 : 0.072) * open;
    const y = tip[1] - u * 0.25 * h * open;
    crown.push(drop(x, y, (u * (seedKind === 'foxtail' ? 0.019 : 0.023) * open) ** 2, { warmth: clamp(age - 0.12) }));
    if (seedKind === 'wheat')
      crown.push(
        ...stroke(
          [
            [x, y],
            [x + (x - tip[0]) * 0.45, y - u * 0.08],
          ],
          () => u * 0.0025,
        ),
      );
  }
  return plant(stem, leaves, crown);
}

function seedling(root: Point, u: number, age: number): Plant {
  const rootLength = smooth(0.07, 0.59, age);
  const lift = smooth(0.25, 0.9, age);
  const height = u * Math.max(0.015, lift);
  const reach = u * 0.22 * Math.sin(lift * Math.PI);
  const path = blade(root, height, reach, u * 0.07 * lift, 16);
  const tip = path.at(-1) ?? root;
  const stem = [
    drop(root[0], root[1], (u * (0.028 + 0.026 * smooth(0, 0.2, age))) ** 2),
    ...stroke(
      [
        root,
        [root[0] + u * 0.08 * rootLength, root[1] + u * 0.14 * rootLength],
        [root[0] - u * 0.02 * rootLength, root[1] + u * 0.58 * rootLength],
      ],
      (k) => u * (0.008 - 0.006 * k),
    ),
    ...stroke(path, () => u * 0.009 * lift),
  ];
  const leaves: Drop[] = [];
  for (const sign of [-1, 1]) {
    const seedLeaf = smooth(0.44, 0.64, age);
    const trueLeaf = smooth(0.62, 0.94, age);
    const node = path[10] ?? root;
    if (seedLeaf)
      leaves.push(
        ...leaf(node, [node[0] + sign * u * 0.23 * seedLeaf, node[1] - u * 0.12 * seedLeaf], u * seedLeaf * 0.034),
      );
    if (trueLeaf)
      leaves.push(
        ...leaf(tip, [tip[0] + sign * u * 0.3 * trueLeaf, tip[1] - u * 0.16 * trueLeaf], u * trueLeaf * 0.041),
      );
  }
  return plant(stem, leaves);
}

function shrub(root: Point, u: number, age: number): Plant {
  const stem: Drop[] = [];
  const leaves: Drop[] = [];
  for (let i = 0; i < 6; i++) {
    const height = u * 0.12 * (i + 1);
    const stage = smooth(i * 0.09, i * 0.09 + 0.3, age);
    const node: Point = [root[0] + Math.sin(i) * u * 0.038, root[1] - height];
    const sign = i % 2 ? 1 : -1;
    const tip = between(node, [node[0] + sign * u * 0.38, node[1] - u * 0.25], stage);
    if (stage > 0) {
      leaves.push(...leaf(node, [node[0] - sign * u * stage * 0.22, node[1] - u * stage * 0.16], u * stage * 0.029));
      stem.push(...stroke([node, tip], () => u * stage * 0.006));
      const bud = smooth(0.7, 0.96, age);
      if (bud) leaves.push(...leaf(tip, [tip[0] + sign * u * bud * 0.15, tip[1] - u * bud * 0.12], u * bud * 0.025));
    }
  }
  stem.push(
    ...stroke(blade(root, u * (0.1 + 0.74 * smooth(0, 0.72, age)), 0, u * 0.04), (k) => u * (0.02 - k * 0.017)),
  );
  return plant(stem, leaves);
}

function spring(f: Frame, root: Point, u: number, age: number): Plant {
  if (branchKind === 'broadleaf') {
    const b = branch(plantNumber, 'spring', root, 0.23, u, noWind);
    return plant(b.wood, lay(b.leaves, smooth(0.24, 0.98, age)));
  }
  const stem: Drop[] = [];
  const leaves: Drop[] = [];
  const tip: Point = [root[0] + u, root[1] - u * 0.2];
  stem.push(...stroke([root, tip], (k) => u * (0.029 - 0.025 * k)));
  for (let i = 1; i <= 10; i++) {
    const node = between(root, tip, i / 11);
    const sign = i % 2 ? -1 : 1;
    const outer: Point = [node[0] + u * 0.32, node[1] + sign * u * 0.23];
    stem.push(...stroke([node, outer], (k) => u * (0.012 - 0.008 * k)));
    for (let j = 1; j < 10; j++) {
      const p = between(node, outer, j / 10);
      const newest = j > 6 ? smooth(0.32, 0.88, age) : 1;
      const flicker = f.still ? 0 : Math.sin(f.t / 2000 + i + j) * u * 0.005;
      const q: Point = [p[0] + u * 0.08 * newest, p[1] + (j % 2 ? -1 : 1) * u * 0.12 * newest + flicker];
      if (newest) leaves.push(...stroke([p, q], (k) => u * newest * (0.005 - 0.003 * k), { warmth: j > 6 ? 0.25 : 0 }));
    }
  }
  return plant(stem, leaves);
}

const garden = [
  ['grass-seeds', 'Grass tuft to seed heads'],
  ['seedling', 'Seedling from a seed'],
  ['shrub', 'Branching plant'],
  ['spring', 'A branch in spring'],
  ['flower', 'A flower opens'],
  ['seedhead', 'A seed head ripens'],
] as const;
const growers: Scene[] = [];
for (const [key, label] of garden) {
  canvas(el('growth-grid'), key, label);
  let frame: Frame | undefined;
  let cached: Plant;
  const geometry = (f: Frame): Plant => {
    if (frame === f) return cached;
    const age = growth;
    const u = size(f);
    const root = point(f, 0.5, key === 'seedling' ? 0.61 : 0.91);
    if (key === 'grass-seeds') {
      const plants = [-1, 0, 1].map((i) =>
        seedHead([root[0] + i * u * 0.22, root[1]], u * (0.56 + (1 - Math.abs(i)) * 0.13), age, i * 0.7),
      );
      cached = plant(
        plants.flatMap((p) => p.stem),
        grass(plantNumber, key, root, u * (0.04 + age * 0.64), 14, noWind),
        plants.flatMap((p) => p.head),
      );
    } else if (key === 'seedling') cached = seedling(root, u * 0.59, age);
    else if (key === 'shrub') cached = shrub(root, u, age);
    else if (key === 'spring') cached = spring(f, point(f, 0.065, 0.53), u * 1.24, age);
    else if (key === 'flower') {
      const p = flower(plantNumber, root, u * 0.93, noWind, age, age);
      cached = plant(p.stem, p.leaves, p.petals);
    } else cached = seedHead(root, u * 0.74, age, 0.24);
    frame = f;
    return cached;
  };
  growers.push(
    demo(
      key,
      (s) => {
        s.add({
          depth: -1.5,
          material: { colour: groundInk, lit: 0 },
          drops: (f) =>
            key === 'spring'
              ? []
              : stroke(
                  [point(f, 0, key === 'seedling' ? 0.61 : 0.93), point(f, 1, key === 'seedling' ? 0.61 : 0.93)],
                  () => size(f) * 0.005,
                ),
        });
        s.add({
          depth: 0,
          material: { colour: key === 'spring' || key === 'seedling' ? wood : green },
          drops: (f) => geometry(f).stem,
        });
        s.add({ depth: 0.1, material: { colour: young, translucency: 0.76 }, drops: (f) => geometry(f).leaves });
        s.add({
          depth: 0.2,
          material: { colour: key === 'flower' ? hex('#e9a35c') : straw, translucency: 0.9 },
          drops: (f) => geometry(f).head,
        });
        light(
          s,
          () => [0.72, 0.15],
          () => 0.56,
          0.58,
          () => -0.75,
        );
      },
      { live: false },
    ),
  );
}
const redrawGrowth = (): void => {
  for (const s of growers) s.draw();
};
controls(
  'growth',
  'grow-play',
  12000,
  () => growth,
  (v) => {
    growth = v;
    redrawGrowth();
  },
  'Pause growth',
  'Play growth',
  false,
);
choice<typeof seedKind>('seed-kind', (v) => {
  seedKind = v;
  redrawGrowth();
});
choice<typeof leafKind>('leaf-kind', (v) => {
  leafKind = v;
  redrawGrowth();
});
choice<typeof branchKind>('branch-kind', (v) => {
  branchKind = v;
  redrawGrowth();
});

demo(
  'air-view',
  (s) => {
    light(
      s,
      () => [0.75, 0.13],
      () => 0.68,
      0.88,
      () => -1.1,
    );
    const b = (f: Frame) =>
      branch(plantNumber, 'wind', point(f, 0, 0.16), 0.15, Math.min(f.w * 0.54, size(f) * 1.16), (lag) =>
        air(f, 0, lag + 0.45),
      );
    s.add({ material: { colour: wood }, drops: (f) => b(f).wood });
    s.add({ depth: 0.1, material: { colour: young, translucency: 0.85 }, drops: (f) => b(f).leaves });
    for (let i = 0; i < 3; i++) {
      const x = 0.13 + 0.21 * i;
      s.add({
        depth: i * 0.1,
        material: { colour: green, translucency: 0.7 },
        drops: (f) =>
          grass(plantNumber, String(i), point(f, x, 0.97), size(f) * (0.44 - i * 0.05), 11, (lag) =>
            air(f, f.w * x, lag),
          ),
      });
    }
    s.add({
      depth: 0.4,
      material: { colour: straw, translucency: 1 },
      drops: (f) =>
        plume(plantNumber, 'wind', point(f, 0.87, 0.95), size(f) * 0.78, (lag) => air(f, f.w * 0.87, lag + 0.25)),
    });
    const bloomForm = (f: Frame) =>
      flower(plantNumber, point(f, 0.66, 0.9), size(f) * 0.65, (lag) => air(f, f.w * 0.66, lag), 0.7);
    s.add({
      depth: 0.41,
      material: { colour: green, translucency: 0.8 },
      drops: (f) => {
        const p = bloomForm(f);
        return [...p.stem, ...p.leaves];
      },
    });
    s.add({ depth: 0.42, material: { colour: hex('#de9b56'), translucency: 1 }, drops: (f) => bloomForm(f).petals });
  },
  { clock: () => performance.now() - start },
);
slider('wind', (v) => {
  wind = v;
});
choice<typeof airKind>('air-kind', (v) => {
  airKind = v;
});
demo(
  'trace',
  (s) => {
    const lines = ['#9aa39a', '#84a863', '#cfaa5e', '#c58f72'];
    for (let i = 0; i < lines.length; i++) {
      s.add({
        material: { colour: hex(lines[i] ?? '#aaaaaa'), lit: 0 },
        drops: (f) => {
          const path = Array.from({ length: 32 }, (_, j): Point => {
            const x = j / 31;
            const q = { ...f, t: f.t - (1 - x) * 4000 };
            return [f.w * x, f.h * (0.18 + 0.21 * i - 0.14 * air(q, f.w * x, i * 0.27))];
          });
          return stroke(path, () => Math.max(0.55, size(f) * 0.004));
        },
      });
    }
  },
  { clock: () => performance.now() - start },
);

let selected = -1;
let born = -Infinity;
const labels = ['sit', 'breathe', 'listen'];
const flowers = demo('choices', (s) => {
  function tip(f: Frame, i: number): Point {
    const offset = f.still ? 0 : Math.sin(f.t / 1800) * 0.012;
    return point(f, 0.5 + (i - 1) * 0.22 + offset, i === 1 ? 0.28 : 0.47);
  }
  s.add({
    material: { colour: green },
    drops: (f) => {
      const root = point(f, 0.5, 0.97);
      const base = point(f, 0.5, 0.61);
      return [
        ...stroke([root, base], () => size(f) * 0.014),
        ...labels.flatMap((_, i) => stroke([base, tip(f, i)], () => size(f) * 0.009)),
      ];
    },
  });
  labels.forEach((id, i) => {
    const t = s.add({
      depth: 1,
      material: { colour: hex(['#657347', '#7a6036', '#805448'][i] ?? '#657347'), translucency: 0.68 },
      drops: (f) => {
        const p = tip(f, i);
        const u = size(f) * (selected === i ? 0.16 : 0.14);
        return [
          drop(p[0], p[1], u * u, { warmth: 0.16 }),
          ...stroke(
            [
              [p[0] - u * 0.6, p[1]],
              [p[0] + u * 0.6, p[1]],
            ],
            () => u * 0.4,
            { warmth: 0.17 },
          ),
        ];
      },
    });
    const btn = el(id);
    btn.setAttribute('aria-pressed', 'false');
    s.sit(btn, t, { box: [0.5, 0.5] });
    press(id, () => {
      selected = i;
      born = performance.now();
      labels.forEach((key, j) => {
        el(key).setAttribute('aria-pressed', String(i === j));
      });
      el('choice-status').textContent = `${btn.textContent} opened`;
      s.draw();
    });
  });
  s.add({
    depth: 0.9,
    material: { colour: hex('#d8aa64'), glow: 0.48 },
    drops: (f) => {
      if (selected < 0) return [];
      const p = tip(f, selected);
      const u = size(f);
      const k = f.still ? 1 : clamp((performance.now() - born) / 1200);
      const root: Point = [p[0] + u * 0.19, p[1] - u * 0.023];
      const b = flower(plantNumber, root, u * 0.43, noWind, k, k);
      return [
        ...lay(
          stroke([p, root], () => u * 0.008),
          k,
        ),
        ...b.stem,
        ...b.leaves,
        ...b.petals,
      ];
    },
  });
  light(
    s,
    () => [0.64, 0.1],
    () => 0.6,
    0.76,
    () => 3,
  );
});
press('choice-back', () => {
  selected = -1;
  for (const id of labels) el(id).setAttribute('aria-pressed', 'false');
  el('choice-status').textContent = 'Choose a petal';
  flowers.draw();
});
