// The bell instrument: the room (one bell to strike, its mallets and bells) and the Workshop behind
// it. The studio opens them as overlays and strikes prepared bells on the audio clock.

import { $, blurTarget, closest, el, KEY_OWNERS, toast } from '../dom.ts';
import type { Patch } from '../engine/index.ts';
import { varyBell } from '../engine/index.ts';
import { installUnlock, setMasterDb } from './audio.ts';
import { installControls } from './controls.ts';
import { installDisc, strike } from './disc.ts';
import { installFiles } from './files.ts';
import { minus } from './format.ts';
import { installKept } from './kept.ts';
import { hush } from './play.ts';
import { changed, onChange, origin, patch, SLOTS, setActive, setPatch, state } from './state.ts';
import { installViews, redrawPictures } from './views.ts';

export {
  CHANNELS,
  type Channel,
  ensureAudio,
  level,
  type Meter,
  meter,
  meterStep,
  now,
  setVolume,
  VOLUME_MIN,
  volume,
} from './audio.ts';
export { type BellCatalog, type CatalogEntry, setCatalog } from './kept.ts';
export { hush, prepare, strikeAt } from './play.ts';

type Done = ((p: Patch) => void) | null;
let roomDone: Done = null;
let workshopDone: Done = null;

const lockScroll = (): void => {
  document.body.style.overflow = !$('room').hidden || !$('workshop').hidden || !$('player').hidden ? 'hidden' : '';
};

/** 'player': one bell to strike (name, disc, ×). 'room': the instrument, with mallets, bells and the Workshop. */
function openRoom(p: Patch | null, mode: 'player' | 'room', done: Done): void {
  if (p) setPatch(p, 'A');
  if (state.active !== 'A') setActive('A');
  $('room').classList.toggle('player', mode === 'player');
  $('room').hidden = false;
  lockScroll();
  roomDone = done;
  requestAnimationFrame(() => $('padCanvas').focus({ preventScroll: true }));
}
function closeRoom(): void {
  hush();
  $('room').hidden = true;
  lockScroll();
  const done = roomDone;
  roomDone = null;
  // whoever opened it gave it slot A, and gets slot A back, whichever slot was struck last
  done?.(structuredClone(state.slots.A));
}
function setWorkshop(open: boolean): void {
  $('workshop').hidden = !open;
  lockScroll();
  if (open) {
    redrawPictures();
    // focus the screen, not a button on it: Space then strikes rather than pressing the button
    $('workshop').focus();
    return;
  }
  if (!$('room').hidden) $('room').focus();
  const done = workshopDone;
  workshopDone = null;
  // whoever opened it gave it slot A, and gets slot A back, whichever slot was struck last
  done?.(structuredClone(state.slots.A));
}

/** Strike one bell, with a way to close it. */
export const openPlayer = (p: Patch, done: Done = null): void => openRoom(p, 'player', done);
/** The bell instrument. */
export const openInstrument = (): void => openRoom(null, 'room', null);
/** The bell instrument, holding the bell `p`. */
export const openBell = (p: Patch): void => openRoom(p, 'room', null);
/** Shape a bell in the Workshop, marked and restored against `base`; `done` gets the shaped patch when it closes. */
export function workshop(p: Patch, base: Patch, done: (p: Patch) => void): void {
  setPatch(p, 'A', { id: null, base });
  setActive('A');
  workshopDone = done;
  setWorkshop(true);
}
// ---------- a bell in a sheet ----------
// The sheet shows one bell: its shape, its pictures, its partials and a recording, in folds under
// its properties. The bell is slot A; what the folds change goes back through `onEdit`, which
// writes it into the score. Pitch, ring, force and the mallet are the sheet's own pills, so they
// are not repeated here.
let attached: ((p: Patch) => void) | null = null;
let attaching = false;
let shownKey = '';
let foldsEl: HTMLElement | null = null;
const SHEET_OWNS = new Set(['pitch', 'ring', 'strengthDb', 'contactDurationSeconds']);
function folds(): HTMLElement {
  if (foldsEl) return foldsEl;
  const box = el('div', 'bellmore');
  const fold = (title: string, hint: string, open: boolean, ...nodes: (Node | null)[]): void => {
    const d = el('details', 'bfold');
    d.open = open;
    const s = el('summary', null, title);
    s.title = hint;
    d.appendChild(s);
    for (const n of nodes) if (n) d.appendChild(n);
    box.appendChild(d);
  };
  const controls = $('controls');
  for (const row of controls.querySelectorAll<HTMLElement>('.ctl'))
    if (SHEET_OWNS.has(row.dataset['key'] ?? '')) row.hidden = true;
  // a section left with nothing shown (the strike: force and hardness are the sheet's) goes
  for (const d of controls.querySelectorAll<HTMLDetailsElement>('details.sec'))
    if (![...d.querySelectorAll<HTMLElement>('.ctl')].some((r) => !r.hidden)) d.hidden = true;
  const vary = $('vary');
  vary.parentElement?.removeAttribute('class');
  fold('Shape', 'Brightness, fullness, shimmer, the room: the bell’s character', true, $('facts'), controls, vary);
  fold(
    'Pictures',
    'Its partials (taller is stronger) and how it fades',
    false,
    $('spectrum').closest('section'),
    $('decay').closest('section'),
  );
  fold(
    'Partials',
    'The numbers behind the bell, and its modes, for close work',
    false,
    $('bench').querySelector('.benchbody'),
  );
  fold(
    'Recording',
    'A recording of one strike, ringing out, and the bell file',
    false,
    $('exportWav').closest('section'),
  );
  foldsEl = box;
  return box;
}
/** Show a bell in `host`: slot A becomes it (unless it already is), and its folds go under the sheet's properties. */
export function attachBell(host: HTMLElement, p: Patch, base: Patch, onEdit: (p: Patch) => void): void {
  const key = JSON.stringify([p, base]);
  if (key !== shownKey) {
    attaching = true;
    try {
      setPatch(p, 'A', { id: null, base });
      if (state.active !== 'A') setActive('A');
    } finally {
      attaching = false;
    }
    shownKey = key;
  }
  attached = onEdit;
  host.appendChild(folds());
  requestAnimationFrame(redrawPictures);
}
/** The sheet no longer shows a bell. */
export function detachBell(): void {
  attached = null;
}
/** Strike the bell the sheet shows (strikes overlap: a second one rings over the first). */
export function strikeShown(): void {
  strike('A');
}
/** Strike a bell, once. */
export function strikeBell(p: Patch): void {
  if (JSON.stringify(state.slots.A) !== JSON.stringify(p)) {
    // another bell than the sheet's: struck without writing it into the score
    attaching = true;
    try {
      setPatch(p, 'A');
    } finally {
      attaching = false;
    }
    shownKey = '';
  }
  strike('A');
}

/** Hear a bell without showing it: it rings from the other slot, and the sheet's bell stays as it is. */
export function hearBell(p: Patch): void {
  attaching = true;
  try {
    setPatch(p, 'B');
    strike('B');
    setActive('A');
  } finally {
    attaching = false;
  }
}

/** Whether the room or the Workshop has the keyboard. */
export const instrumentOpen = (): boolean => !$('room').hidden || !$('workshop').hidden;

export function installInstrument(): void {
  installUnlock(() => !$('player').hidden);
  installControls();
  installViews();
  installKept();
  installFiles();
  installDisc();
  $('roomClose').addEventListener('click', closeRoom);
  $('workshopOpen').addEventListener('click', () => setWorkshop(true));
  $('workshopClose').addEventListener('click', () => setWorkshop(false));
  $('wsStrike').addEventListener('click', () => strike());
  for (const b of document.querySelectorAll<HTMLElement>('[data-strike]'))
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      const s = b.dataset['strike'];
      strike(s === 'B' ? 'B' : 'A');
    });
  for (const s of SLOTS)
    $(s === 'A' ? 'slotA' : 'slotB').addEventListener('click', (e) => {
      if (!closest(e.target, 'input,button')) setActive(s);
    });
  $('hush').addEventListener('click', () => hush());
  const master = $('master');
  const setMaster = (): void => {
    const db = Number(master.value);
    $('masterOut').textContent = minus(`${db} dB`);
    setMasterDb(db);
  };
  master.addEventListener('input', setMaster);
  setMaster();
  $('copyAB').addEventListener('click', () => {
    setPatch(state.slots.A, 'B', state.origins.A);
    toast('Copied left to right.');
  });
  $('copyBA').addEventListener('click', () => {
    setPatch(state.slots.B, 'A', state.origins.B);
    toast('Copied right to left.');
  });
  $('vary').addEventListener('click', () => {
    const bell = varyBell(patch().bell, state.varySeed++);
    // a new bell, in no catalog: based on itself as made
    setPatch({ ...patch(), bell }, state.active);
    toast(`Made ${bell.name}.`);
  });
  $('reset').addEventListener('click', () => {
    const p = patch();
    const base = origin().base;
    p.shaping = structuredClone(base.shaping);
    if (base.mallet && p.mallet) p.mallet = { ...base.mallet };
    changed();
    toast('Restored.');
  });
  document.addEventListener('keydown', (e) => {
    if (!instrumentOpen()) return; // the bells only listen while open
    // Esc in a text field leaves the field; the next Esc closes
    if (e.key === 'Escape' && closest(e.target, 'input,select,textarea')) return blurTarget(e);
    const inWorkshop = !$('workshop').hidden;
    if (e.key === 'Escape') return inWorkshop ? setWorkshop(false) : closeRoom();
    if (closest(e.target, KEY_OWNERS)) return;
    if (e.key === ' ') {
      e.preventDefault();
      strike();
    }
    // A and B strike the Workshop's two bells (the room has one)
    if (inWorkshop && (e.key === 'a' || e.key === 'A')) strike('A');
    if (inWorkshop && (e.key === 'b' || e.key === 'B')) strike('B');
  });
  // strikes overlap in a sheet, as they did in the room
  $('overlap').checked = true;
  // what the folds change goes back to the score (a slider's commit, a mode edited; not while it drags)
  onChange((o) => {
    if (!attached || attaching || o.controls === false) return;
    const p = structuredClone(state.slots.A);
    shownKey = JSON.stringify([p, origin().base]);
    attached(p);
  });
  changed();
}
