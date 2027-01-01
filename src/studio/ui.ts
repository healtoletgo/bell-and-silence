// The studio's view state: what is shown and selected. No objects live here (they are in store.ts).
import type { Section } from './catalog.ts';
import type { Drop } from './notation.ts';

type View = 'home' | 'time' | 'about' | 'sync' | 'practice' | 'editor';
/** The panel over the editor: none, the catalog strip, or the selected object's sheet. */
type Panel = 'none' | 'catalog' | 'sheet';
/** Where the notation's places are, as last drawn: what a drag can land on. */
export interface Geometry {
  drops: Drop[];
  land: boolean;
  axis: number;
  braceW: number;
}
export const ui = {
  view: 'home' as View,
  /** the selected object's path from the root */
  sel: null as number[] | null,
  panel: 'none' as Panel,
  /** the one section the + sheet is narrowed to, or null for all */
  narrow: null as Section | null,
  geometry: { drops: [], land: false, axis: 0, braceW: 16 } as Geometry,
};
/** The sheet shows when something is selected and the sheet panel is up. */
export const sheetOpen = (): boolean => ui.panel === 'sheet' && ui.sel !== null;
/** What can be selected: a part of the score, or nothing (the open score is the page, never a selection). */
export const selectable = (path: number[] | null | undefined): number[] | null => (path?.length ? path : null);

let redraw: () => void = () => {};
/** The studio's render, called after every change. */
export const setRender = (f: () => void): void => {
  redraw = f;
};
export const render = (): void => redraw();
