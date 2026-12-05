// The ink core's one face (docs/ink/core.html): what the app imports, and what a design page has as the global Ink.
export { type BenchResult, type BenchSize, bench, drawAt, loseContext, pixels } from './bench.ts';
export type { Division } from './divide.ts';
export {
  type Drop,
  type DropOptions,
  drop,
  given,
  lengthOf,
  type Point,
  pointAlong,
  radiusOf,
  spaced,
  stroke,
  totalMass,
} from './drops.ts';
export { coverage, fieldAt, thickness } from './field.ts';
export type { Frame } from './frame.ts';
export { onInk, onTriangles } from './hit.ts';
export {
  type Colours,
  coloursOf,
  dropColour,
  hex,
  type Material,
  type Palette,
  palettes,
  styles,
  surfaceOf,
} from './material.ts';
export { type Breath, bell, breath, cycle, type Mover, span } from './movers.ts';
export { FLOOR_PX, fitName, textSetting } from './name.ts';
export { hash01, noise, rng } from './number.ts';
export { boxOf, measure, type Place } from './places.ts';
export { change, emit, join, lock, move, oscillate, split } from './primitives.ts';
export { type Inputs, type Scene, scene, type Thing, type ThingSpec } from './scene.ts';
export { budget, detail, type Step } from './size.ts';
export { cue, project, scaleAt } from './space.ts';
export { cosEase, ease, easeIO, mix, smooth, spring, TAU, wrap } from './time.ts';
export { bloom, confirm, divide, gather, grey, lay, lean, settle, soak, swell, turn, warm } from './verbs.ts';
