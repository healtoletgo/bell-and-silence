// Mountains: to be drawn (DESIGN.md, Living world). Until then it shows Rolling hills.

import type { Light, Signals } from '../scene.ts';
import { drawHills } from './hills.ts';

export function drawMountains(g: CanvasRenderingContext2D, s: Signals): Light | null {
  return drawHills(g, s);
}
