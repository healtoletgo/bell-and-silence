// A frame: what every drawing of a scene carries, and every function that needs one of them takes. The core never reads a
// media query; the page sets these and the scene passes them on.
import type { Material } from './material.ts';

export interface Frame {
  /** the scene's clock, in ms */
  t: number;
  /** the scene's size on the page, in CSS px */
  w: number;
  h: number;
  night: boolean;
  /** reduced motion: every form takes its still form */
  still: boolean;
  /** the person's text setting (1 at the default) */
  text: number;
  /** the scene's shared number */
  number: number;
  material: Material;
}
