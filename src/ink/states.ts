// Interaction states (docs/ink/core.html, section 11): two channels that combine. Interaction passes (hover, focus,
// press) and shows in light: the thing brightens and has a halo in its own hue. Selection lasts and shows in place: the thing
// is lifted (a depth offset). Both ease at one rate; with reduced motion each jumps to its value.

/** The passing sources, each 0..1: a pointer over the thing, keyboard focus on its button, a press in progress. */
export interface Interaction {
  hover: number;
  focus: number;
  press: number;
}
/** A thing's states: interaction, and whether its button says it is selected (each 0..1, eased). */
export interface States extends Interaction {
  selected: number;
}
export const REST: States = { hover: 0, focus: 0, press: 0, selected: 0 };

/** Interaction as one number: hover at half strength (the pointer already shows where it is), focus and press in full. */
export const interactionOf = (x: Interaction): number => Math.max(0.5 * x.hover, x.focus, x.press);

/** What the states do to the ink: its lift (a depth offset), how much it brightens, and its halo in its own hue. */
export function effectOf(x: States): { lift: number; bright: number; halo: number } {
  const a = interactionOf(x);
  return { lift: 0.25 * a + x.selected, bright: Math.min(1, 0.6 * a + 0.4 * x.press), halo: a };
}

/** The rate every state eases at, per second. */
export const RATE = 14;
/** One step of a state toward its value: an exponential approach; with reduced motion (still), straight there. */
export function approach(x: number, want: number, dt: number, still: boolean): number {
  if (still || dt <= 0 || Math.abs(want - x) < 0.003) return want;
  return x + (want - x) * Math.min(1, dt * RATE);
}
