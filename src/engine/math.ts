// Complex numbers, decibels, damping, clamping and a seeded random source (shared with src/physio).
import type { Complex } from './types.ts';

const LN1000 = Math.log(1000);
export const gammaFromT60 = (t60: number): number => LN1000 / t60;
export const t60FromGamma = (g: number): number => LN1000 / g;

export const cx = (re: number, im: number): Complex => ({ re, im });
export const cxPolar = (mag: number, ph: number): Complex => ({ re: mag * Math.cos(ph), im: mag * Math.sin(ph) });
export const cxMag = (c: Complex): number => Math.hypot(c.re, c.im);
export const cxPhase = (c: Complex): number => Math.atan2(c.im, c.re);
export const cxScale = (c: Complex, k: number): Complex => ({ re: c.re * k, im: c.im * k });
export const cxMul = (a: Complex, b: Complex): Complex => ({
  re: a.re * b.re - a.im * b.im,
  im: a.re * b.im + a.im * b.re,
});
export const cxAdd = (a: Complex, b: Complex): Complex => ({ re: a.re + b.re, im: a.im + b.im });
export const dbToLin = (db: number): number => 10 ** (db / 20);
export const linToDb = (x: number): number => 20 * Math.log10(Math.max(x, 1e-12));
/** x held within lo..hi. */
export const clamp = (x: number, lo: number, hi: number): number => Math.max(lo, Math.min(x, hi));
/** x held to 0..1. */
export const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
/** 0 at e0, 1 at e1, easing in and out between (e0 may be above e1). */
export const smooth = (e0: number, e1: number, x: number): number => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};

/** The value at i, which the caller knows is there. */
export function at<T>(xs: ArrayLike<T>, i: number): T {
  const v = xs[i];
  if (v === undefined) throw new RangeError(`index ${i} outside 0..${xs.length - 1}`);
  return v;
}

export function hashString(str: string): number {
  let h1 = 0xdeadbeef ^ str.length;
  let h2 = 0x41c6ce57 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h1 >>> 0) ^ (((h2 & 0x1fffff) * 4294967296) >>> 0);
}

export interface Random {
  (): number;
  /** uniform in [-1, 1) */
  signed(): number;
  /** approximately normal, bounded to [-3, 3] */
  normal(): number;
}

/** A random source for a seed; a named `stream` of it is independent of its other streams. */
export function rng(seed: string | number, stream?: string): Random {
  let a = hashString(stream === undefined ? String(seed) : `${seed}/${stream}`) >>> 0;
  const next = (): number => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return Object.assign(next, {
    signed: (): number => next() * 2 - 1,
    normal: (): number => (next() + next() + next() + next() - 2) * Math.sqrt(3),
  });
}
