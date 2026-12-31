// The About page: which build this is, and whose words, letters and stars it shows (src/about.html, put into the page
// by the build). It is a page of the app, so an old app shows its own. DESIGN.md, "About".
import build from 'virtual:build';
import { $, copyButton, el } from '../dom.ts';
import { ICONS } from '../icons.ts';
import { back } from './nav.ts';
import { stateText } from './state.ts';
import { render, ui } from './ui.ts';

export function showAbout(): void {
  ui.view = 'about';
  render();
  $('about').scrollTop = 0;
}

export function installAbout(): void {
  $('aboutBack').addEventListener('click', back);
  $('aboutHead').append(copyButton('Copy the state of the app', stateText));
  const date = new Date(build.date).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
  // the build's own line leads to what it was made from: that commit, whatever has changed since
  const source = el('p', 'afull');
  const link = el('a', null, build.full);
  link.href = `https://github.com/healtoletgo/bell-and-silence/tree/${build.commit}`;
  link.target = '_blank';
  link.rel = 'noopener';
  link.title = "This version's source, on GitHub";
  link.setAttribute('aria-label', `${build.full}: this version's source, on GitHub`);
  link.insertAdjacentHTML('beforeend', ICONS.github);
  source.append(link);
  $('aboutBuild').append(
    el('p', 'aversion', `Version ${build.name}`),
    el('p', null, `Build ${build.build}, ${date}`),
    source,
    el(
      'p',
      'anote',
      'The copy button above takes everything the app keeps, your practices, sessions and notes, for when something fails.',
    ),
  );
}
