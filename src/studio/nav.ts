// Where you are, and Back: each page is a place on the browser's history, so the browser's Back and
// every Back in the app are one Back (return to where you were). A place is a value; go shows one
// and pushes it; Back is history.back(); the browser's popstate shows the place it lands on.
// Within a page (a selection, a sheet) nothing is pushed: the place is rewritten as it changes.

/** A page: Home, with its selection (a session's id); the editor, on a thing; either with the player over it. */
export type Place = { view: 'home'; sel: string | null } | { view: 'editor'; root: string };
/** A place as history keeps it: how many places are beneath it, and whether the player is over it. */
export type Entry = Place & { i: number; playing?: boolean };

/** Show a place (the studio's: set the view, draw it); never pushes. */
let show: (p: Place) => void = () => {};
/** Leaving a playing place: close the player (the studio's). */
let leavePlayer: () => void = () => {};
/** Whether the player is up, and whether its session played to its end (the studio's). */
let playing: () => { open: boolean; complete: boolean } = () => ({ open: false, complete: false });

/** The place shown now. */
let here: Entry = { view: 'home', sel: null, i: 0 };

const isEntry = (x: unknown): x is Entry =>
  typeof x === 'object' && x !== null && 'view' in x && 'i' in x && typeof (x as Entry).i === 'number';
/** The place without its history: what a page shows (an entry kept before Time became Home is Home). */
const placeOf = (e: Entry): Place =>
  e.view === 'editor' ? { view: 'editor', root: e.root } : { view: 'home', sel: 'sel' in e ? (e.sel ?? null) : null };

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
  playing: () => { open: boolean; complete: boolean };
}): void {
  show = o.show;
  leavePlayer = o.leavePlayer;
  playing = o.playing;
  const st: unknown = history.state;
  window.addEventListener('popstate', (e) => {
    const to: Entry = isEntry(e.state) ? entry(e.state) : { view: 'home', sel: null, i: 0 };
    const p = playing();
    const left = here;
    here = to;
    // Back from the player closes it
    if (p.open && !to.playing) leavePlayer();
    if (to.playing) return history.back();
    // a session played to its end: Back returns past its practice, to where it was opened from
    // (Home, the new session selected); stopped before its end, to the practice
    if (left.playing && p.complete && to.view === 'editor' && to.i > 0) return history.back();
    show(placeOf(to));
  });
  if (isEntry(st) && st.playing) {
    here = st;
    history.back();
    return;
  }
  here = isEntry(st) ? entry(st) : { view: 'home', sel: null, i: 0 };
  history.replaceState(here, '');
  show(placeOf(here));
}

/** Go to a place: pushed, unless `replace` (a place left because what it showed is gone). */
export function go(p: Place, replace = false): void {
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
/** Back: to the place beneath, or Home when there is none. */
export function back(): void {
  if (here.i > 0) history.back();
  else go({ view: 'home', sel: null }, true);
}
/** Rewrite the place shown as it changes within its page (Home's selection), so a return finds it as it was left. */
export function notePlace(p: Place): void {
  if (here.view !== p.view || here.playing) return;
  // only when it changes: a browser allows few rewrites in a while (Safari throws past ~100 in 30s)
  if (JSON.stringify(placeOf(here)) === JSON.stringify(p)) return;
  here = { ...here, ...p };
  history.replaceState(here, '');
}
