// An honest stopwatch, for development (ink and light, One space: about the costs). Frames are timed as issued, then again
// waiting each time until the GPU has finished (a one-pixel read of the one context, then the scene's canvas read through
// a small context of the bench's own, so its copy is counted), less the wait's own cost. Off the scene's face.

import { loseShared, shrinkShared } from './gl.ts';
import { type Dev, devOf, type Scene, type Thing } from './scene.ts';
import type { Interaction } from './states.ts';

export interface Timing {
  /** ms a frame to issue its work (the CPU's share) */
  cpu: number;
  /** ms a frame until the GPU had finished it */
  finished: number;
  /** ms of the wait itself, taken off */
  fence: number;
  drops: number;
  fields: number;
  lights: number;
  /** pieces of strips drawn (the mesh path); the rest of the drops were drawn on their own */
  pieces: number;
  kind: string;
}
/** A bench of a page's scenes: each scene timed alone, and the page's frame (every scene drawn once, then one wait). */
export interface BenchResult {
  frame: Timing;
  scenes: Timing[];
}
/** Every scene at one size, or every scene at its own size and DPR on the page. */
export type BenchSize = ({ w: number; h: number; dpr: number } | { page: true }) & { frames?: number; from?: number };

const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)] ?? 0;
};

/** Time frames: as issued (n in a row, one wait) and until finished (a wait after each), the median of three rounds. */
function time(
  draw: (t: number) => void,
  wait: () => void,
  n: number,
  t0: number,
): Omit<Timing, 'drops' | 'fields' | 'lights' | 'pieces' | 'kind'> {
  draw(t0);
  wait();
  let a = performance.now();
  for (let i = 0; i < 8; i++) wait();
  const fence = (performance.now() - a) / 8;
  const cpu: number[] = [];
  const fin: number[] = [];
  for (let round = 0; round < 3; round++) {
    a = performance.now();
    for (let i = 0; i < n; i++) draw(t0 + (i * 1000) / 60);
    cpu.push((performance.now() - a) / n);
    wait();
    a = performance.now();
    for (let i = 0; i < n; i++) {
      draw(t0 + (i * 1000) / 60);
      wait();
    }
    fin.push((performance.now() - a) / n - fence);
  }
  const c = median(cpu);
  return { cpu: c, finished: Math.max(c, median(fin)), fence };
}

/** Time a page's scenes at a size, frames at a time, from a start time stepping 1/60 s. One scene is [s]. */
export function bench(scenes: readonly Scene[], size: BenchSize): BenchResult {
  if (!scenes.length) throw new Error('bench: no scenes');
  const ds = scenes.map((s) => {
    const d = devOf(s);
    if (!d) throw new Error('bench: not a scene');
    return d;
  });
  const n = size.frames ?? 60;
  const t0 = size.from ?? 0;
  for (const d of ds) {
    const z = 'page' in size ? d.pageSize() : size;
    d.size(z.w, z.h, z.dpr);
  }
  const counts = (d: Dev): Pick<Timing, 'drops' | 'fields' | 'lights' | 'pieces' | 'kind'> => ({
    ...d.counts(),
    kind: d.kind(),
  });
  try {
    const each = ds.map((d) => ({
      ...time(
        (t) => d.frame(t),
        () => d.finish(),
        n,
        t0,
      ),
      ...counts(d),
    }));
    const last = ds[ds.length - 1];
    const frame = {
      ...time(
        (t) => {
          for (const d of ds) d.frame(t);
        },
        () => last?.finish(),
        n,
        t0,
      ),
      drops: each.reduce((a, v) => a + v.drops, 0),
      fields: each.reduce((a, v) => a + v.fields, 0),
      lights: each.reduce((a, v) => a + v.lights, 0),
      pieces: each.reduce((a, v) => a + v.pieces, 0),
      kind: ds[0]?.kind() ?? '',
    };
    return { frame, scenes: each };
  } finally {
    shrinkShared();
    for (const d of ds) d.restore();
  }
}

/** For checks: lose the one context, every scene's; it comes back by itself. */
export const loseContext = (): boolean => loseShared();

/**
 * For checks: draw one frame now, at a time on the scene's clock; states pins given things' interaction (hover, focus,
 * press) at those values from now on. Selection is the button's own ARIA state: a check sets it there.
 */
export function drawAt(s: Scene, t: number, o: { states?: ReadonlyMap<Thing, Partial<Interaction>> } = {}): void {
  devOf(s)?.frame(t, o.states);
}

/**
 * For checks: draw one frame, as drawAt does, and give what it drew, premultiplied RGBA, top row first, with the kind of
 * renderer that drew it. One step, so no other scene draws between.
 */
export function pixels(
  s: Scene,
  t: number,
  o: { states?: ReadonlyMap<Thing, Partial<Interaction>> } = {},
): { width: number; height: number; data: Uint8Array; kind: string } {
  const d = devOf(s);
  if (!d) throw new Error('pixels: not a scene');
  d.frame(t, o.states);
  return { ...d.pixels(), kind: d.kind() };
}
