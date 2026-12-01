// The bells: one shown in a sheet (its details in folds under its properties), struck there, and
// prepared bells struck on the audio clock while a score plays.

import { $, toast } from '../dom.ts';
import type { Patch } from '../engine/index.ts';
import { varyBell } from '../engine/index.ts';
import { installUnlock } from './audio.ts';
import { installControls } from './controls.ts';
import { installFiles } from './files.ts';
import { changed, onChange, origin, patch, setActive, setPatch, state } from './state.ts';
import { installStrike, loudnessOf, strike } from './strike.ts';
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
  restartAudio,
  setVolume,
  sounding,
  soundState,
  VOLUME_MIN,
  volume,
} from './audio.ts';
export { hush, prepare, strikeAt } from './play.ts';

// ---------- a bell in a sheet ----------
// The sheet shows one bell: its tone, its pictures, its partials and its file, in folds under its
// properties. The bell is slot A; what the folds change goes back through `onEdit`, which writes
// it into the score. Pitch, ring, force and the mallet are the sheet's own pills, so the Tone
// fold does not repeat them.
let attached: ((p: Patch) => void) | null = null;
let attaching = false;
let shownKey = '';
const SHEET_OWNS = new Set(['pitch', 'ring', 'strengthDb', 'contactDurationSeconds']);

/** Put a bell in a slot without its change reaching the score (it is shown, not edited). */
function quietly(f: () => void): void {
  attaching = true;
  try {
    f();
  } finally {
    attaching = false;
  }
}
/** Show a bell in `host`: slot A becomes it (unless it already is), and its folds go under the sheet's properties. */
export function attachBell(host: HTMLElement, p: Patch, base: Patch, onEdit: (p: Patch) => void): void {
  const key = JSON.stringify([p, base]);
  if (key !== shownKey) {
    quietly(() => {
      setPatch(p, 'A', { id: null, base });
      if (state.active !== 'A') setActive('A');
    });
    shownKey = key;
  }
  attached = onEdit;
  const more = $('bellmore');
  more.hidden = false;
  host.appendChild(more);
  requestAnimationFrame(redrawPictures);
}
/** The sheet no longer shows a bell: its folds go back out of sight. */
export function detachBell(): void {
  attached = null;
  const more = $('bellmore');
  if (!more.hidden) {
    more.hidden = true;
    document.body.appendChild(more);
  }
}
/** Strike the bell the sheet shows (strikes overlap: a second one rings over the first). */
export function strikeShown(): void {
  strike('A');
}
/** Strike a bell, once. */
export function strikeBell(p: Patch): void {
  if (JSON.stringify(state.slots.A) !== JSON.stringify(p)) {
    // another bell than the sheet's: struck without writing it into the score
    quietly(() => setPatch(p, 'A'));
    shownKey = '';
  }
  strike('A');
}
/** Hear a bell beside the one shown, as loud as it (to compare): it rings from the other slot, and nothing changes. */
export function hearBell(p: Patch): void {
  quietly(() => setPatch(p, 'B'));
  strike('B', loudnessOf(state.slots.A));
}

export function installInstrument(): void {
  installUnlock(() => !$('player').hidden);
  installControls();
  installViews();
  installFiles();
  installStrike();
  // the Tone fold leaves out what the sheet's pills show; a section left empty goes
  const controls = $('controls');
  for (const row of controls.querySelectorAll<HTMLElement>('.ctl'))
    if (SHEET_OWNS.has(row.dataset['key'] ?? '')) row.hidden = true;
  for (const d of controls.querySelectorAll<HTMLDetailsElement>('details.sec'))
    if (![...d.querySelectorAll<HTMLElement>('.ctl')].some((r) => !r.hidden)) d.hidden = true;
  $('vary').addEventListener('click', () => {
    const bell = varyBell(patch().bell, state.varySeed++);
    // a related bell: the sheet's bell becomes it (a change, with Undo)
    setPatch({ ...patch(), bell }, 'A', state.origins.A);
    toast(`Made ${bell.name}.`);
  });
  // what the folds change goes back to the score (a slider's commit, a mode edited; not while it drags)
  onChange((o) => {
    if (!attached || attaching || o.controls === false) return;
    const p = structuredClone(state.slots.A);
    shownKey = JSON.stringify([p, origin().base]);
    attached(p);
  });
  changed();
}
