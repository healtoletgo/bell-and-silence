// The practice page: what a practice is, how long, and Play; its editor is behind Edit. DESIGN.md,
// "The practice page". It works on the open score (doc.root), as the editor does.
import { $, el, fail } from '../dom.ts';
import { iconButton } from '../icons.ts';
import * as K from '../score/index.ts';
import { openEditor } from './edit.ts';
import { back } from './nav.ts';
import { layOut } from './notation.ts';
import { soundButton } from './player.ts';
import { durationEditor, moreOf, nameDot, pageCtx, redrawPage, shownName } from './sheet.ts';
import { doUndo, needsText, root, S } from './store.ts';

/** Draw the practice page. */
export function renderPractice(): void {
  const host = $('practice');
  redrawPage(host, renderPractice, () => {
    const id = root();
    const head = el('header', 'phead');
    const name = el('h2', 'ptitle', shownName(id));
    const words = el('div', 'pwords');
    const title = el('div', 'pnameline');
    title.append(name);
    const dot = nameDot(id);
    if (dot) title.append(dot);
    words.append(title);
    for (const line of (K.resolve(S, id, 'notes') ?? '').split('\n'))
      if (line.trim()) words.append(el('p', null, line));

    const start = el('div', 'pstart');
    const c = pageCtx(start);
    head.append(iconButton('back', 'Back', back), moreOf(c, name));
    host.append(head, words, start);
    // laid out first: the duration reads what the whole comes to
    try {
      const L = layOut();
      durationEditor(c);
      if (L && !L.fits) start.append(el('p', 'pshort', `Too short to play: this ${needsText(L.required)}.`));
    } catch (err) {
      fail(['work out the times of', name.textContent ?? 'this practice'], err, { label: 'Undo', run: doUndo });
    }
    const edit = el('button', 'pedit', 'Edit');
    edit.type = 'button';
    edit.title = 'Change its name, notes, and what is in it';
    edit.addEventListener('click', () => openEditor(root()));
    const row = el('div', 'pplay');
    row.append(soundButton(id), edit);
    start.append(row);
  });
}
