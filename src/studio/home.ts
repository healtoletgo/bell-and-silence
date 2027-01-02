// Home: the practices and the bells, to start things from: the catalog as the whole page, with its
// head (the brand, Time, Undo, day or night). The sessions are Time's (time.ts). DESIGN.md, "Home is the practices".

import { $, el } from '../dom.ts';
import { APP_PAGE } from '../link.ts';
import { shell } from '../native.ts';
import { list } from '../row.ts';
import * as K from '../score/index.ts';
import { themeColor } from '../theme.ts';
import { catalogRow, changedDraft, renderList } from './catalog.ts';
import { open, openNew } from './edit.ts';
import { paintSky, ridge } from './look.ts';
import { importBell } from './sheet.ts';
import { baseOf, doc, isDraft, S } from './store.ts';
import { render, ui } from './ui.ts';

/** Show Home. */
export function showHome(): void {
  ui.view = 'home';
  render();
}
/** In a browser: that there is an app, under everything else, and the page that says how to have it (src/app.html). */
function getTheApp(): HTMLElement {
  const p = el('p', 'getapp', 'On iPhone and Android too, for early testers. ');
  const a = el('a', null, 'Get the app');
  a.href = APP_PAGE;
  a.target = '_blank';
  a.rel = 'noopener';
  p.append(a);
  return p;
}
/** Draw Home: the catalog. */
export function renderHome(): void {
  const sheet = $('homeSheet');
  sheet.classList.add('open');
  sheet.textContent = '';
  catalogPage(sheet);
  if (!shell) sheet.appendChild(getTheApp());
  land(sheet);
}
/** The sky behind the list, and the land under it, where the bells are. */
function land(sheet: HTMLElement): void {
  const home = $('home');
  let cv = home.querySelector<HTMLCanvasElement>('canvas.hsky');
  if (!cv) {
    cv = el('canvas', 'hsky');
    // the list pulled up past its end shows what is behind it: there, land, as high as the land on the screen
    const under = el('div', 'hland');
    const rise = (): void => {
      const top = sheet.querySelector('.c-bell')?.getBoundingClientRect().top ?? Number.POSITIVE_INFINITY;
      under.style.height = `${Math.max(0, Math.min(home.clientHeight, home.getBoundingClientRect().bottom - top))}px`;
    };
    sheet.addEventListener('scroll', rise, { passive: true });
    // turned, or its list another length: the land starts elsewhere
    new ResizeObserver(rise).observe(home);
    home.prepend(cv, under);
  }
  paintSky(cv, home.clientWidth, home.clientHeight);
  themeColor();
  sheet.querySelector('.c-bell')?.before(ridge());
}
/**
 * The catalog: the draft you were changing, then the practices and the bells, each with its sound at
 * its right (Play, Strike); a tap opens it as the page; + on Practices, a new one.
 */
function catalogPage(sheet: HTMLElement): void {
  const cont = continuePart();
  if (cont) sheet.appendChild(cont);
  const box = el('div', 'clist');
  sheet.appendChild(box);
  renderList(box, {
    sections: ['practice', 'bell'],
    tap: (id) => open(id),
    sound: true,
    brief: true,
    changed: changedDraft,
    plus: {
      practice: {
        title: 'A new practice: a bell, a silence that fills, a bell',
        tap: openNew,
      },
      bell: { title: 'A bell from a file', tap: () => importBell(open) },
    },
  });
}

/**
 * Continue: the draft last open, a part of its own with its one row (its name, its length with the dot
 * of changes not saved, its Play): a tap opens it, Play plays it.
 */
function continuePart(): HTMLElement | null {
  const cont = doc.root;
  if (!(cont && K.get(S, cont) && isDraft(cont) && K.isModified(S, cont))) return null;
  const base = baseOf(cont);
  const r = catalogRow(
    K.get(S, base) ? base : cont,
    { tap: () => open(cont), sound: true, brief: true, changed: () => cont },
    // its name, as the draft's own is
    K.resolve(S, base, 'name') || K.displayName(S, cont),
  );
  const box = el('section', 'cpart continue');
  const h = el('h4', 'csec');
  h.append(el('span', 'csectitle', 'Continue'));
  box.append(h, list([r]));
  return box;
}
