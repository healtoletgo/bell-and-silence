// The practice page: what a practice is, how long, and Play; its editor is behind Edit. DESIGN.md,
// "The practice page". It works on the open score (doc.root), as the editor does.

import { $, el, fail } from '../dom.ts';
import { page } from '../pages.ts';
import * as K from '../score/index.ts';
import { themeColor } from '../theme.ts';
import { openEditor } from './edit.ts';
import { arcMarks, darkScene, footOf, paintStill, shapeOf } from './look.ts';
import { layOut } from './notation.ts';
import { soundButton } from './player.ts';
import { bellsSaid } from './ringing.ts';
import { changedSaid, durationEditor, moreOf, pageCtx, redrawPage, shownName } from './sheet.ts';
import { doUndo, needsText, root, S } from './store.ts';

/** Draw the practice page. */
export function renderPractice(): void {
  const host = $('practice');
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
    try {
      start.append(...figureOf(id, host));
      const L = layOut();
      durationEditor(c);
      if (L && !L.fits) start.append(el('p', 'pshort', `Too short to play: this ${needsText(L.required)}.`));
    } catch (err) {
      fail(['work out the times of', shownName(id)], err, { label: 'Undo', run: doUndo });
    }
    const edit = el('button', 'scenepill pedit', 'Edit');
    edit.type = 'button';
    edit.title = 'Change its name, notes, and what is in it';
    edit.addEventListener('click', () => openEditor(root()));
    const row = el('div', 'pplay');
    row.append(soundButton(id), edit);
    start.append(row);
  });
}

/** What the practice is in time, drawn large over its own scene, behind Duration and Play. */
function figureOf(id: string, host: HTMLElement): HTMLElement[] {
  const sh = shapeOf(id);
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
