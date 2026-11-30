// The app's nebulae: one renderer for every scene that draws them (src/nebula), and the one report
// when this browser cannot draw them; the scene then draws its fallback.
import { fail } from '../dom.ts';
import { createNebulaRenderer, type Hex, type Nebula, type NebulaRenderer } from '../nebula/index.ts';
import type { Signals } from './scene.ts';
import { mix, type RGB, rgb } from './sky.ts';

let renderer: NebulaRenderer | null = null;
let told = false;

/** Draw the nebulae over the scene so far; false when they cannot be drawn here (draw the fallback). */
export function drawNebulae(g: CanvasRenderingContext2D, nebulae: readonly Nebula[], s: Signals): boolean {
  renderer ??= createNebulaRenderer();
  const canvas = renderer.render(nebulae, {
    time: s.now / 1000,
    breath: s.breath.expansion,
    W: s.W,
    H: s.H,
    still: s.still,
  });
  if (!canvas) {
    // a browser without WebGL2 is not a failure; a shader that will not build is, said once
    if (renderer.problem && !told && !/no WebGL2/.test(renderer.problem.message)) {
      told = true;
      fail('draw the nebula, so a simpler sky is shown', renderer.problem);
    }
    return false;
  }
  g.drawImage(canvas, 0, 0, s.W, s.H);
  return true;
}

const hex = (c: RGB): Hex =>
  `#${c
    .map((v) =>
      Math.round(Math.min(255, Math.max(0, v)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
/** A colour between two, `#rrggbb`. */
export const between = (a: string, b: string, k: number): Hex => hex(mix(rgb(a), rgb(b), k));
