// The moon: tonight's phase, from the date, and the moon drawn in it: lit on the right while it
// waxes, its seas showing once it is gibbous or fuller, the dark part faint with earthshine.

/** The length of a lunar month (new moon to new moon), in ms. */
const SYNODIC = 29.530588853 * 86_400_000;
/** A new moon, 2000-01-06 18:14 UTC. */
const NEW_MOON = Date.UTC(2000, 0, 6, 18, 14);

/** Where in its month the moon is at `t` (ms), by the mean month (the real moon is within about a day of it): 0 new, 0.25 first quarter, 0.5 full, 0.75 last quarter. */
export function moonPhase(t: number): number {
  const k = ((t - NEW_MOON) / SYNODIC) % 1;
  return k < 0 ? k + 1 : k;
}
/** How much of its face is lit, 0 (new) to 1 (full). */
export const litFraction = (phase: number): number => (1 - Math.cos(2 * Math.PI * phase)) / 2;

/**
 * The seas (maria) of the near side, seen from the north, on a disc of radius 1: each a few soft
 * blobs (centre x, y, size) that run together, so they read as the joined, uneven dark of the
 * real seas rather than spots.
 */
const MARIA: readonly (readonly [number, number, number])[] = [
  // Oceanus Procellarum, the great western sea
  [-0.66, -0.32, 0.16],
  [-0.62, -0.08, 0.2],
  [-0.56, 0.16, 0.17],
  [-0.4, -0.02, 0.13],
  // Imbrium
  [-0.3, -0.44, 0.22],
  [-0.12, -0.5, 0.12],
  // Frigoris, a band in the north
  [-0.3, -0.74, 0.09],
  [-0.02, -0.72, 0.1],
  [0.26, -0.7, 0.08],
  // Serenitatis and Vaporum
  [0.18, -0.38, 0.14],
  [0.02, -0.22, 0.08],
  // Tranquillitatis
  [0.36, -0.12, 0.15],
  [0.3, 0.04, 0.12],
  // Crisium
  [0.67, -0.3, 0.1],
  // Fecunditatis and Nectaris
  [0.56, 0.12, 0.11],
  [0.5, 0.28, 0.08],
  [0.32, 0.34, 0.08],
  // Nubium, Cognitum, Humorum
  [-0.14, 0.4, 0.12],
  [-0.3, 0.2, 0.09],
  [-0.46, 0.38, 0.08],
];
const LIGHT = '#f4f0e4';
const SHINE = 'rgba(150, 165, 190, 0.13)';

/** The lit part of the disc at (0,0), radius r, for a waxing phase in 0..0.5 (lit on the right). */
function litPath(g: CanvasRenderingContext2D, r: number, phase: number): void {
  // the terminator is an ellipse across the disc: bulging right while a crescent, left once gibbous
  const k = Math.cos(2 * Math.PI * phase);
  g.beginPath();
  g.arc(0, 0, r, -Math.PI / 2, Math.PI / 2);
  if (k >= 0) g.ellipse(0, 0, Math.max(0.001, k * r), r, 0, Math.PI / 2, -Math.PI / 2, true);
  else g.ellipse(0, 0, Math.max(0.001, -k * r), r, 0, Math.PI / 2, (3 * Math.PI) / 2, false);
  g.closePath();
}

/** Draw the moon at (x, y), radius r, in `phase`; `alpha` fades it as a whole. */
export function drawMoon(g: CanvasRenderingContext2D, x: number, y: number, r: number, phase: number, alpha = 1): void {
  if (alpha <= 0.002) return;
  g.save();
  g.translate(x, y);
  g.globalAlpha *= alpha;
  // waning is waxing seen in a mirror: lit on the left
  const waxing = phase < 0.5;
  const p = waxing ? phase : 1 - phase;
  // the whole disc, faint: the dark part lit by the earth
  g.fillStyle = SHINE;
  g.beginPath();
  g.arc(0, 0, r, 0, 2 * Math.PI);
  g.fill();
  g.save();
  if (!waxing) g.scale(-1, 1);
  litPath(g, r, p);
  g.restore();
  g.save();
  g.clip();
  // the lit face, a little darker toward its rim
  const face = g.createRadialGradient(0, 0, 0, 0, 0, r);
  face.addColorStop(0, LIGHT);
  face.addColorStop(0.7, LIGHT);
  face.addColorStop(1, '#d9d2c0');
  g.fillStyle = face;
  g.fillRect(-r, -r, 2 * r, 2 * r);
  // its seas, once it is gibbous or fuller (fading in round the quarter)
  const seas = Math.max(0, Math.min(1, (litFraction(phase) - 0.45) / 0.15));
  if (seas > 0 && r >= 6) {
    const a0 = g.globalAlpha;
    for (const [mx, my, mr] of MARIA) {
      const sg = g.createRadialGradient(mx * r, my * r, 0, mx * r, my * r, mr * r * 1.9);
      sg.addColorStop(0, 'rgba(118, 116, 108, 0.42)');
      sg.addColorStop(0.5, 'rgba(118, 116, 108, 0.24)');
      sg.addColorStop(1, 'rgba(118, 116, 108, 0)');
      g.globalAlpha = a0 * 0.75 * seas;
      g.fillStyle = sg;
      g.fillRect((mx - mr * 1.9) * r, (my - mr * 1.9) * r, mr * 3.8 * r, mr * 3.8 * r);
    }
    // Tycho in the south, a small bright crater with the faintest rays
    g.globalAlpha = a0 * 0.5 * seas;
    const ty = g.createRadialGradient(-0.12 * r, 0.7 * r, 0, -0.12 * r, 0.7 * r, 0.09 * r);
    ty.addColorStop(0, 'rgba(255, 253, 245, 0.9)');
    ty.addColorStop(1, 'rgba(255, 253, 245, 0)');
    g.fillStyle = ty;
    g.fillRect(-0.21 * r, 0.61 * r, 0.18 * r, 0.18 * r);
    g.globalAlpha = a0;
  }
  g.restore();
  g.restore();
}
