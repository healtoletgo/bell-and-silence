// Earth: the planet's disc low in the frame against the deep (space.ts), broad land and water under
// slow clouds, a soft halo of air round it. A day passes over the practice: night, day, night. The breath
// swells the halo, a bell sends a ripple of light round the air.

import { ctx2d } from '../../dom.ts';
import { smooth } from '../../engine/math.ts';
import { ghostlyVeil } from '../../nebula/index.ts';
import { drawMoon } from '../moon.ts';
import { drawNebulae } from '../nebulae.ts';
import type { Signals } from '../scene.ts';
import { css, type RGB, rgb } from '../sky.ts';
import { halfBody, MOON_SILVER, seeded } from './circle.ts';
import { drawDeep } from './space.ts';

const AIR = rgb('#a9d4ff');
const SEA = [rgb('#3a7fb5'), rgb('#173d6b')] as const;
const NIGHT = rgb('#03040c');
/** A point on the globe: longitude and latitude in degrees. */
type LonLat = readonly [number, number];
/**
 * The continents, simplified: real outlines at a few dozen points each, abstract enough to stay
 * quiet, real enough to read as Earth. Drawn on the sphere (see `globe`), so they curve and
 * foreshorten toward the limb.
 */
const LAND: readonly { coast: readonly LonLat[]; colour: RGB }[] = [
  {
    // Africa
    colour: rgb('#a39566'),
    coast: [
      [-17, 21],
      [-16, 28],
      [-10, 35],
      [-5, 36],
      [10, 37],
      [11, 33],
      [20, 31],
      [32, 31],
      [34, 28],
      [39, 16],
      [43, 12],
      [51, 12],
      [42, -1],
      [40, -11],
      [35, -24],
      [27, -34],
      [20, -35],
      [17, -29],
      [12, -17],
      [13, -5],
      [9, 4],
      [-8, 4],
      [-17, 14],
    ],
  },
  {
    // Europe and Asia, Arabia and India with them
    colour: rgb('#6f9060'),
    coast: [
      [-9, 43],
      [-9, 39],
      [-6, 36],
      [3, 43],
      [12, 44],
      [18, 40],
      [24, 38],
      [28, 41],
      [36, 36],
      [35, 32],
      [39, 21],
      [43, 13],
      [52, 17],
      [57, 23],
      [56, 26],
      [50, 29],
      [57, 26],
      [62, 25],
      [67, 25],
      [73, 20],
      [78, 8],
      [81, 15],
      [88, 22],
      [92, 22],
      [98, 16],
      [100, 5],
      [104, 1],
      [105, 10],
      [109, 12],
      [108, 21],
      [117, 24],
      [122, 31],
      [121, 40],
      [127, 39],
      [129, 35],
      [130, 43],
      [141, 48],
      [140, 54],
      [155, 59],
      [163, 60],
      [180, 66],
      [180, 71],
      [140, 73],
      [113, 74],
      [100, 78],
      [80, 73],
      [68, 69],
      [58, 70],
      [44, 67],
      [32, 70],
      [20, 70],
      [14, 66],
      [5, 62],
      [5, 58],
      [10, 55],
      [8, 54],
      [-1, 50],
      [-5, 48],
      [-2, 46],
    ],
  },
  {
    // North America
    colour: rgb('#74935f'),
    coast: [
      [-168, 66],
      [-162, 60],
      [-153, 57],
      [-135, 58],
      [-125, 49],
      [-124, 40],
      [-117, 33],
      [-110, 23],
      [-105, 20],
      [-95, 16],
      [-88, 15],
      [-83, 9],
      [-78, 8],
      [-83, 15],
      [-87, 21],
      [-90, 21],
      [-97, 26],
      [-90, 29],
      [-82, 25],
      [-81, 31],
      [-76, 35],
      [-70, 42],
      [-66, 44],
      [-60, 46],
      [-56, 52],
      [-64, 60],
      [-78, 62],
      [-82, 55],
      [-94, 59],
      [-90, 68],
      [-110, 68],
      [-128, 70],
      [-141, 70],
      [-156, 71],
    ],
  },
  {
    // South America
    colour: rgb('#7d9a62'),
    coast: [
      [-80, 9],
      [-77, 4],
      [-81, -3],
      [-76, -15],
      [-70, -18],
      [-71, -30],
      [-74, -43],
      [-75, -52],
      [-68, -55],
      [-65, -47],
      [-58, -38],
      [-48, -26],
      [-41, -22],
      [-35, -8],
      [-50, 0],
      [-60, 8],
      [-72, 12],
    ],
  },
  {
    // Australia
    colour: rgb('#a8906a'),
    coast: [
      [114, -22],
      [122, -18],
      [130, -12],
      [137, -12],
      [142, -11],
      [146, -19],
      [153, -26],
      [151, -33],
      [147, -38],
      [140, -38],
      [135, -35],
      [129, -31],
      [115, -34],
    ],
  },
  {
    // Greenland, under its ice
    colour: rgb('#dfe6e8'),
    coast: [
      [-73, 78],
      [-58, 82],
      [-30, 83],
      [-20, 75],
      [-22, 70],
      [-43, 60],
      [-50, 64],
      [-55, 71],
    ],
  },
];
const RAD = Math.PI / 180;
/** A point on the unit sphere, in the view: x right, y down, z toward us (z < 0 is the far side). */
type V3 = { x: number; y: number; z: number };
/** The globe seen from over (`lon0`, `lat0`): where a longitude and latitude stand in the view. */
function globe(lon0: number, lat0: number): (p: LonLat) => V3 {
  const s0 = Math.sin(lat0 * RAD);
  const c0 = Math.cos(lat0 * RAD);
  return ([lon, lat]) => {
    const d = (lon - lon0) * RAD;
    const sl = Math.sin(lat * RAD);
    const cl = Math.cos(lat * RAD);
    return { x: cl * Math.sin(d), y: -(c0 * sl - s0 * cl * Math.cos(d)), z: s0 * sl + c0 * cl * Math.cos(d) };
  };
}
/** An outline with no edge longer than `most` degrees, so it bends with the sphere once drawn. */
function dense(coast: readonly LonLat[], most = 3): LonLat[] {
  const out: LonLat[] = [];
  coast.forEach((a, i) => {
    const b = coast[(i + 1) % coast.length] ?? a;
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])) / most));
    for (let k = 0; k < n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  });
  return out;
}
const COASTS = LAND.map((l) => dense(l.coast));
/** Trace a closed outline through points, smoothed (each corner rounded through its midpoints). */
function trace(g: CanvasRenderingContext2D, pts: readonly { x: number; y: number }[]): void {
  const n = pts.length;
  const mid = (a: { x: number; y: number }, b: { x: number; y: number }) => ({
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
  });
  const first = pts[0];
  const last = pts[n - 1];
  if (!first || !last) return;
  const m0 = mid(last, first);
  g.moveTo(m0.x, m0.y);
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % n];
    if (!p || !q) continue;
    g.quadraticCurveTo(p.x, p.y, (p.x + q.x) / 2, (p.y + q.y) / 2);
  }
  g.closePath();
}
/** A line through points: moved to the first, on to the rest. */
function polyline(g: CanvasRenderingContext2D, pts: readonly { x: number; y: number }[]): void {
  pts.forEach((p, i) => {
    if (i) g.lineTo(p.x, p.y);
    else g.moveTo(p.x, p.y);
  });
}
/**
 * The part of the disc where the light falls short: every point P of the near half of the sphere
 * with P·sun < c. Its edge is a circle on the sphere (a great circle when c is 0), so on the disc it
 * is part of an ellipse, closed along the limb on the dark side. Traced in unit coordinates.
 */
function shade(g: CanvasRenderingContext2D, sun: V3, c: number): void {
  // two directions across the sun's, to go round the circle
  const ref = Math.abs(sun.y) < 0.9 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 };
  const cross = (a: V3, b: V3): V3 => ({
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  });
  const norm = (a: V3): V3 => {
    const l = Math.hypot(a.x, a.y, a.z) || 1;
    return { x: a.x / l, y: a.y / l, z: a.z / l };
  };
  const u = norm(cross(sun, ref));
  const v = cross(sun, u);
  const r = Math.sqrt(Math.max(0, 1 - c * c));
  const N = 144;
  const ring = Array.from({ length: N }, (_, i) => {
    const t = (i / N) * 2 * Math.PI;
    return {
      x: c * sun.x + r * (Math.cos(t) * u.x + Math.sin(t) * v.x),
      y: c * sun.y + r * (Math.cos(t) * u.y + Math.sin(t) * v.y),
      z: c * sun.z + r * (Math.cos(t) * u.z + Math.sin(t) * v.z),
    };
  });
  const seen = ring.map((p) => p.z >= 0);
  const dark = (x: number, y: number): boolean => x * sun.x + y * sun.y < c;
  if (seen.every(Boolean)) {
    // the whole edge is on the near side: dark inside it, or dark all round it
    const darkWithin = -sun.z > 0 || (sun.z === 0 && c < 0);
    if (!darkWithin) g.arc(0, 0, 1, 0, 2 * Math.PI);
    polyline(g, ring);
    g.closePath();
    return;
  }
  if (!seen.some(Boolean)) {
    // the edge is all on the far side: the near half is all dark, or all lit
    if (sun.z < c) g.arc(0, 0, 1, 0, 2 * Math.PI);
    return;
  }
  // the near arc of the edge, from where it comes round the limb to where it goes back
  const start = seen.findIndex((on, i) => on && !seen[(i + N - 1) % N]);
  const arc: V3[] = [];
  for (let k = 0; k < N && seen[(start + k) % N]; k++) {
    const p = ring[(start + k) % N];
    if (p) arc.push(p);
  }
  const first = arc[0];
  const last = arc[arc.length - 1];
  if (!first || !last) return;
  polyline(g, arc);
  // back along the limb, the dark way round
  const a1 = Math.atan2(last.y, last.x);
  const a0 = Math.atan2(first.y, first.x);
  let sweep = a0 - a1;
  while (sweep <= 0) sweep += 2 * Math.PI;
  const mid = a1 + sweep / 2;
  const ccw = !dark(Math.cos(mid), Math.sin(mid));
  g.arc(0, 0, 1, a1, a0, ccw);
  g.closePath();
}

/** The same clouds every time: where along their drift, how high on the disc, size, flatness, speed. */
const CLOUDS = (() => {
  const next = seeded(31);
  // each a few puffs around a centre, so it is a cloud bank, not a disc; drifting east at its own pace
  return Array.from({ length: 24 }, () => {
    const lon = next() * 360 - 180;
    const lat = -40 + next() * 105;
    const size = 8 + next() * 12;
    return {
      speed: 0.25 + next() * 0.35,
      puffs: Array.from({ length: 3 + Math.floor(next() * 4) }, () => ({
        lon: lon + (next() - 0.5) * size * 2.2,
        lat: lat + (next() - 0.5) * size * 0.8,
        r: size * (0.45 + next() * 0.5),
      })),
    };
  });
})();
/** Inside an outline of longitudes and latitudes (even-odd, flat in degrees: near enough for land). */
function inside(coast: readonly LonLat[], [x, y]: LonLat): boolean {
  let hit = false;
  for (let i = 0, k = coast.length - 1; i < coast.length; k = i++) {
    const a = coast[i];
    const b = coast[k];
    if (!a || !b) continue;
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) hit = !hit;
  }
  return hit;
}
/**
 * City lights: towns gathered round a few places on each land (not Greenland), from a fixed seed.
 * Each is where it is, how bright, and its phase (they flicker a very little).
 */
const CITIES = (() => {
  const next = seeded(59);
  const out: { at: LonLat; bright: number; ph: number }[] = [];
  LAND.forEach((l, i) => {
    if (i === LAND.length - 1) return;
    const lons = l.coast.map((p) => p[0]);
    const lats = l.coast.map((p) => p[1]);
    const box = [Math.min(...lons), Math.max(...lons), Math.min(...lats), Math.max(...lats)] as const;
    const centres: LonLat[] = [];
    for (let tries = 0; centres.length < 9 && tries < 400; tries++) {
      const c: LonLat = [box[0] + next() * (box[1] - box[0]), box[2] + next() * (box[3] - box[2])];
      if (inside(l.coast, c)) centres.push(c);
    }
    for (const c of centres) {
      const n = 6 + Math.floor(next() * 14);
      for (let k = 0; k < n; k++) {
        const spread = 1 + next() * 5;
        const at: LonLat = [c[0] + (next() - 0.5) * spread * 2, c[1] + (next() - 0.5) * spread];
        if (inside(l.coast, at)) out.push({ at, bright: 0.35 + next() * 0.65, ph: next() * 6.283 });
      }
    }
  });
  return out;
})();
/** Where on the limb the light stands (the day side, right of the top): bells ripple out from here. */
const LIT = -Math.PI / 2 + 0.6;

/**
 * The sun, far off: seen where its direction points, drawn before the planet so the planet hides it
 * when it is behind. It comes out from behind one limb (its glow round the edge first), swings out
 * and round behind us (fading as it leaves the frame), and comes back to set behind the other.
 */
function drawTheSun(g: CanvasRenderingContext2D, s: Signals, sun: V3, cx: number, cy: number, R: number): void {
  // in front of us when it is beyond the planet (z < 0); behind us, it is not seen
  const seen = smooth(0.35, -0.1, sun.z);
  if (seen <= 0.001) return;
  const far = Math.max(s.W, s.H) * 0.62;
  const x = cx + sun.x * far;
  const y = cy + sun.y * far - R * 0.15;
  const a0 = g.globalAlpha;
  const r = Math.max(6, R * 0.05);
  const glow = g.createRadialGradient(x, y, r * 0.6, x, y, r * 9);
  glow.addColorStop(0, `rgba(255, 238, 200, ${0.55 * seen})`);
  glow.addColorStop(0.25, `rgba(255, 220, 170, ${0.16 * seen})`);
  glow.addColorStop(1, 'rgba(255, 220, 170, 0)');
  g.fillStyle = glow;
  g.fillRect(x - r * 9, y - r * 9, r * 18, r * 18);
  g.globalAlpha = a0 * seen;
  g.fillStyle = '#fff8ea';
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  g.fill();
  g.globalAlpha = a0;
}

/** The moon, far off, where its direction points (as the sun is drawn), in its phase. */
function drawTheMoon(g: CanvasRenderingContext2D, s: Signals, moon: V3, cx: number, cy: number, R: number): void {
  const seen = smooth(0.35, -0.1, moon.z);
  if (seen <= 0.001) return;
  const far = Math.max(s.W, s.H) * 0.62;
  const x = cx + moon.x * far;
  const y = cy + moon.y * far - R * 0.15;
  const r = Math.max(9, R * 0.07);
  const glow = g.createRadialGradient(x, y, r, x, y, r * 6);
  glow.addColorStop(0, css(MOON_SILVER, 0.14 * seen));
  glow.addColorStop(1, css(MOON_SILVER, 0));
  g.fillStyle = glow;
  g.fillRect(x - r * 6, y - r * 6, r * 12, r * 12);
  drawMoon(g, x, y, r, s.moon, seen);
}

/** Far behind the planet, a faint veil of gas, so the planet stays what is looked at. */
const VEIL = (() => {
  const v = ghostlyVeil(3);
  return {
    ...v,
    place: { ...v.place, x: 0.5, y: 0.26, size: 0.62, aspect: 2.4, angle: -0.12 },
    colour: { ...v.colour, glow: 0.32 },
    motion: { ...v.motion, breathing: 0.3 },
  };
})();

/** One soft white puff, drawn once: every cloud is it, sized, flattened and faded as it is drawn. */
let puffDrawn: HTMLCanvasElement | null = null;
const PUFF = 128;
function puffPicture(): HTMLCanvasElement {
  if (puffDrawn) return puffDrawn;
  const c = document.createElement('canvas');
  c.width = c.height = PUFF * 2;
  const g = ctx2d(c);
  const cloud = g.createRadialGradient(PUFF, PUFF, 0, PUFF, PUFF, PUFF);
  cloud.addColorStop(0, 'rgba(255, 255, 255, 1)');
  cloud.addColorStop(1, 'rgba(255, 255, 255, 0)');
  g.fillStyle = cloud;
  g.fillRect(0, 0, PUFF * 2, PUFF * 2);
  puffDrawn = c;
  return c;
}

/** A town's lamp, a plain disc drawn once: stamping it is far cheaper than a path for each light. */
let lampDrawn: HTMLCanvasElement | null = null;
function lampPicture(): HTMLCanvasElement {
  if (lampDrawn) return lampDrawn;
  const c = document.createElement('canvas');
  c.width = c.height = 16;
  const g = ctx2d(c);
  g.fillStyle = '#ffd68a';
  g.beginPath();
  g.arc(8, 8, 8, 0, 7);
  g.fill();
  lampDrawn = c;
  return c;
}

const LAYERS = 40;
/**
 * The planet's night, drawn on a canvas of its own and kept: forty soft layers, drawn again once
 * its edge has moved half a pixel of the screen (it goes round once in a whole practice). `size` is the
 * planet's radius in pixels of the screen.
 */
let shadow: { canvas: HTMLCanvasElement; g: CanvasRenderingContext2D; sun: V3; size: number } | null = null;
function shadowPicture(sun: V3, size: number): HTMLCanvasElement {
  const px = Math.ceil(size) + 1;
  if (shadow && shadow.size === size) {
    const far = Math.hypot(sun.x - shadow.sun.x, sun.y - shadow.sun.y, sun.z - shadow.sun.z) * size;
    if (far < 0.5) return shadow.canvas;
  }
  if (!shadow) {
    const canvas = document.createElement('canvas');
    shadow = { canvas, g: ctx2d(canvas), sun, size };
  }
  shadow.sun = sun;
  shadow.size = size;
  const { canvas, g } = shadow;
  if (canvas.width !== px * 2) canvas.width = canvas.height = px * 2;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, px * 2, px * 2);
  g.setTransform(size, 0, 0, size, px, px);
  // each layer's opacity, so that all of them together are as dark as night (0.88)
  g.fillStyle = css(NIGHT, 1 - (1 - 0.88) ** (1 / LAYERS));
  for (let k = 0; k < LAYERS; k++) {
    g.beginPath();
    shade(g, sun, 0.14 - (0.4 * k) / (LAYERS - 1));
    g.fill('evenodd');
  }
  return canvas;
}

/** All that the planet's own picture depends on; `size` is its radius in pixels of the screen. */
interface Face {
  lon: number;
  sun: V3;
  q: number;
  seconds: number;
  size: number;
}
/** How far apart two faces are at the most, in pixels of the screen: the land's turn, the clouds' drift, the sun's way. */
function apart(a: Face, b: Face): number {
  const turned = Math.abs(a.lon - b.lon) + Math.abs(a.seconds - b.seconds) * CLOUD_SPEED;
  const sun = Math.hypot(a.sun.x - b.sun.x, a.sun.y - b.sun.y, a.sun.z - b.sun.z);
  return Math.max(turned * RAD, sun) * a.size;
}
const CLOUD_SPEED = Math.max(...CLOUDS.map((c) => Math.abs(c.speed)));
/**
 * The planet (sea, land, clouds, the air at its limb, its night), on a canvas of its own and kept:
 * everything on it moves a few pixels a second, so it is painted again once something has moved half
 * a pixel, not on every frame.
 */
let kept: { g: CanvasRenderingContext2D; face: Face } | null = null;
function planetPicture(face: Face): HTMLCanvasElement {
  if (kept && kept.face.size === face.size && apart(face, kept.face) < 0.5) return kept.g.canvas;
  kept ??= { g: ctx2d(document.createElement('canvas')), face };
  kept.face = face;
  const { g } = kept;
  // room for the ring of light just outside its limb
  const side = Math.ceil(face.size * 1.02 + 2) * 2;
  if (g.canvas.width !== side) g.canvas.width = g.canvas.height = side;
  g.clearRect(0, 0, side, side);
  paintPlanet(g, face, side / 2);
  return g.canvas;
}
function paintPlanet(g: CanvasRenderingContext2D, { lon, sun, q, seconds, size: R }: Face, centre: number): void {
  const cx = centre;
  const cy = centre;
  const at = globe(lon, 18);
  g.save();
  g.beginPath();
  g.arc(cx, cy, R, 0, 7);
  g.clip();
  const sea = g.createRadialGradient(cx + R * 0.25, cy - R * 0.45, 0, cx, cy, R);
  sea.addColorStop(0, css(SEA[0]));
  sea.addColorStop(1, css(SEA[1]));
  g.fillStyle = sea;
  g.fillRect(cx - R, cy - R, R * 2, R * 2);
  // the sun's own light on the sea: a glint where the water faces halfway between the sun and us
  const half = { x: sun.x, y: sun.y, z: sun.z + 1 };
  const hl = Math.hypot(half.x, half.y, half.z);
  if (hl > 0.05 && half.z / hl > 0.05) {
    const nx = half.x / hl;
    const ny = half.y / hl;
    const nz = half.z / hl;
    const gx = cx + nx * R;
    const gy = cy + ny * R;
    const gr = R * (0.1 + 0.16 * nz);
    const glint = g.createRadialGradient(gx, gy, 0, gx, gy, gr);
    const strong = 0.55 * smooth(0.05, 0.5, nz);
    glint.addColorStop(0, `rgba(255, 250, 235, ${strong})`);
    glint.addColorStop(0.35, `rgba(255, 244, 220, ${strong * 0.35})`);
    glint.addColorStop(1, 'rgba(255, 244, 220, 0)');
    g.save();
    g.translate(gx, gy);
    // flattened along the way to the limb, as everything on the sphere is
    g.rotate(Math.atan2(ny, nx));
    g.scale(Math.max(0.2, nz), 1);
    g.translate(-gx, -gy);
    g.fillStyle = glint;
    g.fillRect(gx - gr, gy - gr, gr * 2, gr * 2);
    g.restore();
  }
  LAND.forEach((l, i) => {
    // a point on the far side is drawn on the limb, where the land goes round out of sight
    const pts = (COASTS[i] ?? []).map((ll) => {
      const p = at(ll);
      if (p.z >= 0) return { x: cx + p.x * R, y: cy + p.y * R };
      const k = 1 / (Math.hypot(p.x, p.y) || 1);
      return { x: cx + p.x * k * R, y: cy + p.y * k * R };
    });
    g.fillStyle = css(l.colour, 0.92);
    g.beginPath();
    trace(g, pts);
    g.fill();
  });
  // clouds: banks of soft puffs on the sphere, drifting east at their own paces, foreshortened
  // toward the limb (flattened along the way to it) and gone round the far side
  for (const c of CLOUDS) {
    const drift = seconds * c.speed;
    for (const p of c.puffs) {
      const puff = at([p.lon + drift, p.lat]);
      if (puff.z <= 0.02) continue;
      const rr = p.r * RAD * R;
      const fade = Math.min(1, puff.z * 4);
      g.save();
      g.translate(cx + puff.x * R, cy + puff.y * R);
      g.rotate(Math.atan2(puff.y, puff.x));
      g.scale(puff.z, 1);
      g.globalAlpha = 0.5 * fade;
      g.drawImage(puffPicture(), -rr, -rr, rr * 2, rr * 2);
      g.restore();
    }
  }
  // the air seen edge-on: light gathering toward the limb
  const rim = g.createRadialGradient(cx, cy, R * 0.78, cx, cy, R);
  rim.addColorStop(0, css(AIR, 0));
  rim.addColorStop(1, css(AIR, 0.38));
  g.fillStyle = rim;
  g.fillRect(cx - R, cy - R, R * 2, R * 2);
  // the planet's day: night about midnight (the sun behind it), and day comes round across the
  // face about noon. The shadow's edge is a great circle on the sphere (an
  // ellipse's arc on the disc); twilight is a soft band either side of it, in layers
  const dusk = shadowPicture(sun, R);
  g.drawImage(dusk, cx - dusk.width / 2, cy - dusk.height / 2);
  g.save();
  g.translate(cx, cy);
  g.scale(R, R);
  // about midnight, the last of the twilight on the limb goes too: wholly night
  const whole = Math.max(smooth(0.1, 0, q), smooth(0.9, 1, q));
  if (whole > 0.001) {
    g.globalAlpha = whole * 0.88;
    g.fillStyle = css(NIGHT);
    g.beginPath();
    g.arc(0, 0, 1.01, 0, 7);
    g.fill();
    g.globalAlpha = 1;
  }
  g.restore();
  g.restore();

  // the sun just behind the planet: its light comes round through the air, a thin bright ring at
  // the limb, strongest on the side the sun stands
  const behind = smooth(-0.55, -0.95, sun.z);
  if (behind > 0.001) {
    const toward = Math.atan2(sun.y, sun.x);
    const lean = Math.hypot(sun.x, sun.y);
    // one stroke whose brightness changes round it (strokes end to end would show their joins)
    const round = g.createConicGradient(toward, cx, cy);
    for (let k = 0; k <= 24; k++) {
      // the side facing the sun's direction is brightest; with the sun dead behind, all round
      const face = 1 - lean + lean * (0.5 + 0.5 * Math.cos((k / 24) * 2 * Math.PI)) ** 2;
      round.addColorStop(k / 24, `rgba(255, 228, 190, ${0.5 * behind * face})`);
    }
    g.strokeStyle = round;
    g.lineWidth = R * 0.018;
    g.beginPath();
    g.arc(cx, cy, R * 1.004, 0, 2 * Math.PI);
    g.stroke();
  }
}

export function drawEarth(g: CanvasRenderingContext2D, s: Signals): void {
  const { W, H } = s;
  const a0 = g.globalAlpha;
  const e = s.breath.expansion;
  drawDeep(g, s);
  // without WebGL2 there is no veil: the deep alone
  drawNebulae(g, [VEIL], s);
  const cx = W / 2;
  const cy = H * 0.82;
  const R = Math.min(W * 0.46, H * 0.46);
  // the planet's own day (0 midnight, ½ noon), once round over the practice. By Day it begins and
  // ends in night with noon between; by Night it begins and ends in full day with midnight between
  const night = halfBody(s) === 'moon';
  const along = s.progress;
  const q = (along + (night ? 0.5 : 0)) % 1;
  // where the sun is, seen from here (x right, y down, z toward us): behind the planet at midnight
  const turn = (-180 + 360 * q) * RAD;
  // a little above at noon and level at midnight, so night is whole about midnight
  const tilt = 0.3 * Math.sin(Math.PI * q);
  const sun: V3 = { x: Math.sin(turn) * Math.cos(tilt), y: -Math.sin(tilt), z: Math.cos(turn) * Math.cos(tilt) };
  if (!night) drawTheSun(g, s, sun, cx, cy, R);
  // by Night the moon goes once round the planet on its night side, opposite the sun: beyond the
  // planet (and above it, its orbit tilted) at the start and the end, behind us at midnight
  else {
    const a = 2 * Math.PI * along;
    const m = { x: Math.sin(a), y: -0.5 * Math.cos(a), z: -Math.cos(a) };
    const n = Math.hypot(m.x, m.y, m.z);
    drawTheMoon(g, s, { x: m.x / n, y: m.y / n, z: m.z / n }, cx, cy, R);
  }

  // the air: a halo whose reach and brightness swell with the breath (and a little with the sound),
  // dimming as night comes
  const reach = R * (1.1 + 0.09 * e);
  // how much of the face is in day: none at the ends, all at the middle
  const daylight = 0.5 - 0.5 * Math.cos(2 * Math.PI * q);
  const bright = (0.32 + 0.26 * e + 0.15 * s.level * s.level) * (0.45 + 0.55 * daylight);
  const halo = g.createRadialGradient(cx, cy, R * 0.96, cx, cy, reach);
  halo.addColorStop(0, css(AIR, Math.min(1, bright)));
  halo.addColorStop(1, css(AIR, 0));
  g.fillStyle = halo;
  g.fillRect(cx - reach, cy - reach, reach * 2, reach * 2);

  // the land turns slowly under us with the practice, seen from a little north of the equator
  const lon = -15 + 55 * s.progress;
  const at = globe(lon, 18);
  // the planet itself, from its kept picture
  const scale = g.getTransform().a || 1;
  const planet = planetPicture({ lon, sun, q, seconds: s.still ? 0 : s.now / 1000, size: R * scale });
  const wide = planet.width / scale;
  g.drawImage(planet, cx - wide / 2, cy - wide / 2, wide, wide);
  // city lights: where the land has gone into night, the towns come on (warm, a little glow,
  // a very slight flicker), fading in through dusk
  const ms = s.still ? 0 : s.now;
  const lamp = lampPicture();
  const dot = (x: number, y: number, r: number): void => g.drawImage(lamp, x - r, y - r, r * 2, r * 2);
  for (const city of CITIES) {
    const place = at(city.at);
    if (place.z <= 0.05) continue;
    const unlit = smooth(0.02, -0.2, place.x * sun.x + place.y * sun.y + place.z * sun.z);
    if (unlit <= 0.01) continue;
    const a = unlit * city.bright * (0.85 + 0.15 * Math.sin(ms / 900 + city.ph)) * Math.min(1, place.z * 3);
    g.globalAlpha = a0 * a * 0.25;
    dot(cx + place.x * R, cy + place.y * R, 2.6);
    g.globalAlpha = a0 * a;
    dot(cx + place.x * R, cy + place.y * R, 0.9);
  }
  g.globalAlpha = a0;

  // a bell: a ripple of light running round the air, both ways from where the light stands
  if (!s.still) {
    g.strokeStyle = css(AIR);
    g.lineWidth = 2;
    g.lineCap = 'round';
    for (const t of s.strikes) {
      const k = (s.now - t) / 5200;
      for (const off of [0, 0.14, 0.28]) {
        const kk = k - off;
        if (kk <= 0 || kk >= 1) continue;
        g.globalAlpha = a0 * (1 - kk) * 0.6 * Math.min(1, kk * 12);
        for (const side of [-1, 1]) {
          const a = LIT + side * kk * Math.PI;
          g.beginPath();
          g.arc(cx, cy, R * (1.015 + 0.02 * kk), a - 0.16, a + 0.16);
          g.stroke();
        }
      }
    }
  }
  g.globalAlpha = a0;
}
