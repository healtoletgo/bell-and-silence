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
  swell,
  type Thing,
  warm,
} from '../ink/index.ts';
import {
  type Body,
  boneEnd,
  type Clip,
  fk,
  framesOf,
  hasClip,
  inkOf,
  type Layer,
  poseOf,
  REGIONS,
  type Region,
  readBody,
  type Skeleton,
  type View,
} from './body.ts';
import { type Air, airAt, flower, grass, land, plume, ridge } from './nature.ts';
import { release } from './release.ts';
import { heightOf, NIGHT_BELOW, paintSky, skyNow } from './sky.ts';

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`missing #${id}`);
  return el as T;
};
const canvas = $<HTMLCanvasElement>('stage');
/** reduced motion: the scene holds still (the breath, the air and the routes at rest), and follows the setting as it changes */
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)');
const NUMBER = 4127;

// ------------------------------------------------------------------ settings, from the page's controls
export type Style = 'ink' | 'translucent' | 'glow' | 'outline' | 'hidden';
/** the kinds of thing in the scene, in plain words: one list for what divides and what drops settle onto */
export const KINDS = [
  ['person', 'The person'],
  ['plants', 'Plants'],
  ['land', 'The land'],
  ['sun', 'The sun'],
] as const;
export type Kind = (typeof KINDS)[number][0];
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
  scope: 'all' | Kind;
  /** where the divided drops go: on the air, or settled onto another kind of thing's form */
  onto: 'air' | Kind;
  skin: Style;
  clothes: Style;
  bones: Style;
  enso: boolean;
  strand: boolean;
  /** the person's pose: one of the body's labelled poses */
  pose: string;
}
const settings: Settings = {
  playing: !REDUCED.matches,
  night: true,
  palette: 'gilded',
  breathing: true,
  wind: 0.35,
  sun: [0.3, 0.47],
  sunBehindYou: false,
  drops: 0,
  scope: 'all',
  onto: 'air',
  skin: 'ink',
  clothes: 'hidden',
  bones: 'hidden',
  enso: true,
  strand: true,
  pose: 'lotus',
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
s.set({ still: REDUCED.matches });
REDUCED.addEventListener('change', () => {
  s.set({ still: REDUCED.matches });
  setPlaying(!REDUCED.matches);
});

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
const amount = (scope: Kind): number => (settings.scope === 'all' || settings.scope === scope ? settings.drops : 0);
const drift =
  (f: Frame) =>
  (x: number, y: number): [number, number] => {
    const a = airAt(air(f), x, f.w, 0);
    return [f.w * (0.05 + 0.22 * a) + (x - f.w / 2) * 0.12, f.h * 0.22 * (0.6 + 0.4 * (y / f.h))];
  };
/** a thing's own random stream, from its name and the scene's number (one number per thing, a stream per part) */
const streamOf = (name: string): number => {
  let h = NUMBER;
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 0x01000193) >>> 0;
  return h;
};
/** The forms each kind of thing drew, before dividing: this frame's as they are drawn, and the last whole frame's, which
    are the places divided drops settle onto (so no thing depends on the order things are drawn in) */
let forms: { f: Frame | null; now: Record<Kind, Drop[][]>; last: Record<Kind, Drop[][]> } = {
  f: null,
  now: { person: [], plants: [], land: [], sun: [] },
  last: { person: [], plants: [], land: [], sun: [] },
};
const placesCache: { f: Frame | null; onto: string; places: [number, number][] } = { f: null, onto: '', places: [] };
const placesOf = (f: Frame): [number, number][] | undefined => {
  const onto = settings.onto;
  if (onto === 'air') return undefined;
  if (placesCache.f === f && placesCache.onto === onto) return placesCache.places;
  // places by size: a big blade takes more of the beads than a small one, and a form's fine edges (a ridge, a blade's
  // tip) still take their share
  const all = forms.last[onto].flat();
  const total = all.reduce((t, d) => t + Math.sqrt(Math.max(0, d.mass)), 0);
  const N = 2000;
  const places: [number, number][] = [];
  let acc = 0;
  let next = total / N / 2;
  for (const d of all) {
    acc += Math.sqrt(Math.max(0, d.mass));
    while (acc >= next && places.length < N) {
      places.push([d.x, d.y]);
      next += total / N;
    }
  }
  if (!places.length) requestAnimationFrame(() => s.draw()); // nothing drawn yet to settle on: look again next frame
  Object.assign(placesCache, { f, onto, places });
  return places;
};
const loosen = (ds: Drop[], f: Frame, scope: Kind, name: string, bead: number, most = 260): Drop[] => {
  if (forms.f !== f)
    forms = { f, now: { person: [], plants: [], land: [], sun: [] }, last: forms.f ? forms.now : forms.last };
  forms.now[scope].push(ds);
  const k = amount(scope);
  if (k <= 0) return ds;
  const onto = scope === settings.onto ? undefined : placesOf(f);
  // settling, a thing gives more, smaller beads, so it lies along the other's form rather than in lumps on it
  return onto
    ? release(ds, { k, number: streamOf(name), drift: drift(f), bead: bead * 0.5, most: most * 5, onto })
    : release(ds, { k, number: streamOf(name), drift: drift(f), bead, most });
};

// ------------------------------------------------------------------ the land, far to near; far ink fades into the haze
const BANDS = [
  { depth: -5.2, base: 0.6, rise: 0.085, colour: '#8794a3' },
  { depth: -3.2, base: 0.68, rise: 0.05, colour: '#7d8f72' },
  { depth: -1.7, base: 0.765, rise: 0.032, colour: '#5c7250' },
];
/** the sky now, from the sun's height: it colours the hills and the sun */
const skyHere = () => skyNow(settings.sun[1]);
const rgbOf = (c: readonly number[], k = 1): [number, number, number] => [
  (c[0] ?? 0) * k,
  (c[1] ?? 0) * k,
  (c[2] ?? 0) * k,
];
BANDS.forEach((b, i) => {
  s.add({
    depth: b.depth,
    material: () => ({ colour: rgbOf(skyHere().hills[i] ?? hex(b.colour)), lit: 0.6 }),
    drops: (f) => {
      const top = ridge(NUMBER, i, f.w, f.h * b.base, f.h * b.rise);
      return loosen(land(top, f.w, f.h), f, 'land', `hills ${i}`, f.h * 0.012, 220);
    },
  });
});
// mist at the foot of each far band, as the foreground study lays it: a row of large faint drops in the haze's colour,
// drifting on the wind. It thickens toward dusk and thins at noon and in the dark.
const MISTS = [
  { depth: -4.6, at: 0.635 },
  { depth: -2.6, at: 0.715 },
];
MISTS.forEach((m, i) => {
  s.add({
    depth: m.depth,
    material: () => {
      const k = skyHere();
      const e = Math.max(0, 1 - Math.abs(heightOf(settings.sun[1]) - 0.15) / 0.6);
      return {
        colour: rgbOf(k.horizon.map((c) => c + (255 - c) * 0.45)),
        opacity: 0.05 + 0.17 * e,
        lit: 0,
        outline: 0,
      };
    },
    drops: (f) => {
      const r = f.h * 0.026;
      const step = r * 0.8;
      const slide = ((((f.still ? 0 : f.t) * 0.00002 * (0.3 + settings.wind) * f.w) % step) + step) % step;
      const ds: Drop[] = [];
      for (let x = -step + slide; x < f.w + step; x += step) {
        const y = f.h * m.at + Math.sin((x / f.w) * 7 + i * 2) * f.h * 0.008;
        ds.push(drop(x, y, r * r));
      }
      return loosen(ds, f, 'land', `mist ${i}`, f.h * 0.012, 120);
    },
  });
});
// the bank the person sits on: low, nearly flat
s.add({
  depth: -0.25,
  material: () => ({ colour: rgbOf(skyHere().hills[2], 0.72), lit: 0.7 }),
  drops: (f) => {
    const { base } = lay(f);
    const top = (x: number): number => base + f.h * 0.01 + f.h * 0.018 * Math.sin((x / f.w) * 5.3 + 1.2) ** 2;
    return loosen(land(top, f.w, f.h), f, 'land', 'bank', f.h * 0.012, 220);
  },
});

// ------------------------------------------------------------------ the sun: a drop of gold ink that gives light
const sunAt = (f: Pick<Frame, 'w' | 'h'>): Point => [settings.sun[0] * f.w, settings.sun[1] * f.h];
s.add({
  depth: -6,
  material: () => ({ colour: rgbOf(skyHere().sun), glow: settings.night ? 1 : 0 }),
  drops: (f) => {
    if (settings.sunBehindYou || heightOf(settings.sun[1]) < -0.08) return [];
    const [x, y] = sunAt(f);
    const r = Math.min(f.w, f.h) * 0.045;
    return loosen([drop(x, y, r * r)], f, 'sun', 'sun', r * 0.22, 60);
  },
});
// its light: behind the hills when it is in the sky, behind you (in front of everything, above) when it is not
s.add({
  depth: -4.1,
  at: () => ({ box: settings.sun }),
  light: (f: Frame) => {
    if (settings.sunBehindYou) return { radius: 0, strength: 0 };
    const up = Math.min(1, Math.max(0, (heightOf(settings.sun[1]) + 0.1) / 0.25));
    return { radius: Math.hypot(f.w, f.h) * 0.62, strength: 0.85 * up * (1 - 0.4 * amount('sun')) };
  },
});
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
// ---- the body: loaded beside the page (body.bin); until it is here the person is not drawn
let body: Body | null = null;
/** what waits for the body: each runs once it is here */
const onBody: (() => void)[] = [];
let onMissing = (_why: string): void => {};
const whenBody = (f: () => void): void => {
  if (body) f();
  else onBody.push(f);
};
fetch('body.bin')
  .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`body.bin: ${r.status}`))))
  .then((buf) => {
    body = readBody(buf);
    scratch = new Float32Array(Math.max(body.skin.pos.length, body.clothes.pos.length));
    playback.clip = { kind: 'pose', key: settings.pose };
    for (const f of onBody.splice(0)) f();
    s.draw();
  })
  .catch((e: unknown) => {
    onMissing(String(e));
  });

// ---- playback: a pose held, or the explorer's own route between two, played at its pace; the body stays where it ends
interface Playback {
  clip: Clip;
  /** the frame held when the clock does not drive it */
  frame: number;
  /** when a route began (the scene's clock), or null for a frame held */
  t0: number | null;
  /** where the clip is put: a turn about the vertical and a shift on the floor (metres) */
  yaw: number;
  shift: [number, number];
}
let playback: Playback = { clip: { kind: 'pose', key: settings.pose }, frame: 0, t0: null, yaw: 0, shift: [0, 0] };
let nextPose: string | null = null;
const lastFrame = (): number => (body ? framesOf(body, playback.clip) - 1 : 0);
/** the frame now: the one held, or a route's at its pace */
const frameNow = (t: number): number => {
  if (playback.t0 === null || !body) return playback.frame;
  return Math.min(lastFrame(), ((t - playback.t0) / 1000) * body.h.fps);
};
const skeletonAt = (t: number): Skeleton | null => {
  if (!body) return null;
  return fk(body, poseOf(body, playback.clip, frameNow(t)), playback.yaw, playback.shift);
};
/** begin the route from the pose the body is at to another, put so it starts where the body is now */
const goTo = (key: string, t: number): void => {
  if (!body || key === settings.pose) return;
  if (playback.t0 !== null && frameNow(t) < lastFrame()) {
    nextPose = key; // the route on the way finishes first
    return;
  }
  const now = skeletonAt(t);
  const clip: Clip = { kind: 'route', from: settings.pose, to: key };
  if (!now || !hasClip(body, clip)) return;
  const at: Clip = { kind: 'pose', key: settings.pose };
  const from = fk(body, poseOf(body, at, 0));
  // the turn and shift that put the route's first frame (the pose 'from', at the origin) on the body as it is
  const yawOf = (q: readonly number[]): number =>
    Math.atan2(
      -(2 * ((q[0] ?? 0) * (q[2] ?? 0) - (q[3] ?? 1) * (q[1] ?? 0))),
      1 - 2 * ((q[1] ?? 0) ** 2 + (q[2] ?? 0) ** 2),
    );
  const yaw = yawOf(now.wq[0] ?? [0, 0, 0, 1]) - yawOf(from.wq[0] ?? [0, 0, 0, 1]);
  const r = fk(body, poseOf(body, at, 0), yaw).wp[0] ?? [0, 0, 0];
  const w = now.wp[0] ?? [0, 0, 0];
  playback = { clip, frame: 0, t0: t, yaw, shift: [w[0] - r[0], w[2] - r[2]] };
  settings.pose = key;
};
/** each frame: a finished route hands on to the pose waiting, if one is */
const tick = (t: number): void => {
  if (nextPose && playback.t0 !== null && frameNow(t) >= lastFrame()) {
    const k = nextPose;
    nextPose = null;
    goTo(k, t);
  }
};

/** the body this frame, seen from the front: its skeleton, the view, and each layer's drops per region. Worked out once
    per pose and size: a held pose costs nothing more per frame (the breath's swell is laid on after). */
const VIEW_YAW = 0.32;
let cache: { key: string; sk: Skeleton; view: View; ink: Partial<Record<Layer, ReturnType<typeof inkOf>>> } | null =
  null;
let scratch = new Float32Array(0);
const bodyNow = (f: Frame) => {
  if (!body) return null;
  tick(f.t);
  const c = playback.clip;
  const key = [
    c.kind === 'pose' ? c.key : `${c.from}>${c.to}`,
    frameNow(f.t).toFixed(3),
    playback.yaw,
    playback.shift.join(),
    f.w,
    f.h,
  ].join('|');
  if (cache?.key !== key) {
    const sk = skeletonAt(f.t);
    if (!sk) return null;
    const { U, at } = lay(f);
    cache = { key, sk, view: { at, unit: U, yaw: VIEW_YAW }, ink: {} };
  }
  return cache;
};
const THICK: Record<Layer, number> = { skin: 0.5, clothes: 0.8, bones: 1 };
const PERSON_DEPTH = 0;
// each region of the person is three inks: bones just behind the skin (they show only through it), clothes just in front
const LAYERS: readonly { layer: Layer; depth: number }[] = [
  { layer: 'bones', depth: -0.0004 },
  { layer: 'skin', depth: 0 },
  { layer: 'clothes', depth: 0.0004 },
];
const parts: { layer: Layer; region: Region; thing: Thing }[] = [];
/** a layer's ink this frame (worked out once per pose and size) */
const inkNow = (f: Frame, layer: Layer) => {
  const b = bodyNow(f);
  if (!b || !body) return null;
  let ink = b.ink[layer];
  if (!ink) {
    ink = inkOf(body, layer, b.sk, b.view, scratch, THICK[layer]);
    b.ink[layer] = ink;
  }
  return ink;
};
/** the chest, where the breath swells the ribs and the heart's light sits */
const chestAt = (f: Frame): Point | null => {
  const b = bodyNow(f);
  return b && body ? boneEnd(body, b.sk, b.view, 'spine02', 'head') : null;
};
/** nearer regions in front: a region's depth follows how near it is this frame */
const personDepth = (f: Frame, layer: Layer, region: Region, rest: number): number =>
  PERSON_DEPTH + rest + ((inkNow(f, layer)?.near[REGIONS.indexOf(region)] ?? 0) / lay(f).U) * 0.01;
const personAt = (f: Frame, layer: Layer, region: Region, key: string): Drop[] => {
  const ink = inkNow(f, layer);
  const chest = chestAt(f);
  if (!ink || !chest || settings[layer] === 'hidden') return [];
  const { U } = lay(f);
  let ds = ink.drops[REGIONS.indexOf(region)] ?? [];
  if (region === 'trunk') ds = swell(ds, expansion(f), 0.025, chest, { still: f.still });
  return loosen(ds, f, 'person', key, U * 0.012, 120);
};
for (const region of REGIONS) {
  for (const l of LAYERS) {
    const key = `${region} ${l.layer}`;
    const thing = s.add({
      depth: (f) => personDepth(f, l.layer, region, l.depth),
      material: () => layerStyle(l.layer),
      drops: (f) => personAt(f, l.layer, region, key),
    });
    parts.push({ layer: l.layer, region, thing });
  }
}
const handSkin = parts.find((p) => p.layer === 'skin' && p.region === 'upper limb.L')?.thing as Thing;
/** a hand's middle fingertip, in the scene (the hand's place before the body is here) */
const handAt = (f: Frame, side: 'L' | 'R'): Point => {
  const b = bodyNow(f);
  const { U, at } = lay(f);
  if (!b || !body) return [at[0] + (side === 'R' ? 1 : -1) * U * 0.3, at[1] - U * 0.08];
  return boneEnd(body, b.sk, b.view, `finger3-3.${side}`, 'tail');
};
/** a style changed: the materials read the settings each frame, so a frame is all it needs */
const restyle = (): void => s.draw();

// the heart's light: it rises with the in-breath
s.add({
  depth: 0.6,
  at: (f) => {
    const c = chestAt(f) ?? lay(f).at;
    return { box: [c[0] / f.w, c[1] / f.h] };
  },
  light: (f: Frame) =>
    chestAt(f)
      ? { radius: lay(f).U * 0.3, strength: settings.breathing ? 0.12 + 0.3 * B.expansion(f.t) : 0.2 }
      : { radius: 0, strength: 0 },
});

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
    return loosen([...fl.stem, ...fl.leaves], f, 'plants', 'stem', lay(f).U * 0.01, 160);
  },
});
const petalThing = s.add({
  whole: stemThing,
  depth: 0.13,
  material: { colour: hex('#e0913a'), translucency: 1, glow: 0.15 },
  drops: (f) => loosen(flowerNow(f).petals, f, 'plants', 'petals', lay(f).U * 0.01, 120),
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
  // the frame: the nearest grass, large and dark at the corners, as the studies hold their frame
  { x: -0.03, y: 1.04, size: 0.5, depth: 2.6, kind: 'grass', n: 26, colour: '#26361f' },
  { x: 1.03, y: 1.05, size: 0.5, depth: 2.5, kind: 'grass', n: 24, colour: '#233320' },
  { x: 0.05, y: 1.0, size: 0.34, depth: 1.4, kind: 'grass', n: 22, colour: '#34492c' },
  { x: 0.13, y: 1.0, size: 0.5, depth: 1.5, kind: 'plume', colour: '#a99a74' },
  { x: 0.19, y: 1.01, size: 0.42, depth: 1.45, kind: 'plume', colour: '#a99a74' },
  { x: 0.95, y: 1.0, size: 0.3, depth: 1.4, kind: 'grass', n: 18, colour: '#2f4428' },
  { x: 0.33, y: 0.86, size: 0.07, depth: -0.15, kind: 'grass', n: 9, colour: '#4f6a43' },
  // the meadow along the bank
  { x: 0.25, y: 0.87, size: 0.05, depth: -0.12, kind: 'grass', n: 7, colour: '#566f49' },
  { x: 0.41, y: 0.875, size: 0.045, depth: -0.1, kind: 'grass', n: 6, colour: '#566f49' },
  { x: 0.64, y: 0.87, size: 0.05, depth: -0.12, kind: 'grass', n: 7, colour: '#566f49' },
  { x: 0.8, y: 0.868, size: 0.055, depth: -0.14, kind: 'grass', n: 8, colour: '#4f6a43' },
  { x: 0.88, y: 0.875, size: 0.11, depth: -0.08, kind: 'plume', colour: '#b3a47c' },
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
      return loosen(ds, f, 'plants', `clump ${i}`, Math.max(1.5, size * 0.012), 140);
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
    const hands = [handAt(f, 'L'), handAt(f, 'R')];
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
    return loosen(ds, f, 'person', 'enso', g.U * 0.01, 160);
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
let sentAt = Number.NEGATIVE_INFINITY;
const SEND = 1800;
const strandThing = s.add({
  whole: handSkin,
  grown: true,
  drops: (f) => {
    if (!settings.strand || settings.skin === 'hidden') return [];
    const { U } = lay(f);
    const hand = handAt(f, 'L');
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
    return loosen(ds, f, 'person', 'strand', U * 0.006, 60);
  },
});
// a send: light (not ink) travels the strand from the hand to the flower, and blooms there
s.add({
  whole: strandThing,
  depth: 0.5,
  at: (f) => ({ along: Math.min(1, Math.max(0, (f.t - sentAt) / SEND)), across: 0 }),
  light: (f: Frame) => {
    const k = (f.t - sentAt) / SEND;
    if (!settings.strand || k < 0 || k > 1) return { radius: 0, strength: 0 };
    return { radius: lay(f).U * 0.1, strength: 0.9 * smooth(0, 0.1, k) * (1 - smooth(0.85, 1, k)) };
  },
});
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
/** the sun's height decides the sky (painted on the canvas behind the ink), the hills' and the sun's colours, and whether
    the ink is drawn for Night */
const relight = (sky: HTMLCanvasElement): void => {
  const k = paintSky(sky, settings.sun, Math.min(2, devicePixelRatio || 1));
  settings.night = heightOf(settings.sun[1]) < NIGHT_BELOW;
  // far ink fades into the haze at the horizon (the palette's ground is the horizon it fades toward)
  const hz = k.horizon;
  const white = 0.3 * (1 - 0.8 * k.stars); // haze is paler by day; at night the hills keep their dark
  const haze: [number, number, number] = [
    hz[0] + (255 - hz[0]) * white,
    hz[1] + (255 - hz[1]) * white,
    hz[2] + (255 - hz[2]) * white,
  ];
  const base = palettes[settings.palette];
  s.set({
    palette: { ...base, day: { ...base.day, ground: haze }, night: { ...base.night, ground: haze } },
    night: settings.night,
  });
  s.draw();
};

export const page = {
  relight,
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
  /** move to a labelled pose by the explorer's route */
  setPose(key: string): void {
    goTo(key, clock());
    s.draw();
  },
  /** hold a pose, or a frame of the route between two, at once (a still picture) */
  showPose(clip: Clip, frame = 0): void {
    whenBody(() => {
      if (!body || !hasClip(body, clip)) {
        onMissing(`no such pose or route: ${clip.kind === 'pose' ? clip.key : `${clip.from}>${clip.to}`}`);
        return;
      }
      playback = { clip, frame, t0: null, yaw: 0, shift: [0, 0] };
      settings.pose = clip.kind === 'pose' ? clip.key : clip.to;
      s.draw();
    });
  },
  /** what to do if the body cannot be loaded */
  whenMissing(f: (why: string) => void): void {
    onMissing = f;
  },
  /** the body's poses, by key and label, once it is here */
  whenBody(f: (poses: [string, string][]) => void): void {
    whenBody(() => {
      if (body) f(body.h.poses.map((k) => [k, body?.h.labels[k] ?? k]));
    });
  },
};
