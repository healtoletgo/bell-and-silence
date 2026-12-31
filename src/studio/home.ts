// Home: the practices and the bells, to start things from: the catalog as the whole page, with its
// head (the brand, Time, Undo, day or night). Devices (from ⋯) takes the page's place and Close
// returns. The day's sessions are Time's (time.ts). DESIGN.md, "Home is the practices".

import { $, el } from '../dom.ts';
import { iconButton } from '../icons.ts';
import { shell } from '../native.ts';
import * as K from '../score/index.ts';
import { themeColor } from '../theme.ts';
import { changedDraft, renderList, row } from './catalog.ts';
import { devicesLeft, devicesOpened, devicesPage } from './devices.ts';
import { open, openNew } from './edit.ts';
import { paintSky, ridge } from './look.ts';
import { importBell } from './sheet.ts';
import { baseOf, doc, isDraft, S } from './store.ts';
import { render, ui } from './ui.ts';

/** What Home shows: the catalog, or Devices (devices.ts), from ⋯. */
let devices = false;

/** Show Home. */
export function showHome(): void {
  ui.view = 'home';
  devices = false;
  render();
}
/** Devices, from Home's ⋯: the page shows your devices. */
export function showDevices(): void {
  devices = true;
  render();
  devicesOpened();
}
/** In a browser: that there is an app, under everything else, and the page that says how to have it (src/app.html). */
function getTheApp(): HTMLElement {
  const p = el('p', 'getapp', 'On iPhone and Android too, for early testers. ');
  const a = el('a', null, 'Get the app');
  a.href = 'https://bell.healtoletgo.com/app/';
  a.target = '_blank';
  a.rel = 'noopener';
  p.append(a);
  return p;
}
/** Draw Home: the catalog, or Devices. */
export function renderHome(): void {
  const sheet = $('homeSheet');
  sheet.classList.add('open');
  sheet.textContent = '';
  sheet.classList.remove('devices');
  if (!devices) devicesLeft();
  if (devices)
    devicesPage(
      sheet,
      iconButton('close', 'Close', () => {
        devices = false;
        render();
      }),
    );
  else {
    catalogPage(sheet);
    if (!shell) sheet.appendChild(getTheApp());
  }
  land(sheet);
}
/** The sky behind the list, and the land under it, where the bells are. */
function land(sheet: HTMLElement): void {
  const home = $('home');
  let cv = home.querySelector<HTMLCanvasElement>('canvas.hsky');
  if (!cv) {
    cv = el('canvas', 'hsky');
    home.prepend(cv);
  }
  paintSky(cv, home.clientWidth, home.clientHeight);
  themeColor();
  sheet.querySelector('.c-bell')?.before(ridge());
}
/**
 * The catalog: the draft you were changing, then the practices and the bells, each with its sound at
 * its right (Play, Strike); a tap opens it as the page; + on Practices, a new one. Home's page and
 * Time's sheet floor are this one drawing; `lower` is given where the sheet can be lowered to its head
 * (Time, upright): its head is a grab that lowers it and raises it again.
 */
export function catalogPage(sheet: HTMLElement, lower?: { down: boolean; toggle: () => void }): void {
  if (lower) {
    const head = el('div', 'shead');
    const grab = el('button', 'grab');
    grab.type = 'button';
    const said = lower.down ? 'Raise the practices' : 'Lower the practices';
    grab.title = said;
    grab.setAttribute('aria-label', said);
    grab.append(el('span', 'grabword', 'Practices and bells'));
    grab.setAttribute('aria-expanded', String(!lower.down));
    grab.addEventListener('click', lower.toggle);
    head.appendChild(grab);
    sheet.appendChild(head);
  }
  const cont = continueButton();
  if (cont) sheet.appendChild(cont);
  const list = el('div', 'clist');
  sheet.appendChild(list);
  renderList(list, {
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
 * The draft last open, a row as every other is (its glyph, its name, its notes, its length with the
 * dot of changes not saved, its Play), Continue above its name, on its own ground: a tap opens it,
 * Play plays it.
 */
function continueButton(): HTMLElement | null {
  const cont = doc.root;
  if (!(cont && K.get(S, cont) && isDraft(cont) && K.isModified(S, cont))) return null;
  const base = baseOf(cont);
  const r = row(K.get(S, base) ? base : cont, { tap: () => open(cont), sound: true, brief: true, changed: () => cont });
  r.classList.add('continue');
  // its name, as the draft's own is; Continue said above it, small, in the dot's colour: what you
  // were doing with it, not part of its name
  const name = r.querySelector('.cname');
  if (name?.firstChild) name.firstChild.textContent = K.resolve(S, base, 'name') || K.displayName(S, cont);
  name?.before(el('span', 'ckicker', 'Continue'));
  return r;
}
