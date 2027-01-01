// Where you are, and Back: each page is a place on the browser's history, so the browser's Back and
// every Back in the app are one Back (return to where you were). A place is a value; go shows one
// and pushes it; Back is history.back(); the browser's popstate shows the place it lands on.
// Pages slide by which way was gone (pages.ts).
// Within a page (a selection, a sheet) nothing is pushed: the place is rewritten as it changes.
import { going } from '../pages.ts';
import { type Anchor, SCALES, type Scale } from '../time/layout.ts';

/** A page: Home; About; Sync (with Add, a join's question or the website's camera over it); Time, with where one is in it; the practice page or the editor, on a thing; any with the player over it. */
export type Place =
  | { view: 'home' }
  | { view: 'about' }
  | { view: 'sync'; part: 'add' | 'ask' | 'scan' | null }
  | TimePlace
  | { view: 'practice' | 'editor'; root: string };
/**
 * Time, and where one is in it: the anchor (time/layout.ts: the distance, the day and session held, none
 * meaning the latest, and where on the screen) and what is typed in Find (null: closed). Days are
 * numbered (time/days.ts).
 */
export interface TimePlace extends Anchor {
  view: 'time';
  scale: Scale;
  find: string | null;
}
/** A Time place from what history kept: an older entry has less and gets the rest, its day at the top
 * (`at`) the day held, and "days" the month. */
export const timeOf = (e: Partial<Record<keyof TimePlace | 'at', unknown>>): TimePlace => {
  const day = Number.isFinite(e.day) ? (e.day as number) : Number.isFinite(e.at) ? Math.floor(e.at as number) : null;
  return {
    view: 'time',
    scale: SCALES.find((x) => x === e.scale) ?? 'month',
    day,
    sel: typeof e.sel === 'string' ? e.sel : null,
    y: Number.isFinite(e.y) ? (e.y as number) : 0,
    find: typeof e.find === 'string' ? e.find : null,
  };
};
/** A place as history keeps it: how many places are beneath it (Android's Back reads it: MainActivity.java), and whether the player is over it. */
export type Entry = Place & { i: number; playing?: boolean };

/** Show a place (the studio's: set the view, draw it); never pushes. */
let show: (p: Place) => void = () => {};
/** Leaving a playing place: close the player (the studio's). */
let leavePlayer: () => void = () => {};
/** The browser's Back, or Esc, over the player: it pauses a play; nothing else (the studio's). */
let pausePlayer: () => void = () => {};
/** The player is being left by one of its words: its Back may close it. */
let leaving = false;
/** Whether the player is up (the studio's). */
let playerOpen: () => boolean = () => false;

/** The place shown now. */
let here: Entry = { view: 'home', i: 0 };

const isEntry = (x: unknown): x is Entry =>
  typeof x === 'object' && x !== null && 'view' in x && 'i' in x && typeof (x as Entry).i === 'number';
/** The place without its history: what a page shows (an entry kept before Time became Home is Home). */
const placeOf = (e: Entry): Place =>
  e.view === 'editor' || e.view === 'practice'
    ? { view: e.view, root: e.root }
    : e.view === 'time'
      ? timeOf(e)
      : e.view === 'sync'
        ? // a question or the camera is not come back to by a reload: Add or Sync stands in its place
          { view: 'sync', part: e.part === 'add' || e.part === 'ask' || e.part === 'scan' ? e.part : null }
        : { view: e.view === 'about' ? 'about' : 'home' };

/** An entry as kept, read as a place now is (an old Time entry is Home's). */
const entry = (e: Entry): Entry => ({ ...placeOf(e), i: e.i, ...(e.playing ? { playing: true } : {}) });
/**
 * Start where history is (a reload keeps its place, and the places beneath it); a first visit is
 * Home. A playing place reached without its player (a reload, Forward) is left at once for the place
 * beneath it: nothing plays on its own, and no Back is spent on a copy of a page.
 */
export function installNav(o: {
  show: (p: Place) => void;
  leavePlayer: () => void;
  pausePlayer: () => void;
  playerOpen: () => boolean;
}): void {
  show = o.show;
  leavePlayer = o.leavePlayer;
  pausePlayer = o.pausePlayer;
  playerOpen = o.playerOpen;
  const st: unknown = history.state;
  window.addEventListener('popstate', (e) => {
    const to: Entry = isEntry(e.state) ? entry(e.state) : { view: 'home', i: 0 };
    leavingGone = false;
    going(to.i > here.i);
    here = to;
    // Back over the player only pauses it, and its place is put back; it closes only by its words
    if (playerOpen() && !to.playing && !leaving) {
      pausePlayer();
      pushPlaying();
      return;
    }
    // a word's Back closes it, and returns where Play was pressed, as it was
    leaving = false;
    if (playerOpen() && !to.playing) leavePlayer();
    if (to.playing) return history.back();
    show(placeOf(to));
  });
  if (isEntry(st) && st.playing) {
    here = st;
    history.back();
    return;
  }
  here = isEntry(st) ? entry(st) : { view: 'home', i: 0 };
  history.replaceState(here, '');
  show(placeOf(here));
}

/** Go to a place: pushed, unless `replace` (a place left because what it showed is gone). */
export function go(p: Place, replace = false): void {
  going(!replace);
  if (replace) {
    here = { ...p, i: here.i };
    history.replaceState(here, '');
  } else {
    here = { ...p, i: here.i + 1 };
    history.pushState(here, '');
  }
  show(p);
}
/** The player comes up over the place shown: Back closes it. */
export function pushPlaying(): void {
  if (here.playing) return;
  here = { ...here, i: here.i + 1, playing: true };
  history.pushState(here, '');
}
/** Leave the player by one of its words: its place goes, and it closes on the way. */
export function leavePlaying(): void {
  if (!here.playing) {
    leavePlayer();
    return;
  }
  leaving = true;
  history.back();
}
/** Back: to the place beneath, or Home when there is none. */
export function back(): void {
  if (here.i > 0) history.back();
  else go({ view: 'home' }, true);
}
/** What the place shows is gone (deleted): Back, once, however often it is drawn before that lands. */
let leavingGone = false;
export function leaveGone(): void {
  if (leavingGone) return;
  leavingGone = here.i > 0;
  back();
}
/** Rewrite the place shown as it changes within its page (Home's selection), so a return finds it as it was left. */
export function notePlace(p: Place): void {
  if (here.view !== p.view || here.playing) return;
  // only when it changes: a browser allows few rewrites in a while (Safari throws past ~100 in 30s)
  if (JSON.stringify(placeOf(here)) === JSON.stringify(p)) return;
  here = { ...here, ...p };
  history.replaceState(here, '');
}
