// The stars of the deep, as they are: the winter sky around Orion (Orion, Taurus with the Hyades
// and the Pleiades, Gemini, the two Dogs, Auriga, Perseus, Lepus), the brightest only (to
// magnitude 4.5). Each where it is (J2000), as bright and of the colour it is, and as far as it is:
// the stars lie in layers by their distance, and the layers drift slowly against each other, the
// near ones most (parallax), so the sky has depth and the constellations stay themselves.

/** A star: its name, right ascension (hours), declination (degrees), magnitude, distance (light years), colour (B−V). */
type Star = readonly [name: string, ra: number, dec: number, mag: number, ly: number, bv: number];

export const STARS: readonly Star[] = [
  // Orion
  ['Betelgeuse', 5.919, 7.407, 0.5, 548, 1.85],
  ['Rigel', 5.242, -8.202, 0.13, 863, -0.03],
  ['Bellatrix', 5.419, 6.35, 1.64, 250, -0.22],
  ['Mintaka', 5.533, -0.299, 2.23, 1200, -0.22],
  ['Alnilam', 5.604, -1.202, 1.69, 2000, -0.18],
  ['Alnitak', 5.679, -1.943, 1.77, 1260, -0.21],
  ['Saiph', 5.796, -9.67, 2.07, 650, -0.17],
  ['Meissa', 5.586, 9.934, 3.39, 1100, -0.16],
  ['Hatysa', 5.591, -5.91, 2.77, 1300, -0.24],
  ['Tabit', 4.831, 6.961, 3.19, 26, 0.45],
  ['π4 Ori', 4.853, 5.605, 3.69, 1000, -0.17],
  ['π5 Ori', 4.904, 2.441, 3.72, 1300, -0.18],
  ['π2 Ori', 4.844, 8.9, 4.35, 194, 0.01],
  ['μ Ori', 6.04, 9.648, 4.12, 150, 0.16],
  ['ξ Ori', 6.199, 14.209, 4.45, 630, -0.18],
  ['ν Ori', 6.126, 14.768, 4.42, 520, -0.17],
  ['χ1 Ori', 5.906, 20.276, 4.39, 28, 0.59],
  ['η Ori', 5.408, -2.397, 3.36, 900, -0.17],
  ['τ Ori', 5.293, -6.844, 3.59, 550, -0.11],
  ['σ Ori', 5.646, -2.6, 3.8, 1260, -0.24],
  // Taurus: Aldebaran, the Hyades, the Pleiades
  ['Aldebaran', 4.599, 16.509, 0.85, 65, 1.54],
  ['Elnath', 5.438, 28.608, 1.65, 134, -0.13],
  ['Tianguan', 5.627, 21.143, 3.0, 440, -0.19],
  ['θ2 Tau', 4.478, 15.87, 3.4, 150, 0.18],
  ['Prima Hyadum', 4.33, 15.628, 3.65, 154, 0.99],
  ['Secunda Hyadum', 4.382, 17.543, 3.76, 153, 0.98],
  ['Ain', 4.477, 19.18, 3.53, 147, 1.01],
  ['λ Tau', 4.011, 12.49, 3.47, 480, -0.12],
  ['ο Tau', 3.414, 9.029, 3.6, 290, 0.89],
  ['ξ Tau', 3.453, 9.733, 3.7, 210, -0.09],
  ['Alcyone', 3.791, 24.105, 2.87, 440, -0.09],
  ['Atlas', 3.819, 24.053, 3.62, 440, -0.08],
  ['Electra', 3.748, 24.113, 3.7, 440, -0.11],
  ['Maia', 3.764, 24.368, 3.87, 440, -0.07],
  ['Merope', 3.772, 23.948, 4.18, 440, -0.06],
  ['Taygeta', 3.753, 24.467, 4.3, 440, -0.11],
  // Gemini
  ['Pollux', 7.755, 28.026, 1.14, 34, 1.0],
  ['Castor', 7.577, 31.888, 1.58, 51, 0.03],
  ['Alhena', 6.629, 16.399, 1.92, 109, 0.0],
  ['Mebsuta', 6.732, 25.131, 3.06, 840, 1.38],
  ['Tejat', 6.383, 22.514, 2.88, 230, 1.62],
  ['Propus', 6.248, 22.507, 3.3, 380, 1.6],
  ['Wasat', 7.335, 21.982, 3.53, 60, 0.34],
  ['Mekbuda', 7.068, 20.57, 3.9, 1200, 0.8],
  ['κ Gem', 7.741, 24.398, 3.57, 140, 0.93],
  ['Alzirr', 6.755, 12.896, 3.35, 57, 0.43],
  ['λ Gem', 7.302, 16.54, 3.58, 100, 0.11],
  ['θ Gem', 6.88, 33.961, 3.6, 190, 0.1],
  ['ι Gem', 7.429, 27.798, 3.79, 120, 1.03],
  ['υ Gem', 7.599, 26.896, 4.06, 250, 1.54],
  // Canis Minor, Canis Major
  ['Procyon', 7.655, 5.225, 0.34, 11.5, 0.42],
  ['Gomeisa', 7.453, 8.289, 2.89, 160, -0.1],
  ['Sirius', 6.752, -16.716, -1.46, 8.6, 0.0],
  ['Mirzam', 6.378, -17.956, 1.98, 490, -0.23],
  ['Adhara', 6.977, -28.972, 1.5, 430, -0.21],
  ['Wezen', 7.14, -26.393, 1.83, 1600, 0.67],
  ['Aludra', 7.402, -29.303, 2.45, 2000, -0.08],
  ['Muliphein', 7.063, -15.633, 4.1, 400, -0.12],
  ['ο2 CMa', 7.05, -23.833, 3.02, 2800, -0.08],
  ['σ CMa', 7.029, -27.934, 3.47, 1200, 1.73],
  ['Furud', 6.339, -30.064, 3.0, 360, -0.19],
  ['ι CMa', 6.936, -17.054, 4.37, 2800, -0.07],
  ['θ CMa', 6.903, -12.039, 4.07, 250, 1.43],
  ['κ CMa', 6.831, -32.509, 3.96, 660, -0.23],
  ['ο1 CMa', 6.902, -24.184, 3.87, 1975, 1.73],
  // Auriga
  ['Capella', 5.278, 45.998, 0.08, 43, 0.8],
  ['Menkalinan', 5.992, 44.948, 1.9, 81, 0.08],
  ['Mahasim', 5.995, 37.213, 2.65, 170, -0.08],
  ['Hassaleh', 4.95, 33.166, 2.69, 510, 1.53],
  ['Almaaz', 5.033, 43.823, 3.0, 2000, 0.54],
  ['Saclateni', 5.041, 41.076, 3.75, 790, 1.2],
  ['Haedus', 5.109, 41.234, 3.17, 240, -0.18],
  ['δ Aur', 5.992, 54.285, 3.72, 140, 1.0],
  // Perseus
  ['Mirfak', 3.405, 49.861, 1.79, 510, 0.48],
  ['Algol', 3.136, 40.956, 2.1, 90, -0.05],
  ['ε Per', 3.964, 40.01, 2.89, 640, -0.18],
  ['Menkib', 3.983, 35.791, 4.04, 1200, 0.01],
  ['ζ Per', 3.902, 31.884, 2.85, 750, 0.12],
  ['δ Per', 3.715, 47.788, 3.0, 520, -0.13],
  ['Atik', 3.739, 32.288, 3.83, 1000, 0.05],
  ['γ Per', 3.08, 53.506, 2.93, 250, 0.7],
  // Lepus, and Eridanus by Orion's foot
  ['Arneb', 5.546, -17.822, 2.58, 2200, 0.21],
  ['Nihal', 5.471, -20.759, 2.84, 160, 0.82],
  ['ε Lep', 5.091, -22.371, 3.19, 210, 1.46],
  ['μ Lep', 5.216, -16.206, 3.29, 186, -0.11],
  ['ζ Lep', 5.783, -14.822, 3.55, 70, 0.1],
  ['γ Lep', 5.741, -22.448, 3.6, 29, 0.47],
  ['δ Lep', 5.855, -20.879, 3.81, 112, 0.99],
  ['η Lep', 5.94, -14.168, 3.71, 49, 0.33],
  ['Cursa', 5.131, -5.086, 2.79, 89, 0.13],
];

/** Where the view looks: between Orion and Gemini, a little north of Orion's belt. */
const CENTRE = { ra: 5.6, dec: 10 } as const;
/** How much of the sky the longer side of the frame shows, in degrees. */
const FIELD = 95;
/** The layers, nearest first: up to how far (light years) each holds, and how far it drifts (a share of the shorter side). */
const LAYERS: readonly { upTo: number; drift: number }[] = [
  { upTo: 60, drift: 0.05 },
  { upTo: 250, drift: 0.03 },
  { upTo: 800, drift: 0.016 },
  { upTo: Infinity, drift: 0.006 },
];

const RAD = Math.PI / 180;
/** The stereographic view of a point on the sky around CENTRE: east is to the left, as the sky is seen. */
export function project(raH: number, decD: number): { x: number; y: number } {
  const l = (raH - CENTRE.ra) * 15 * RAD;
  const p = decD * RAD;
  const p0 = CENTRE.dec * RAD;
  const k = 2 / (1 + Math.sin(p0) * Math.sin(p) + Math.cos(p0) * Math.cos(p) * Math.cos(l));
  return {
    x: -k * Math.cos(p) * Math.sin(l),
    y: k * (Math.cos(p0) * Math.sin(p) - Math.sin(p0) * Math.cos(p) * Math.cos(l)),
  };
}
/** Half the longer side, in the view's own units. */
const HALF = 2 * Math.tan((FIELD / 2) * RAD * 0.5);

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

/** Each star made ready once: where it lies in the view, its layer, size, brightness, colour, twinkle. */
const READY = STARS.map(([, ra, dec, mag, ly, bv], i) => {
  const { x, y } = project(ra, dec);
  const layer = LAYERS.findIndex((l) => ly <= l.upTo);
  const [r, g, b] = colourOf(bv);
  return {
    x: x / HALF,
    y: y / HALF,
    drift: LAYERS[layer]?.drift ?? 0,
    // the brightest a little larger, every star at least a point
    r: Math.max(0.7, 2.7 - 0.45 * mag),
    a: Math.min(1, Math.max(0.45, 1 - 0.11 * mag)),
    fill: `rgb(${r},${g},${b})`,
    ph: (i * 2.399) % 7,
  };
});

/** The chart, for a sky drawn elsewhere (the watch): each star at rest, x and y −1..1 of half the longer side (y up), its radius, brightness and colour. */
export const chart = (): { x: number; y: number; r: number; a: number; fill: string }[] =>
  READY.map(({ x, y, r, a, fill }) => ({
    x: +x.toFixed(4),
    y: +y.toFixed(4),
    r: +r.toFixed(2),
    a: +a.toFixed(2),
    fill,
  }));

/** How far the view has drifted: across over the practice, and slowly about. `still`: only the practice's part. */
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
/** Each star where it shows now, in a sky the frame's width and `h` high: each layer drifted by its own share, the near most. */
export function starsAt(s: When, h: number): Shown[] {
  const { W } = s;
  const half = Math.max(W, h) / 2;
  const short = Math.min(W, h);
  const d = driftAt(s.progress, s.still ? 0 : s.now);
  const out: Shown[] = [];
  for (const st of READY) {
    const x = W / 2 + st.x * half + d.x * st.drift * short;
    const y = h / 2 - st.y * half + d.y * st.drift * short;
    if (x < -4 || y < -4 || x > W + 4 || y > h + 4) continue;
    out.push({ x, y, low: Math.max(0, y / h), r: st.r, a: st.a, fill: st.fill, ph: st.ph });
  }
  return out;
}
/**
 * The stars in a sky `h` high (the whole frame in space; above the horizon under a sky), `out` of
 * the way out; with `fade`, the low ones show less (the air near the horizon).
 */
export function drawStars(g: CanvasRenderingContext2D, s: When & { H: number }, h = s.H, out = 1, fade = 0): void {
  if (out <= 0.01) return;
  const a0 = g.globalAlpha;
  const ms = s.still ? 0 : s.now;
  for (const st of starsAt(s, h)) {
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
