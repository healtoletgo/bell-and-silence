// Renderers. The reference is analytical (spec 8.1, tests only); the production renderer
// (spec 8.2-8.5) keeps one complex state per mode, shared by both channels, and renders by block.
import { at, gammaFromT60 } from './math.ts';
import type { Plan, Samples } from './types.ts';

/** Analytical: an impulse at t = 0 scaled by the pulse sum. */
export function renderReference(plan: Plan, length: number): [Float64Array, Float64Array] {
  const fs = plan.sampleRate;
  const l = new Float64Array(length);
  const r = new Float64Array(length);
  const [gLr, gLi, gRr, gRi] = plan.gain;
  for (let i = 0; i < plan.modeCount; i++) {
    const g = gammaFromT60(at(plan.t60, i));
    const w = 2 * Math.PI * at(plan.freq, i);
    const lr = at(gLr, i);
    const li = at(gLi, i);
    const rr = at(gRr, i);
    const ri = at(gRi, i);
    for (let n = 0; n < length; n++) {
      const t = n / fs;
      const e = Math.exp(-g * t);
      const c = Math.cos(w * t);
      const s = Math.sin(w * t);
      l[n] = (l[n] ?? 0) + e * (lr * c - li * s);
      r[n] = (r[n] ?? 0) + e * (rr * c - ri * s);
    }
  }
  return [l, r];
}

export interface Renderer {
  readonly position: number;
  readonly done: boolean;
  /** Fills L (and R) with the next L.length samples; returns how many were written. */
  next(l: Samples, r: Samples | null): number;
  /** The complex state's magnitude: a bound on the mode's future amplitude (spec 8.7). */
  stateMagnitude(i: number): number;
}

export function createRenderer(plan: Plan): Renderer {
  const count = plan.modeCount;
  const sr = new Float64Array(count);
  const si = new Float64Array(count);
  const { poleRe, poleIm, endSample, pulse } = plan;
  const [gLr, gLi, gRr, gRi] = plan.gain;
  const pulseLen = pulse.length;
  const residual = plan.residual;
  let pos = 0;
  return {
    get position() {
      return pos;
    },
    get done() {
      return pos >= plan.length;
    },
    next(l, r) {
      const block = Math.min(l.length, plan.length - pos);
      l.fill(0);
      r?.fill(0);
      const end = pos + block;
      for (let i = 0; i < count; i++) {
        const stop = Math.min(end, at(endSample, i));
        if (stop <= pos) continue;
        let a = at(sr, i);
        let b = at(si, i);
        const pr = at(poleRe, i);
        const pi = at(poleIm, i);
        const lr = at(gLr, i);
        const li = at(gLi, i);
        const rr = at(gRr, i);
        const ri = at(gRi, i);
        let n = pos;
        for (; n < stop && n < pulseLen; n++) {
          const na = a * pr - b * pi + (pulse[n] ?? 0);
          b = a * pi + b * pr;
          a = na;
          const k = n - pos;
          l[k] = (l[k] ?? 0) + (lr * a - li * b);
          if (r) r[k] = (r[k] ?? 0) + (rr * a - ri * b);
        }
        if (r) {
          for (; n < stop; n++) {
            const na = a * pr - b * pi;
            b = a * pi + b * pr;
            a = na;
            const k = n - pos;
            l[k] = (l[k] ?? 0) + (lr * a - li * b);
            r[k] = (r[k] ?? 0) + (rr * a - ri * b);
          }
        } else {
          for (; n < stop; n++) {
            const na = a * pr - b * pi;
            b = a * pi + b * pr;
            a = na;
            const k = n - pos;
            l[k] = (l[k] ?? 0) + (lr * a - li * b);
          }
        }
        sr[i] = a;
        si[i] = b;
      }
      if (residual) {
        const rl = at(residual, 0);
        const rrz = residual[1] ?? rl;
        for (let n = pos; n < end && n < rl.length; n++) {
          const k = n - pos;
          l[k] = (l[k] ?? 0) + (rl[n] ?? 0);
          if (r) r[k] = (r[k] ?? 0) + (rrz[n] ?? 0);
        }
      }
      // final fade over the last 20 ms
      const fadeLen = Math.round(0.02 * plan.sampleRate);
      const fadeStart = plan.length - fadeLen;
      for (let n = Math.max(pos, fadeStart); n < end; n++) {
        const g = 0.5 + 0.5 * Math.cos((Math.PI * (n - fadeStart)) / fadeLen);
        const k = n - pos;
        l[k] = (l[k] ?? 0) * g;
        if (r) r[k] = (r[k] ?? 0) * g;
      }
      pos = end;
      return block;
    },
    stateMagnitude(i) {
      return Math.hypot(at(sr, i), at(si, i));
    },
  };
}

export function renderAll(plan: Plan): Float32Array<ArrayBuffer>[] {
  const l = new Float32Array(plan.length);
  const r = plan.channels === 2 ? new Float32Array(plan.length) : null;
  const renderer = createRenderer(plan);
  const size = 8192;
  const bl = new Float32Array(size);
  const br = new Float32Array(size);
  while (!renderer.done) {
    const offset = renderer.position;
    const n = renderer.next(bl, r ? br : null);
    l.set(bl.subarray(0, n), offset);
    r?.set(br.subarray(0, n), offset);
  }
  return r ? [l, r] : [l];
}
