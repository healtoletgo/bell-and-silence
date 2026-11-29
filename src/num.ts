// Numbers kept in range. Pure: no DOM, no audio.

export { clamp } from './engine/math.ts';

/** `x` held to 0..1. */
export const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
