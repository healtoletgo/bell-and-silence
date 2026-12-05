// Evening, one breath: a person sits on a bank at sunset, between a flowering stem and the grasses, with hills going back
// into the haze. Every thing is ink (drops, strokes, given outlines) and every light is light, drawn by the ink core. The
// breath moves the person's ribs, the air (and so every stem) and the ensō the hands lay; any part of the scene can
// divide into drops and gather back.
import {
  bloom,
  breath,
  type Drop,
  drop,
  type Frame,
  gather,
  hex,
  type Material,
  type Palette,
  type Point,
  palettes,
  scene,
  settle,
  smooth,
  stroke,
  styles,
  type Thing,
  warm,
} from '../ink/index.ts';
import { jointAt, type Layer, PARTS, type Part, person } from './figure.ts';
import { type Air, airAt, flower, grass, land, plume, ridge } from './nature.ts';
import { release } from './release.ts';

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`missing #${id}`);
  return el as T;
};
const canvas = $<HTMLCanvasElement>('stage');
const NUMBER = 4127;

// ------------------------------------------------------------------ settings, from the page's controls
export type Style = 'ink' | 'translucent' | 'glow' | 'outline' | 'hidden';
export interface Settings {
  playing: boolean;
  night: boolean;
  palette: keyof typeof palettes;
  breathing: boolean;
  /** 0..1 */
  wind: number;
  /** the sun's place, as shares of the scene's width and height */
  sun: Point;
  sunBehindYou: boolean;
  /** how far the chosen scope has divided into drops, 0..1 */
  drops: number;
  scope: 'all' | 'person' | 'plants' | 'land' | 'sun';
  skin: Style;
  clothes: Style;
  bones: Style;
  enso: boolean;
  strand: boolean;
}
const settings: Settings = {
  playing: !matchMedia('(prefers-reduced-motion: reduce)').matches,
  night: true,
  palette: 'gilded',
  breathing: true,
  wind: 0.35,
  sun: [0.3, 0.47],
  sunBehindYou: false,
  drops: 0,
  scope: 'all',
  skin: 'ink',
  clothes: 'hidden',
  bones: 'hidden',
  enso: true,
  strand: true,
};

// ------------------------------------------------------------------ the clock: it stops while paused
let held = 0;
let since = performance.now();
const clock = (): number => (settings.playing ? held + (performance.now() - since) : held);
const setPlaying = (on: boolean): void => {
  if (on === settings.playing) return;
  if (on) since = performance.now();
  else held = clock();
  settings.playing = on;
};

const PACE = { inMs: 4000, outMs: 6000 };
const B = breath(PACE);
const s = scene(canvas, { clock, number: NUMBER, live: true, maxDpr: 2 });

// ------------------------------------------------------------------ layout, from the scene's size
const lay = (f: Pick<Frame, 'w' | 'h'>) => {
  const U = Math.min(f.h * 0.5, f.w * 0.5);
  const base = f.h * 0.84;
  const at: Point = [f.w * 0.52, base];
  return { U, base, at };
};
const expansion = (f: Frame): number => (settings.breathing ? B.expansion(f.t) : 0.35);
const air = (f: Frame): Air => ({
  wind: settings.wind,
  out: settings.breathing ? B.exhale(f.t) * (1 - B.exhale(f.t)) * 4 * 0.5 : 0,
  t: f.t,
});
const reader = (f: Frame, x: number) => (lag: number) => airAt(air(f), x, f.w, lag);

/** How far each scope has divided into drops. */
const amount = (scope: typeof settings.scope): number =>
  settings.scope === 'all' || settings.scope === scope ? settings.drops : 0;
const drift =
  (f: Frame) =>
  (x: number, y: number): [number, number] => {
    const a = airAt(air(f), x, f.w, 0);
    return [f.w * (0.05 + 0.22 * a) + (x - f.w / 2) * 0.12, f.h * 0.22 * (0.6 + 0.4 * (y / f.h))];
  };
const loosen = (ds: Drop[], f: Frame, scope: typeof settings.scope, key: number, bead: number, most = 260): Drop[] =>
  release(ds, { k: amount(scope), number: NUMBER + key, drift: drift(f), bead, most });

// ------------------------------------------------------------------ the land, far to near; far ink fades into the haze
const BANDS = [
  { depth: -5.2, base: 0.6, rise: 0.085, colour: '#8794a3' },
  { depth: -3.2, base: 0.68, rise: 0.05, colour: '#7d8f72' },
  { depth: -1.7, base: 0.765, rise: 0.032, colour: '#5c7250' },
];
BANDS.forEach((b, i) => {
  s.add({
    depth: b.depth,
    material: { colour: hex(b.colour), lit: 0.6 },
    drops: (f) => {
      const top = ridge(NUMBER, i, f.w, f.h * b.base, f.h * b.rise);
      return loosen(land(top, f.w, f.h), f, 'land', 10 + i, f.h * 0.012, 220);
    },
  });
});
// the bank the person sits on: low, nearly flat
s.add({
  depth: -0.25,
  material: { colour: hex('#3b4e33'), lit: 0.7 },
  drops: (f) => {
    const { base } = lay(f);
    const top = (x: number): number => base + f.h * 0.01 + f.h * 0.018 * Math.sin((x / f.w) * 5.3 + 1.2) ** 2;
    return loosen(land(top, f.w, f.h), f, 'land', 20, f.h * 0.012, 220);
  },
});

// ------------------------------------------------------------------ the sun: a drop of gold ink that gives light
const sunAt = (f: Pick<Frame, 'w' | 'h'>): Point => [settings.sun[0] * f.w, settings.sun[1] * f.h];
const sunLightSpec: { at: { box: readonly [number, number] } } & Record<string, unknown> = { at: { box: [0.3, 0.47] } };
s.add({
  depth: -4.2,
  material: { colour: hex('#f8dc93'), glow: 0.8 },
  drops: (f) => {
    sunLightSpec.at = { box: settings.sun };
    if (settings.sunBehindYou) return [];
    const [x, y] = sunAt(f);
    const r = Math.min(f.w, f.h) * 0.045;
    return loosen([drop(x, y, r * r, { warmth: 1 })], f, 'sun', 30, r * 0.22, 60);
  },
});
// its light: behind the hills when it is in the sky, behind you (in front of everything, above) when it is not
s.add(
  Object.assign(sunLightSpec, {
    depth: -4.1,
    light: (f: Frame) => {
      if (settings.sunBehindYou) return { radius: 0, strength: 0 };
      return { radius: Math.hypot(f.w, f.h) * 0.62, strength: 0.85 * (1 - 0.4 * amount('sun')) };
    },
  }),
);
// behind you: in front of everything and above the frame, so it lights the near side of every thing
s.add({
  depth: 6,
  at: { box: [0.3, -0.25] },
  light: (f) =>
    settings.sunBehindYou ? { radius: Math.hypot(f.w, f.h) * 1.1, strength: 0.75 } : { radius: 0, strength: 0 },
});

// ------------------------------------------------------------------ the person: three inks along one pose
const layerStyle = (layer: Layer): Material => {
  const colour: Record<Layer, Material> = {
    skin: {},
    clothes: { colour: hex('#b9773a') },
    bones: { colour: hex('#e8dcc0') },
  };
  const style = settings[layer];
  const by: Record<Style, Material> = {
    ink: styles.ink,
    translucent: { opacity: 0.42, translucency: 1 },
    glow: styles.glow,
    outline: styles.outline,
    hidden: { opacity: 0 },
  };
  return { ...colour[layer], ...by[style] };
};
// the skin's first drop is weightless, at the page's origin: the place its grown strand is measured from
const ANCHOR = drop(0, 0, 0, { weight: 0 });
const heartSpec: { at: { box: readonly [number, number] } } = { at: { box: [0.5, 0.6] } };
const personAt = (f: Frame, layer: Layer, part: Part, key: number): Drop[] => {
  const { U, at } = lay(f);
  const anchored = layer === 'skin' && part === 'arm.R';
  if (anchored) {
    const chest = jointAt('chest', { at, unit: U });
    heartSpec.at = { box: [chest[0] / f.w, chest[1] / f.h] };
  }
  if (settings[layer] === 'hidden') return anchored ? [ANCHOR] : [];
  const ds = person(layer, part, { at, unit: U, expansion: expansion(f), still: f.still });
  const loose = loosen(ds, f, 'person', key, U * 0.012, 120);
  return anchored ? [ANCHOR, ...loose] : loose;
};
// each part of the person is three inks: bones just behind the skin (they show only through it), clothes just in front
const LAYERS: readonly { layer: Layer; depth: number }[] = [
  { layer: 'bones', depth: -0.0004 },
  { layer: 'skin', depth: 0 },
  { layer: 'clothes', depth: 0.0004 },
];
const parts: { layer: Layer; thing: Thing }[] = [];
for (const [i, p] of PARTS.entries()) {
  for (const [j, l] of LAYERS.entries()) {
    const key = 40 + i * 3 + j;
    parts.push({
      layer: l.layer,
      thing: s.add({ depth: p.depth + l.depth, drops: (f) => personAt(f, l.layer, p.part, key) }),
    });
  }
}
const handSkin = parts[PARTS.findIndex((p) => p.part === 'arm.R') * 3 + 1]?.thing as Thing;
const restyle = (): void => {
  for (const { layer, thing } of parts) (thing.spec as { material?: Material }).material = layerStyle(layer);
};
restyle();

// the heart's light: it rises with the in-breath
s.add(
  Object.assign(heartSpec, {
    depth: 0.6,
    light: (f: Frame) => ({
      radius: lay(f).U * 0.3,
      strength: settings.breathing ? 0.12 + 0.3 * B.expansion(f.t) : 0.2,
    }),
  }),
);

// ------------------------------------------------------------------ the flowering stem beside the person
const flowerNow = (f: Frame) => {
  const { U, base, at } = lay(f);
  const root: Point = [at[0] + U * 0.62, base + f.h * 0.022];
  return flower(NUMBER, root, U * 0.78, reader(f, root[0]), settings.breathing ? B.expansion(f.t) : 0.5);
};
const stemThing = s.add({
  depth: 0.12,
  material: { colour: hex('#46603a'), translucency: 0.5 },
  drops: (f) => {
    const fl = flowerNow(f);
    return loosen([...fl.stem, ...fl.leaves], f, 'plants', 50, lay(f).U * 0.01, 160);
  },
});
const petalThing = s.add({
  whole: stemThing,
  depth: 0.13,
  material: { colour: hex('#e0913a'), translucency: 1, glow: 0.15 },
  drops: (f) => loosen(flowerNow(f).petals, f, 'plants', 51, lay(f).U * 0.01, 120),
});

// ------------------------------------------------------------------ grasses and plumes, near and far
interface Clump {
  x: number;
  y: number;
  size: number;
  depth: number;
  kind: 'grass' | 'plume';
  n?: number;
  colour: string;
}
const CLUMPS: Clump[] = [
  { x: 0.05, y: 1.0, size: 0.34, depth: 1.4, kind: 'grass', n: 22, colour: '#34492c' },
  { x: 0.13, y: 1.0, size: 0.5, depth: 1.5, kind: 'plume', colour: '#a99a74' },
  { x: 0.19, y: 1.01, size: 0.42, depth: 1.45, kind: 'plume', colour: '#a99a74' },
  { x: 0.95, y: 1.0, size: 0.3, depth: 1.4, kind: 'grass', n: 18, colour: '#2f4428' },
  { x: 0.33, y: 0.86, size: 0.07, depth: -0.15, kind: 'grass', n: 9, colour: '#4f6a43' },
  { x: 0.72, y: 0.865, size: 0.06, depth: -0.15, kind: 'grass', n: 8, colour: '#4f6a43' },
  { x: 0.18, y: 0.775, size: 0.035, depth: -1.6, kind: 'grass', n: 7, colour: '#6d8460' },
  { x: 0.83, y: 0.77, size: 0.03, depth: -1.6, kind: 'grass', n: 6, colour: '#6d8460' },
];
CLUMPS.forEach((c, i) => {
  s.add({
    depth: c.depth,
    material: { colour: hex(c.colour), translucency: c.kind === 'plume' ? 1 : 0.6 },
    drops: (f) => {
      const root: Point = [c.x * f.w, c.y * f.h];
      const size = c.size * f.h;
      const ds =
        c.kind === 'grass'
          ? grass(NUMBER, String(i), root, size, c.n ?? 12, reader(f, root[0]))
          : plume(NUMBER, String(i), root, size, reader(f, root[0]));
      return loosen(ds, f, 'plants', 60 + i, Math.max(1.5, size * 0.012), 140);
    },
  });
});

// ------------------------------------------------------------------ the ensō: each out-breath, the hands lay an arc of it
const ARCS = 10;
const PER = 16;
const CYCLE = (ARCS + 2) * B.periodMs;
const ensoGeo = (f: Frame) => {
  const { U, at } = lay(f);
  const c: Point = [at[0], at[1] - U * 0.3];
  const R = U * 0.47;
  const a0 = -Math.PI / 2 + 0.2;
  const sweep = Math.PI * 2 - 0.5;
  const places: Point[] = [];
  const masses: number[] = [];
  for (let i = 0; i < ARCS * PER; i++) {
    const u = (i + 0.5) / (ARCS * PER);
    const a = a0 + sweep * u;
    places.push([c[0] + R * Math.cos(a), c[1] + R * Math.sin(a)]);
    const w = 0.5 + 0.7 * Math.sin(Math.PI * Math.min(1, u * 1.05)) ** 0.7;
    masses.push((U * 0.0105 * w) ** 2);
  }
  return { c, places, masses, U };
};
const ensoThing = s.add({
  depth: -0.1,
  material: { glow: 0.55 },
  drops: (f) => {
    if (!settings.enso || !settings.breathing) return [];
    const g = ensoGeo(f);
    const tau = ((f.t % CYCLE) + CYCLE) % CYCLE;
    const c = B.count(tau);
    const out = B.exhale(tau);
    const still = { still: f.still };
    const hands = [
      jointAt('fingertip.R', { at: lay(f).at, unit: g.U }),
      jointAt('fingertip.L', { at: lay(f).at, unit: g.U }),
    ];
    const laid: Drop[] = [];
    for (let i = 0; i < Math.min(ARCS, c) * PER; i++) {
      const p = g.places[i] as Point;
      laid.push(drop(p[0], p[1], g.masses[i] ?? 1, { warmth: 0.35 }));
    }
    let ds = laid;
    if (c < ARCS && out > 0) {
      // this breath's arc leaves the hands as the person breathes out
      const from = hands[c % 2] as Point;
      const arc: Drop[] = [];
      const to: Point[] = [];
      for (let j = 0; j < PER; j++) {
        const i = c * PER + j;
        arc.push(drop(from[0], from[1], g.masses[i] ?? 1, { warmth: 0.35 }));
        to.push(g.places[i] as Point);
      }
      ds = [...laid, ...settle(arc, to, out, still, 0.55)];
    }
    if (c === ARCS) ds = warm(ds, smooth(0, 0.4, B.phase(tau)));
    if (c === ARCS + 1) ds = gather(warm(ds, 1 - out), hands[0] as Point, Math.min(0.999, out), still, 0.4);
    return loosen(ds, f, 'person', 43, g.U * 0.01, 160);
  },
});
s.add({
  whole: ensoThing,
  at: { box: [0.5, 0.5] },
  depth: 0,
  light: (f) => {
    if (!settings.enso || !settings.breathing) return { radius: 0, strength: 0 };
    const tau = ((f.t % CYCLE) + CYCLE) % CYCLE;
    const c = B.count(tau);
    const k = c === ARCS ? smooth(0, 0.4, B.phase(tau)) : c === ARCS + 1 ? 1 - B.exhale(tau) : 0;
    return { radius: ensoGeo(f).U * 0.8 * (0.6 + 0.4 * k), strength: 0.45 * k };
  },
});

// ------------------------------------------------------------------ the strand: ink grown from the fingertips to the flower
// It is grown from the skin, so it runs into the fingertip as one ink (mercury); a sent light travels along it.
const sendSpec: { at: { along: number; across: number } } = { at: { along: 0, across: 0 } };
let sentAt = Number.NEGATIVE_INFINITY;
const SEND = 1800;
const strandThing = s.add({
  whole: handSkin,
  at: { drop: 0, angle: 0, share: 0 },
  grown: true,
  drops: (f) => {
    if (!settings.strand || settings.skin === 'hidden') return [];
    const { U, at } = lay(f);
    sendSpec.at = { along: Math.min(1, Math.max(0, (f.t - sentAt) / SEND)), across: 0 };
    const hand = jointAt('fingertip.R', { at, unit: U });
    const head = flowerNow(f).head;
    const sag = U * (0.05 + 0.02 * Math.sin(f.t / 1900));
    const path: Point[] = [];
    for (let i = 0; i <= 24; i++) {
      const u = i / 24;
      const x = hand[0] + (head[0] - hand[0]) * u;
      const y = hand[1] + (head[1] - hand[1]) * u + Math.sin(Math.PI * u) * sag;
      path.push([x, y]);
    }
    const w = U * 0.0017;
    const ds = stroke(path, (u) => w * (1 + 0.9 * (1 - u) ** 6 + 0.5 * u ** 8));
    return loosen(ds, f, 'person', 44, U * 0.006, 60);
  },
});
// a send: light (not ink) travels the strand from the hand to the flower, and blooms there
s.add(
  Object.assign(sendSpec, {
    whole: strandThing,
    depth: 0.5,
    light: (f: Frame) => {
      const k = (f.t - sentAt) / SEND;
      if (!settings.strand || k < 0 || k > 1) return { radius: 0, strength: 0 };
      return { radius: lay(f).U * 0.1, strength: 0.9 * smooth(0, 0.1, k) * (1 - smooth(0.85, 1, k)) };
    },
  }),
);
s.add({
  whole: petalThing,
  at: { box: [0.5, 0.5] },
  depth: 0.5,
  light: (f) => {
    const k = (f.t - sentAt - SEND * 0.85) / 2400;
    if (k < 0 || k > 1) return { radius: 0, strength: 0 };
    const b = bloom(drop(0, 0, (lay(f).U * 0.06) ** 2), k, f);
    return { radius: b.radius, strength: b.strength * 0.9 };
  },
});
export const page = {
  scene: s,
  settings,
  setPlaying,
  restyle,
  send(): void {
    sentAt = clock();
    s.draw();
  },
  /** stop the clock at a time (a still picture, for a check or a link) */
  hold(t: number): void {
    held = t;
    settings.playing = false;
  },
  sendAt(t: number): void {
    sentAt = t;
  },
  palette(name: keyof typeof palettes): Palette {
    settings.palette = name;
    s.set({ palette: palettes[name] });
    return palettes[name];
  },
  sunAt,
};
