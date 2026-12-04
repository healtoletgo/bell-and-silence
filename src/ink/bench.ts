// An honest stopwatch, for development (ink and light, One space: about the costs). Frames are timed as issued, then again
// waiting each time until the GPU has finished (a one-pixel read), less the read's own cost. Off the scene's face.

import { devOf, type Scene, type Thing } from './scene.ts';
import type { Interaction } from './states.ts';

export interface BenchResult {
  /** ms a frame to issue its work (the CPU's share) */
  cpu: number;
  /** ms a frame until the GPU had finished it */
  finished: number;
  /** ms of the one-pixel read itself, taken off */
  fence: number;
  drops: number;
  fields: number;
  lights: number;
  kind: string;
}

const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)] ?? 0;
};

/** Time a scene at a size (CSS px and dpr), frames at a time, from a start time stepping 1/60 s. */
export function bench(
  s: Scene,
  size: { w: number; h: number; dpr: number; frames?: number; from?: number },
): BenchResult {
  const d = devOf(s);
  if (!d) throw new Error('bench: not a scene');
  const n = size.frames ?? 60;
  const t0 = size.from ?? 0;
  d.size(size.w, size.h, size.dpr);
  try {
    d.frame(t0);
    d.finish();
    let a = performance.now();
    for (let i = 0; i < 8; i++) d.finish();
    const fence = (performance.now() - a) / 8;
    const cpu: number[] = [];
    const fin: number[] = [];
    for (let round = 0; round < 3; round++) {
      a = performance.now();
      for (let i = 0; i < n; i++) d.frame(t0 + (i * 1000) / 60);
      cpu.push((performance.now() - a) / n);
      d.finish();
      a = performance.now();
      for (let i = 0; i < n; i++) {
        d.frame(t0 + (i * 1000) / 60);
        d.finish();
      }
      fin.push((performance.now() - a) / n - fence);
    }
    const c = median(cpu);
    return { cpu: c, finished: Math.max(c, median(fin)), fence, ...d.counts(), kind: d.kind() };
  } finally {
    d.restore();
  }
}

/** For checks: lose the scene's context; it comes back by itself. */
export const loseContext = (s: Scene): boolean => devOf(s)?.lose() ?? false;

/**
 * For checks: draw one frame now, at a time on the scene's clock; states pins given things' interaction (hover, focus,
 * press) at those values from now on. Selection is the button's own ARIA state: a check sets it there.
 */
export function drawAt(s: Scene, t: number, o: { states?: ReadonlyMap<Thing, Partial<Interaction>> } = {}): void {
  devOf(s)?.frame(t, o.states);
}
