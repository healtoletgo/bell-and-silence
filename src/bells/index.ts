// The bell instrument: the room (one bell to strike, its mallets and bells) and the Workshop behind
// it. The studio opens them as overlays and strikes prepared bells on the audio clock.

import { $, closest, toast } from '../dom.ts';
import type { Patch } from '../engine/index.ts';
import { varyBell } from '../engine/index.ts';
import { installUnlock, setMasterDb } from './audio.ts';
import { installControls } from './controls.ts';
import { installDisc, strike } from './disc.ts';
import { minus } from './format.ts';
import { installLibrary } from './library.ts';
import { hush } from './play.ts';
import { builtInOf, changed, patch, SLOTS, setActive, setBell, setPatch, state } from './state.ts';
import { installViews, redrawPictures } from './views.ts';

export { ensureAudio, level, now } from './audio.ts';
export { type Library, setLibrary } from './library.ts';
export { hush, prepare, stopAll, strikeAt } from './play.ts';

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
    $('workshopClose').focus();
    return;
  }
  if (!$('room').hidden) $('workshopOpen').focus();
  const done = workshopDone;
  workshopDone = null;
  // whoever opened it gave it slot A, and gets slot A back, whichever slot was struck last
  done?.(structuredClone(state.slots.A));
}

/** Strike one bell, with a way to close it. */
export const openPlayer = (p: Patch, done: Done = null): void => openRoom(p, 'player', done);
/** The bell instrument. */
export const openInstrument = (): void => openRoom(null, 'room', null);
/** Shape a bell in the Workshop; `done` gets the shaped patch when it closes. */
export function workshop(p: Patch, done: (p: Patch) => void): void {
  setPatch(p, 'A');
  setActive('A');
  workshopDone = done;
  setWorkshop(true);
}
/** Whether the room or the Workshop has the keyboard. */
export const instrumentOpen = (): boolean => !$('room').hidden || !$('workshop').hidden;

export function installInstrument(): void {
  installUnlock(() => !$('player').hidden);
  installControls();
  installViews();
  installLibrary();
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
  $('hush').addEventListener('click', hush);
  const master = $('master');
  const setMaster = (): void => {
    const db = Number(master.value);
    $('masterOut').textContent = minus(`${db} dB`);
    setMasterDb(db);
  };
  master.addEventListener('input', setMaster);
  setMaster();
  $('copyAB').addEventListener('click', () => {
    setPatch(state.slots.A, 'B');
    toast('Copied A to B');
  });
  $('copyBA').addEventListener('click', () => {
    setPatch(state.slots.B, 'A');
    toast('Copied B to A');
  });
  $('vary').addEventListener('click', () => {
    const bell = varyBell(patch().bell, state.varySeed++);
    setBell(bell);
    toast(`Made ${bell.name}`);
  });
  $('reset').addEventListener('click', () => {
    const p = patch();
    const b = builtInOf(p);
    p.shaping = {};
    if (b?.mallet && p.mallet) p.mallet = { ...b.mallet };
    changed();
    toast('Shape reset');
  });
  document.addEventListener('keydown', (e) => {
    if (closest(e.target, 'input,select,textarea')) return;
    if (!instrumentOpen()) return; // the bells only listen while open
    if (e.code === 'Escape' && !$('workshop').hidden) return setWorkshop(false);
    if (e.code === 'Escape') return closeRoom();
    if (e.code === 'Space') {
      e.preventDefault();
      strike();
    }
    if (e.key === 'a' || e.key === 'A') strike('A');
    if (e.key === 'b' || e.key === 'B') strike('B');
  });
  changed();
}
