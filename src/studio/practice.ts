// The practice page: what a practice is, how long, and Play; its editor is behind Edit. DESIGN.md,
// "The practice page". It works on the open score (doc.root), as the editor does.

import { $, el, fail } from '../dom.ts';
import { readDeviceVolume } from '../native-sit.ts';
import { page } from '../pages.ts';
import * as K from '../score/index.ts';
import { themeColor } from '../theme.ts';
import { openEditor } from './edit.ts';
import { arcMarks, darkScene, footOf, paintStill, type Shape, shapeOf } from './look.ts';
import { layOut } from './notation.ts';
import { resumeOf, soundButton } from './player.ts';
import { bellsSaid } from './ringing.ts';
import { changedSaid, durationEditor, moreOf, pageCtx, redrawPage, shownName } from './sheet.ts';
import { doUndo, needsText, root, S } from './store.ts';
import { hushSample, type Sounds, soundsOf, type Volumes, volumesFor } from './volumes.ts';
import { warmUpChoice } from './warm-up.ts';

/** The speaker and its sliders, as in the player: made once, and kept as the page is drawn again. */
let volumes: Volumes | null = null;
/** what the practice here sounds; null: not known, or the page is not open */
let sounds: Sounds | null = null;
/** the practice the page stands on; null: it is not open */
let here: string | null = null;
/** The page is left, by any way: its sliders are put away, and a sample does not ring on elsewhere. */
export function leavePractice(): void {
  if (here === null) return;
  here = null;
  sounds = null;
  volumes?.close();
  hushSample();
}

/** Draw the practice page. */
export function renderPractice(): void {
  const host = $('practice');
  volumes ??= volumesFor({ place: host, id: 'pVolumes', sounds: () => sounds, plays: () => false });
  const { sign, panel, hint, open, close } = volumes;
  // opened, not drawn again as it changes
  if (here !== root()) {
    leavePractice();
    here = root();
    readDeviceVolume();
  }
  redrawPage(host, renderPractice, () => {
    const id = root();
    const words = el('div', 'pwords');
    for (const line of (K.resolve(S, id, 'notes') ?? '').split('\n'))
      if (line.trim()) words.append(el('p', null, line));

    const start = el('div', 'pstart');
    const c = pageCtx(start);
    const head = page('practice', {
      title: shownName(id),
      label: 'Practice',
      changed: changedSaid(id),
      acts: [],
      column: '512px',
    });
    // its … asks for a name where the name stands
    head.head.append(moreOf(c, head.name));
    host.append(words, start);
    // laid out first: the duration reads what the whole comes to
    sounds = null;
    try {
      const sh = shapeOf(id);
      sounds = soundsOf(sh.events);
      start.append(...figureOf(sh, host));
      const L = layOut();
      durationEditor(c);
      start.append(warmUpChoice());
      if (L && !L.fits) start.append(el('p', 'pshort', `Too short to play: this ${needsText(L.required)}.`));
    } catch (err) {
      fail(['work out the times of', shownName(id)], err, { label: 'Undo', run: doUndo });
    }
    const more = resumeOf(id);
    if (more) {
      const b = el('button', 'scenepill presume', `Resume at ${K.fmtSeconds(Math.round(more.at))}`);
      b.type = 'button';
      b.title = 'Play on from where you ended it';
      b.addEventListener('click', () => {
        close();
        more.run();
      });
      start.append(b);
    }
    const edit = el('button', 'scenepill pedit', 'Edit');
    edit.type = 'button';
    edit.title = 'Change its name, notes, and what is in it';
    edit.addEventListener('click', () => openEditor(root()));
    const row = el('div', 'pplay');
    const play = soundButton(id);
    play.addEventListener('click', close);
    row.append(play, edit);
    start.append(row);
    open();
    host.append(panel, sign, hint);
  });
}

/** What the practice is in time, drawn large over its own scene, behind Duration and Play. */
function figureOf(sh: Shape, host: HTMLElement): HTMLElement[] {
  const box = el('div', 'pfigure');
  box.setAttribute('aria-hidden', 'true');
  host.classList.toggle('dark', darkScene(sh.scene));
  document.documentElement.style.setProperty('--foot', `${footOf(sh.scene) * 100}vh`);
  const cv = el('canvas', 'pscene');
  host.prepend(cv);
  paintStill(cv, sh.scene ?? { draw: 'colour', colour: [8, 11, 20] }, host.clientWidth, host.clientHeight);
  themeColor();
  box.innerHTML = `<svg viewBox="0 0 360 172" fill="none" stroke="currentColor" stroke-linecap="round">${arcMarks(sh, 180, 164, 164, 150, 5)}</svg>`;
  return [box, el('span', 'sronly', bellsSaid(sh.bells, sh.len))];
}
