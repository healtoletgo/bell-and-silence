// The one name rule (ink and light, One space: text on ink). A name sits on its thing, shrinking with it as needed to fit,
// down to a readable floor: 11 px times the person's text setting. Below the floor the thing is too small to be named:
// its name fades out and it is not a button. The floor is a step of the size rule, with the size rule's margin, so a
// name crosses it as any detail does and nothing flickers.
import { MARGIN } from './size.ts';

export const FLOOR_PX = 11;

export interface NameFit {
  /** the name's size, in CSS px */
  px: number;
  /** named, and so a button */
  named: boolean;
}
/**
 * Fit a name to its thing. perPx: the name's width for each px of type size; room: the width the thing offers on screen;
 * text: the person's text setting (1 at the platform's default); most: the largest it is set; named: whether it was named
 * last frame (the margin's memory).
 */
export function fitName(o: { perPx: number; room: number; text: number; most: number; named: boolean }): NameFit {
  const floor = FLOOR_PX * o.text;
  const want = Math.min(o.most * o.text, o.room / Math.max(1e-6, o.perPx));
  const named = o.named ? want >= floor * (1 - MARGIN) : want >= floor * (1 + MARGIN);
  return { px: Math.max(floor, want), named };
}

/** The person's text setting, from the page's root size (16 px is 1). */
export const textSetting = (rootPx: number): number => Math.max(0.5, rootPx / 16);
