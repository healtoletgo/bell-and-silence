// A nebula as the shader's uniforms: fixed-size arrays (no recompiling when a nebula changes).
// Pure, so it is tested without a GPU.
import type { Frame, Hex, Nebula } from './types.ts';

/** The most forms and knots one nebula may have: the shader's arrays are this long. */
export const MAX_FORMS = 12;
export const MAX_KNOTS = 6;
/** vec4s per form and per knot */
export const FORM_VEC4 = 3;
export const KNOT_VEC4 = 2;
/** the texture's time is wrapped so the shader's float keeps its precision over a long sitting */
const TIME_WRAP = 1000;

/** `#rrggbb` as linear light, 0..1 (colours mix in linear light). */
export function linear(hex: Hex): [number, number, number] {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m?.[1]) throw new Error(`not a colour: ${hex}`);
  const n = Number.parseInt(m[1], 16);
  const ch = (v: number): number => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return [ch((n >> 16) & 255), ch((n >> 8) & 255), ch(n & 255)];
}

export interface Packed {
  forms: Float32Array;
  formCount: number;
  knots: Float32Array;
  knotCount: number;
  /** x, y (canvas 0..1), size (share of the longer side, swollen by the breath), aspect */
  place: [number, number, number, number];
  angle: number;
  turbulence: [number, number, number, number];
  strandAngle: number;
  outer: [number, number, number];
  inner: [number, number, number];
  /** the colour's dials, as the shader takes them: glow (swollen by the breath), absorption, core */
  tone: [number, number, number];
  /** the texture's time, and the drift so far (in the nebula's own units) */
  time: number;
  drift: [number, number];
  seed: number;
}

export function pack(n: Nebula, f: Frame): Packed {
  if (n.forms.length > MAX_FORMS) throw new Error(`a nebula has at most ${MAX_FORMS} forms, not ${n.forms.length}`);
  if (n.knots.length > MAX_KNOTS) throw new Error(`a nebula has at most ${MAX_KNOTS} knots, not ${n.knots.length}`);
  const forms = new Float32Array(MAX_FORMS * FORM_VEC4 * 4);
  n.forms.forEach((form, i) => {
    const o = i * FORM_VEC4 * 4;
    if (form.form === 'lobe') {
      forms.set([0, form.peak, form.radii[0], form.radii[1], form.at[0], form.at[1], form.angle, form.falloff], o);
    } else {
      forms.set([1, form.peak, form.width, form.taper, ...form.from, ...form.via, ...form.to], o);
    }
    // the third vec4's z, free in both forms
    forms[o + 10] = form.dust ?? 0;
  });
  const knots = new Float32Array(MAX_KNOTS * KNOT_VEC4 * 4);
  n.knots.forEach((k, i) => {
    knots.set([k.at[0], k.at[1], k.radius, k.bright, ...linear(k.colour), 0], i * KNOT_VEC4 * 4);
  });
  const t = f.still ? 0 : f.time;
  const swell = 1 + 0.12 * n.motion.breathing * (f.breath - 0.5) * 2;
  // drift: a slow wander, the same path for the same seed
  const minutes = t / 60;
  const drift: [number, number] = [n.motion.drift * minutes, n.motion.drift * 0.35 * Math.sin(minutes * 0.7 + n.seed)];
  return {
    forms,
    formCount: n.forms.length,
    knots,
    knotCount: n.knots.length,
    place: [n.place.x, n.place.y, n.place.size * swell, n.place.aspect],
    angle: n.place.angle,
    turbulence: [n.turbulence.warp, n.turbulence.broad, n.turbulence.fine, n.turbulence.strands],
    strandAngle: n.turbulence.strandAngle,
    outer: linear(n.colour.outer),
    inner: linear(n.colour.inner),
    tone: [n.colour.glow * (1 + 0.25 * n.motion.breathing * (f.breath - 0.5) * 2), n.colour.absorption, n.colour.core],
    time: (t * n.motion.evolution) % TIME_WRAP,
    drift,
    seed: n.seed % 97,
  };
}
