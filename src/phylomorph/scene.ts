// Evening, one breath: a person sits on a bank at sunset, with grasses and hills going back
// into the haze. Every thing is ink (drops, strokes, given outlines) and every light is light, drawn by the ink core. The
// breath moves the person's ribs, the air (and so every stem) and the ensō the heart lays; any part of the scene can
// divide into drops and gather back.
import {
  breath,
  type Drop,
  divide,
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
  styles,
  swell,
  type ThingSpec,
  warm,
} from '../ink/index.ts';
import {
  type Body,
  type Clip,
  fk,
  framesOf,
  hasClip,
  heartOf,
  inkOf,
  type Layer,
  poseOf,
  REGIONS,
  type Region,
  readBody,
  type Skeleton,
  type View,
} from './body.ts';
import { type Air, airAt, branch, grass, land, plume, ridge } from './nature.ts';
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
  /** the person's pose: one of the body's labelled poses */
  pose: string;
}
const settings: Settings = {
  playing: !REDUCED.matches,
  night: true,
  palette: 'gilded',
  breathing: true,
  wind: 0.35,
  sun: [0.7, 0.47],
  sunBehindYou: false,
  drops: 0,
  scope: 'all',
  onto: 'air',
  skin: 'ink',
  clothes: 'hidden',
  bones: 'hidden',
  enso: true,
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
  const U = Math.min(f.h * 0.46, f.w * 0.42);
  const base = f.h * 0.835;
  const at: Point = [f.w * (f.w > f.h ? 0.36 : 0.42), base];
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
type Form = (f: Frame) => readonly Drop[];
const forms: Record<Kind, Form[]> = { person: [], plants: [], land: [], sun: [] };
let targets: { frame: Frame; places: Point[] } | undefined;

/** A form is sampled once per frame, whether its own drawing or another form needs it first. */
function form(
  kind: Kind,
  name: string,
  radius: (f: Frame) => number,
  budget: number,
  raw: Form,
  spec: Omit<ThingSpec, 'drops'>,
): void {
  let frame: Frame | undefined;
  let drops: readonly Drop[] = [];
  const shape = (f: Frame): readonly Drop[] => {
    if (frame !== f) {
      drops = raw(f);
      frame = f;
    }
    return drops;
  };
  forms[kind].push(shape);
  const number = streamOf(name);
  s.add({
    ...spec,
    drops: (f) => {
      const ds = shape(f);
      const k = amount(kind);
      if (k <= 0 || !ds.length) return ds;
      const onto = settings.onto === 'air' || settings.onto === kind ? undefined : placesOf(f, settings.onto);
      const fine = onto?.length ? 5 : 1;
      const reach = kind === 'land' ? 0.3 : 1;
      const wind = drift(f);
      return divide(ds, {
        amount: k,
        number,
        budget: budget * fine,
        radius: radius(f) / Math.sqrt(fine),
        drift: (x, y) => {
          const [dx, dy] = wind(x, y);
          return [dx * reach, -dy * reach];
        },
        onto,
        still: f.still,
      });
    },
  });
}

function placesOf(f: Frame, kind: Kind): readonly Point[] {
  if (targets?.frame === f) return targets.places;
  const places: Point[] = [];
  for (const shape of forms[kind]) {
    for (const d of shape(f)) if (d.mass > 0 && d.weight > 0) places.push([d.x, d.y]);
  }
  targets = { frame: f, places };
  return places;
}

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
  form(
    'land',
    `hills ${i}`,
    (f) => f.h * 0.008,
    800,
    (f) => land(ridge(NUMBER, i, f.w, f.h * b.base, f.h * b.rise), f.w, f.h),
    { depth: b.depth, material: () => ({ colour: rgbOf(skyHere().hills[i] ?? hex(b.colour)), lit: 0.6 }) },
  );
});
// mist at the foot of each far band, as the foreground study lays it: a row of large faint drops in the haze's colour,
// drifting on the wind. It thickens toward dusk and thins at noon and in the dark.
const MISTS = [
  { depth: -4.6, at: 0.635 },
  { depth: -2.6, at: 0.715 },
];
MISTS.forEach((m, i) => {
  form(
    'land',
    `mist ${i}`,
    (f) => f.h * 0.012,
    120,
    (f) => {
      const r = f.h * 0.026;
      const step = r * 0.8;
      const slide = ((((f.still ? 0 : f.t) * 0.00002 * (0.3 + settings.wind) * f.w) % step) + step) % step;
      const ds: Drop[] = [];
      for (let x = -step + slide; x < f.w + step; x += step) {
        const y = f.h * m.at + Math.sin((x / f.w) * 7 + i * 2) * f.h * 0.008;
        ds.push(drop(x, y, r * r));
      }
      return ds;
    },
    {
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
    },
  );
});
/** the bank's top at x: a low crest where the person sits, falling away on either side, more to the sun's side */
const bankTop = (f: Pick<Frame, 'w' | 'h'>, x: number): number => {
  const { base, at } = lay(f);
  const u = (x - at[0]) / f.w;
  return base + f.h * (0.008 + (u > 0 ? 0.14 : 0.07) * u * u) + f.h * 0.006 * Math.sin((x / f.w) * 9.1 + 0.7);
};
// the bank the person sits on
form(
  'land',
  'bank',
  (f) => f.h * 0.008,
  800,
  (f) => land((x) => bankTop(f, x), f.w, f.h),
  { depth: -0.25, material: () => ({ colour: rgbOf(skyHere().hills[2], 0.72), lit: 0.7 }) },
);

// ------------------------------------------------------------------ the sun: a drop of gold ink that gives light
const sunAt = (f: Pick<Frame, 'w' | 'h'>): Point => [settings.sun[0] * f.w, settings.sun[1] * f.h];
const sunRadius = (f: Frame): number => Math.min(f.w, f.h) * 0.045;
form(
  'sun',
  'sun',
  (f) => sunRadius(f) * 0.22,
  60,
  (f) => {
    if (settings.sunBehindYou || heightOf(settings.sun[1]) < -0.08) return [];
    const [x, y] = sunAt(f);
    return [drop(x, y, sunRadius(f) ** 2)];
  },
  { depth: -6, material: () => ({ colour: rgbOf(skyHere().sun), glow: settings.night ? 1 : 0 }) },
);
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
  return b && body ? heartOf(body, b.sk, b.view) : null;
};
/** nearer regions in front: a region's depth follows how near it is this frame */
const personDepth = (f: Frame, layer: Layer, region: Region, rest: number): number =>
  PERSON_DEPTH + rest + ((inkNow(f, layer)?.near[REGIONS.indexOf(region)] ?? 0) / lay(f).U) * 0.01;
const personAt = (f: Frame, layer: Layer, region: Region): readonly Drop[] => {
  if (settings[layer] === 'hidden') return [];
  const ink = inkNow(f, layer);
  const chest = chestAt(f);
  if (!ink || !chest) return [];
  const ds = ink.drops[REGIONS.indexOf(region)] ?? [];
  return region === 'trunk' ? swell(ds, expansion(f), 0.025, chest, f) : ds;
};
for (const region of REGIONS) {
  for (const l of LAYERS) {
    const key = `${region} ${l.layer}`;
    form(
      'person',
      key,
      (f) => lay(f).U * 0.012,
      120,
      (f) => personAt(f, l.layer, region),
      {
        depth: (f) => personDepth(f, l.layer, region, l.depth),
        material: () => layerStyle(l.layer),
      },
    );
  }
}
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

// ------------------------------------------------------------------ a branch reaching in over the top-left corner
let branchFrame: Frame | undefined;
let branchInk: ReturnType<typeof branch>;
const branchNow = (f: Frame): ReturnType<typeof branch> => {
  if (branchFrame !== f) {
    const from: Point = [-f.w * 0.01, f.h * 0.04];
    branchInk = branch(NUMBER, 'top', from, 0.22, Math.min(f.w * 0.42, f.h * 0.9), reader(f, f.w * 0.15));
    branchFrame = f;
  }
  return branchInk;
};
form(
  'plants',
  'branch',
  (f) => f.h * 0.006,
  200,
  (f) => branchNow(f).wood,
  {
    depth: 3,
    material: { colour: hex('#221f1a'), lit: 0.4 },
  },
);
form(
  'plants',
  'leaves',
  (f) => f.h * 0.006,
  260,
  (f) => branchNow(f).leaves,
  {
    depth: 3,
    material: { colour: hex('#2c4023'), translucency: 1, lit: 0.6 },
  },
);

// Grasses and plumes, near and far.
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
  // the frame: tall plumes at the right edge, backlit by the low sun, and dark near grass at the bottom corners
  { x: 0.93, y: 1.02, size: 0.62, depth: 2.2, kind: 'plume', colour: '#b9a679' },
  { x: 0.87, y: 1.03, size: 0.5, depth: 2.1, kind: 'plume', colour: '#a99a74' },
  { x: 0.97, y: 1.03, size: 0.44, depth: 2.3, kind: 'plume', colour: '#a99a74' },
  { x: 0.92, y: 1.05, size: 0.36, depth: 2.4, kind: 'grass', n: 22, colour: '#26361f' },
  { x: -0.02, y: 1.05, size: 0.34, depth: 2.5, kind: 'grass', n: 22, colour: '#233320' },
  { x: 0.12, y: 1.02, size: 0.22, depth: 1.6, kind: 'grass', n: 14, colour: '#2f4428' },
  // the meadow along the bank, round the person
  { x: 0.2, y: 0.87, size: 0.1, depth: -0.12, kind: 'grass', n: 9, colour: '#566f49' },
  { x: 0.5, y: 0.865, size: 0.11, depth: -0.15, kind: 'grass', n: 10, colour: '#4f6a43' },
  { x: 0.58, y: 0.87, size: 0.12, depth: -0.08, kind: 'plume', colour: '#b3a47c' },
  { x: 0.66, y: 0.872, size: 0.09, depth: -0.12, kind: 'grass', n: 8, colour: '#566f49' },
  { x: 0.76, y: 0.868, size: 0.1, depth: -0.14, kind: 'grass', n: 9, colour: '#4f6a43' },
  { x: 0.29, y: 0.775, size: 0.035, depth: -1.6, kind: 'grass', n: 7, colour: '#6d8460' },
  { x: 0.62, y: 0.77, size: 0.03, depth: -1.6, kind: 'grass', n: 6, colour: '#6d8460' },
];
CLUMPS.forEach((c, i) => {
  form(
    'plants',
    `clump ${i}`,
    (f) => Math.max(1.5, c.size * f.h * 0.008),
    Math.round(140 + 900 * c.size),
    (f) => {
      // The meadow follows the bank. The framing clumps grow from below the bottom edge.
      const onBank = Math.abs(c.depth) < 0.5;
      const root: Point = [c.x * f.w, onBank ? bankTop(f, c.x * f.w) + f.h * 0.012 : c.y * f.h];
      const size = c.size * f.h;
      const wind = reader(f, root[0]);
      return c.kind === 'grass'
        ? grass(NUMBER, String(i), root, size, c.n ?? 12, wind)
        : plume(NUMBER, String(i), root, size, wind);
    },
    { depth: c.depth, material: { colour: hex(c.colour), translucency: c.kind === 'plume' ? 1 : 0.6 } },
  );
});

// ------------------------------------------------------------------ the ensō: each out-breath, an arc of it leaves the heart
const ARCS = 10;
const PER = 16;
const CYCLE = (ARCS + 2) * B.periodMs;
const ensoGeo = (f: Frame) => {
  // round the sun, wherever it is dragged (and where it was, when it is behind you)
  const c: Point = settings.sunBehindYou ? [f.w * 0.7, f.h * 0.42] : sunAt(f);
  const m = Math.min(f.w, f.h);
  const R = Math.max(m * 0.1, Math.min(m * 0.21, c[1] - f.h * 0.03)); // within the sky above it
  // begun at the lower left and drawn clockwise, as a brush lays one
  const a0 = Math.PI * 0.72;
  const sweep = Math.PI * 2 - 0.5;
  const places: Point[] = [];
  const masses: number[] = [];
  for (let i = 0; i < ARCS * PER; i++) {
    const u = (i + 0.5) / (ARCS * PER);
    const a = a0 + sweep * u;
    places.push([c[0] + R * Math.cos(a), c[1] + R * Math.sin(a)]);
    const w = 0.5 + 0.7 * Math.sin(Math.PI * Math.min(1, u * 1.05)) ** 0.7;
    masses.push((m * 0.0058 * w) ** 2);
  }
  return { places, masses };
};
form(
  'person',
  'enso',
  (f) => lay(f).U * 0.01,
  160,
  (f) => {
    const heart = chestAt(f);
    if (!settings.enso || !settings.breathing || !heart) return [];
    const g = ensoGeo(f);
    const tau = ((f.t % CYCLE) + CYCLE) % CYCLE;
    const c = B.count(tau);
    const out = B.exhale(tau);
    const still = { still: f.still };
    const laid: Drop[] = [];
    for (let i = 0; i < Math.min(ARCS, c) * PER; i++) {
      const p = g.places[i] as Point;
      laid.push(drop(p[0], p[1], g.masses[i] ?? 1, { warmth: 0.68 }));
    }
    let ds = laid;
    if (c < ARCS && out > 0) {
      // this breath's arc leaves the heart as the person breathes out
      const arc: Drop[] = [];
      const to: Point[] = [];
      for (let j = 0; j < PER; j++) {
        const i = c * PER + j;
        arc.push(drop(heart[0], heart[1], g.masses[i] ?? 1, { warmth: 0.8 }));
        to.push(g.places[i] as Point);
      }
      // each bead comes into view as it leaves the chest
      const moved = f.still
        ? arc.map((d, i) => ({ ...d, x: to[i]?.[0] ?? d.x, y: to[i]?.[1] ?? d.y }))
        : settle(arc, to, out, still, 0.55);
      const going: Drop[] = [];
      moved.forEach((d, j) => {
        const start = (0.55 * j) / (PER - 1);
        const k = smooth(start, start + 0.06, out);
        if (k > 0) going.push({ ...d, mass: d.mass * k });
      });
      ds = [...laid, ...going];
    }
    if (c === ARCS) ds = warm(ds, smooth(0, 0.4, B.phase(tau)));
    if (c === ARCS + 1) {
      // The gathering finishes inside the chest before the cycle starts over.
      ds = gather(warm(ds, 1 - out), heart, out, still, 0.4).map((d) => ({
        ...d,
        weight: d.weight * (1 - smooth(0.9, 1, out)),
      }));
    }
    return ds;
  },
  { depth: 0.25, material: { glow: 0.55, lit: 0.55 } },
);
s.add({
  at: () => ({ box: settings.sunBehindYou ? [0.7, 0.42] : settings.sun }),
  depth: 0,
  light: (f) => {
    if (!settings.enso || !settings.breathing || !chestAt(f)) return { radius: 0, strength: 0 };
    const tau = ((f.t % CYCLE) + CYCLE) % CYCLE;
    const c = B.count(tau);
    const k = c === ARCS ? smooth(0, 0.4, B.phase(tau)) : c === ARCS + 1 ? 1 - B.exhale(tau) : 0;
    return { radius: lay(f).U * 0.8 * (0.6 + 0.4 * k), strength: 0.45 * k };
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
  // at night the haze is darker than the hills, so the ink's colour rule does not rim each band in light
  const dark = 1 - 0.45 * k.stars;
  const haze: [number, number, number] = [
    (hz[0] + (255 - hz[0]) * white) * dark,
    (hz[1] + (255 - hz[1]) * white) * dark,
    (hz[2] + (255 - hz[2]) * white) * dark,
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
  /** the scene's clock, ms: it stands still while paused */
  now: clock,
  scene: s,
  settings,
  setPlaying,
  restyle,
  /** stop the clock at a time (a still picture, for a check or a link) */
  hold(t: number): void {
    held = t;
    settings.playing = false;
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
