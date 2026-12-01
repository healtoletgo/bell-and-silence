// The real night sky (src/studio/scenes/bright-stars.ts: every star to magnitude 4.5): the stars as
// they are tonight where you are. The place is guessed from the device's time zone (its longitude
// from the offset, about 40° north or 35° south by its region: nothing is asked or sent); the time
// is now, or tonight at ten when it is day, so the sky is the season's. Each star is as bright and
// of the colour it is, in a layer by its distance; the layers drift slowly against each other, the
// near ones most (parallax), and the sky turns as the night does.
import { BRIGHT_STARS } from './bright-stars.ts';

/** Where the sky is seen from, degrees: latitude (north +), longitude (east +). */
export interface Place {
  lat: number;
  lon: number;
}
/** Time zones of the southern hemisphere (the rest are taken as northern). */
const SOUTH =
  /^(Australia|Antarctica)\/|^Pacific\/(Auckland|Chatham|Fiji|Noumea|Tongatapu|Port_Moresby)|^America\/(Argentina\/|Santiago|Sao_Paulo|Montevideo|Asuncion|Lima|La_Paz|Punta_Arenas)|^Africa\/(Johannesburg|Maputo|Harare|Lusaka|Windhoek|Gaborone|Maseru|Mbabane|Blantyre|Lubumbashi)|^Indian\/(Mauritius|Reunion|Antananarivo)|^Atlantic\/Stanley/;
/** The place a time zone suggests: its offset (minutes east of UTC) gives the longitude, its region the hemisphere. */
export function placeOf(zone: string, offsetMinutes: number): Place {
  return { lat: SOUTH.test(zone) ? -35 : 40, lon: offsetMinutes / 4 };
}
const HERE: Place = (() => {
  try {
    return placeOf(Intl.DateTimeFormat().resolvedOptions().timeZone, -new Date().getTimezoneOffset());
  } catch {
    // quiet: no time zone to read (a bare runtime); the sky is then a mid-northern one
    return { lat: 40, lon: 0 };
  }
})();

/** The moment the sky shows: now if it is night, else tonight at ten (the season's evening sky). */
export function skyTime(now: Date): Date {
  const h = now.getHours();
  if (h >= 19 || h < 5) return now;
  const t = new Date(now);
  t.setHours(22, 0, 0, 0);
  return t;
}
const RAD = Math.PI / 180;
/** Local sidereal time, degrees: which right ascension is overhead now, here. */
export function siderealDeg(t: Date, lon: number): number {
  const days = t.getTime() / 86400000 + 2440587.5 - 2451545;
  return (((280.46061837 + 360.98564736629 * days + lon) % 360) + 360) % 360;
}

/** How a sky is seen: from the ground looking toward the equator (above the horizon), or from space, overhead. */
export type View = 'ground' | 'space';
/** How much of the sky the longer side of the frame shows, in degrees. */
const FIELD: Record<View, number> = { ground: 110, space: 95 };
/** From the ground: the view's middle, this high above the horizon. */
const GROUND_ALT = 30;

/** The stereographic view of (lon, lat) about (lon0, lat0), all degrees; x grows with lon (−1 flips it). */
function stereo(lon: number, lat: number, lon0: number, lat0: number, flip: 1 | -1): { x: number; y: number } {
  const l = (lon - lon0) * RAD;
  const p = lat * RAD;
  const p0 = lat0 * RAD;
  const k = 2 / (1 + Math.sin(p0) * Math.sin(p) + Math.cos(p0) * Math.cos(p) * Math.cos(l));
  return {
    x: flip * k * Math.cos(p) * Math.sin(l),
    y: k * (Math.cos(p0) * Math.sin(p) - Math.sin(p0) * Math.cos(p) * Math.cos(l)),
  };
}
/** Half the longer side, in the view's own units. */
const halfOf = (v: View): number => 2 * Math.tan((FIELD[v] / 4) * RAD);

/** A point on the sky as seen from here: its height above the horizon and its bearing (from north, east +), degrees. */
function horizontal(ra: number, dec: number, lst: number, lat: number): { alt: number; az: number } {
  const H = (lst - ra) * RAD;
  const d = dec * RAD;
  const f = lat * RAD;
  return {
    alt: Math.asin(Math.sin(f) * Math.sin(d) + Math.cos(f) * Math.cos(d) * Math.cos(H)) / RAD,
    az:
      Math.atan2(-Math.sin(H) * Math.cos(d), Math.cos(f) * Math.sin(d) - Math.sin(f) * Math.cos(d) * Math.cos(H)) / RAD,
  };
}
/** A light-weighted mean direction, degrees: the way most of the light lies. */
function meanAngle(points: readonly { deg: number; w: number }[]): number {
  let x = 0;
  let y = 0;
  for (const p of points) {
    x += p.w * Math.cos(p.deg * RAD);
    y += p.w * Math.sin(p.deg * RAD);
  }
  return Math.atan2(y, x) / RAD;
}
/** Where a sky is drawn from, for one moment and place: the clock, and where the view looks. */
interface Frame {
  lst: number;
  lat: number;
  /** from the ground: the bearing the view faces */
  az0: number;
  /** from space: the point overhead the view is centred on */
  centre: { ra: number; dec: number };
  /** from the ground: the horizon's height in the view */
  foot: number;
}
/**
 * Where the view looks: toward the brightest part of the sky that is up (each star weighed by its
 * light), so the night's best known stars are in it (Orion and Sirius on a winter evening, Scorpius
 * in summer). Chosen once a night, so the sky then turns through the view as the night does.
 */
const aims = new Map<string, { az0: number; centre: { ra: number; dec: number } }>();
function aimOf(t: Date, at: Place): { az0: number; centre: { ra: number; dec: number } } {
  const key = `${t.toDateString()} ${at.lat} ${at.lon}`;
  const known = aims.get(key);
  if (known) return known;
  const lst = siderealDeg(t, at.lon);
  const up = BRIGHT_STARS.map(([, ra, dec, mag]) => ({
    ra,
    dec,
    w: 10 ** (-0.4 * mag),
    ...horizontal(ra, dec, lst, at.lat),
  })).filter((s) => s.alt > 15);
  const aim = {
    az0: meanAngle(up.map((s) => ({ deg: s.az, w: s.w }))),
    centre: {
      ra: meanAngle(up.map((s) => ({ deg: s.ra, w: s.w }))),
      dec: up.reduce((a, s) => a + s.dec * s.w, 0) / (up.reduce((a, s) => a + s.w, 0) || 1),
    },
  };
  aims.set(key, aim);
  return aim;
}
function frameOf(t: Date, at: Place): Frame {
  const { az0, centre } = aimOf(t, at);
  return { lst: siderealDeg(t, at.lon), lat: at.lat, az0, centre, foot: stereo(az0, 0, az0, GROUND_ALT, 1).y };
}
/** A star placed in a view: x, y in units of half the longer side (y up), or null when it is below the horizon. */
function placeIn(ra: number, dec: number, view: View, f: Frame): { x: number; y: number } | null {
  const k = halfOf(view);
  if (view === 'space') {
    const p = stereo(ra, dec, f.centre.ra, f.centre.dec, -1);
    return { x: p.x / k, y: p.y / k };
  }
  const { alt, az } = horizontal(ra, dec, f.lst, f.lat);
  if (alt < 0) return null;
  const p = stereo(az, alt, f.az0, GROUND_ALT, 1);
  // the horizon below the middle sits at the foot of the sky
  return { x: p.x / k, y: (p.y - f.foot) / k };
}
/** One star placed in a view at a moment, seen from a place (for the checks; a sky places all its stars at once). */
export const place = (
  ra: number,
  dec: number,
  view: View,
  t: Date,
  at: Place = HERE,
): { x: number; y: number } | null => placeIn(ra, dec, view, frameOf(t, at));

/** The layers, nearest first: up to how far (light years) each holds, and how far it drifts (a share of the shorter side). */
const LAYERS: readonly { upTo: number; drift: number }[] = [
  { upTo: 60, drift: 0.05 },
  { upTo: 250, drift: 0.03 },
  { upTo: 800, drift: 0.016 },
  { upTo: Infinity, drift: 0.006 },
];

type RGB3 = readonly [number, number, number];
/** Colour (B−V) to RGB, from hot blue-white to cool red, softened toward white. */
const COLOURS: readonly (readonly [number, RGB3])[] = [
  [-0.3, [178, 200, 255]],
  [0.2, [244, 244, 255]],
  [0.8, [255, 236, 200]],
  [1.4, [255, 206, 150]],
  [1.9, [255, 170, 120]],
];
function colourOf(bv: number): RGB3 {
  let lo = COLOURS[0] as (typeof COLOURS)[number];
  for (const hi of COLOURS) {
    if (bv <= hi[0]) {
      const k = hi[0] === lo[0] ? 0 : (bv - lo[0]) / (hi[0] - lo[0]);
      const mixed = (c: 0 | 1 | 2): number => Math.round(lo[1][c] + (hi[1][c] - lo[1][c]) * k);
      return [mixed(0), mixed(1), mixed(2)];
    }
    lo = hi;
  }
  return lo[1];
}

/** Each star made ready once: where it is on the sky, its layer, size, brightness, colour, twinkle. */
const READY = BRIGHT_STARS.map(([, ra, dec, mag, bv, ly], i) => {
  const layer = LAYERS.findIndex((l) => ly <= l.upTo);
  const [r, g, b] = colourOf(bv);
  return {
    ra,
    dec,
    drift: LAYERS[layer]?.drift ?? 0,
    // the brightest a little larger, every star at least a point; the faint ones faint
    r: Math.max(0.6, 2.7 - 0.45 * mag),
    a: Math.min(1, Math.max(0.25, 1.05 - 0.17 * mag)),
    fill: `rgb(${r},${g},${b})`,
    ph: (i * 2.399) % 7,
  };
});
/** The sky placed for a view, made again every few seconds (it turns slowly), not every frame. */
const placed: Record<View, { at: number; stars: { x: number; y: number; st: (typeof READY)[number] }[] }> = {
  ground: { at: -1, stars: [] },
  space: { at: -1, stars: [] },
};
function skyFor(view: View): (typeof placed)[View]['stars'] {
  const now = Date.now();
  const c = placed[view];
  if (now - c.at > 5000) {
    const f = frameOf(skyTime(new Date(now)), HERE);
    c.at = now;
    c.stars = [];
    for (const st of READY) {
      const p = placeIn(st.ra, st.dec, view, f);
      if (p) c.stars.push({ ...p, st });
    }
  }
  return c.stars;
}

/** The chart, for a sky drawn elsewhere (the watch): tonight's sky from space, each star at rest, x and y in units of half the longer side (y up), its radius, brightness and colour. */
export const chart = (): { x: number; y: number; r: number; a: number; fill: string }[] =>
  skyFor('space')
    .filter((p) => Math.abs(p.x) <= 1.2 && Math.abs(p.y) <= 1.2)
    .map(({ x, y, st }) => ({
      x: +x.toFixed(4),
      y: +y.toFixed(4),
      r: +st.r.toFixed(2),
      a: +st.a.toFixed(2),
      fill: st.fill,
    }));

/** How far the view has drifted: across over the practice, and slowly about (`ms` 0, when still: only the practice's part). */
function driftAt(progress: number, ms: number): { x: number; y: number } {
  const t = ms / 1000;
  return { x: (progress - 0.5) * 2 + 0.35 * Math.sin(t / 97), y: 0.45 * Math.sin(t / 131 + 1) };
}

/** What the stars are drawn from: the frame's width, the moment and the practice. */
interface When {
  W: number;
  progress: number;
  now: number;
  still: boolean;
}
/** A star where it shows now, in a sky `h` high: x, y, and `low` (0 at the top of the sky, 1 at its foot). */
export interface Shown {
  x: number;
  y: number;
  low: number;
  r: number;
  a: number;
  fill: string;
  ph: number;
}
/** The stars shown, one buffer kept per view and written over each frame (read it within the frame). */
const shownBuf: Record<View, Shown[]> = { ground: [], space: [] };
/** Each star where it shows now, in a sky the frame's width and `h` high, seen as `view`: each layer drifted by its own share, the near most. */
export function starsAt(s: When, h: number, view: View): readonly Shown[] {
  const { W } = s;
  const half = Math.max(W, h) / 2;
  const short = Math.min(W, h);
  const d = driftAt(s.progress, s.still ? 0 : s.now);
  // in space the middle of the frame is the middle of the view; from the ground the horizon is the sky's foot
  const y0 = view === 'space' ? h / 2 : h;
  const out = shownBuf[view];
  let n = 0;
  for (const { x: px, y: py, st } of skyFor(view)) {
    const x = W / 2 + px * half + d.x * st.drift * short;
    const y = y0 - py * half + d.y * st.drift * short;
    if (x < -4 || y < -4 || x > W + 4 || y > h + 4) continue;
    const o = out[n] ?? { x: 0, y: 0, low: 0, r: 0, a: 0, fill: '', ph: 0 };
    out[n++] = o;
    o.x = x;
    o.y = y;
    o.low = Math.max(0, y / h);
    o.r = st.r;
    o.a = st.a;
    o.fill = st.fill;
    o.ph = st.ph;
  }
  out.length = n;
  return out;
}
/** Which sky, how high (the whole frame in space; above the horizon under a sky), how far out (0..1), and how much the low ones fade (the air near the horizon). */
export interface Sky {
  view: View;
  h?: number;
  out?: number;
  fade?: number;
}
/** The stars of a sky (see Sky). */
export function drawStars(g: CanvasRenderingContext2D, s: When & { H: number }, sky: Sky = { view: 'space' }): void {
  const { view, h = s.H, out = 1, fade = 0 } = sky;
  if (out <= 0.01) return;
  const a0 = g.globalAlpha;
  const ms = s.still ? 0 : s.now;
  for (const st of starsAt(s, h, view)) {
    const a = out * st.a * (1 - fade * st.low);
    g.globalAlpha = a0 * a * (0.85 + 0.15 * Math.sin(ms / 1300 + st.ph * 3));
    g.fillStyle = st.fill;
    g.beginPath();
    g.arc(st.x, st.y, st.r, 0, 7);
    g.fill();
    // the brightest have a soft halo
    if (st.r > 1.6) {
      g.globalAlpha = a0 * a * 0.16;
      g.beginPath();
      g.arc(st.x, st.y, st.r * 3, 0, 7);
      g.fill();
    }
  }
  g.globalAlpha = a0;
}
