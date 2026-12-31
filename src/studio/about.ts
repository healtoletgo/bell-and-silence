// The About page: which build this is, and whose words, letters and stars it shows (src/about.html, put into the page
// by the build). It is a page of the app, so an old app shows its own. DESIGN.md, "About".
import build from 'virtual:build';
import { $, copyButton, el } from '../dom.ts';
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
  $('aboutBuild').append(
    el('p', 'aversion', `Version ${build.name}`),
    el('p', null, `Build ${build.build}, ${date}`),
    el('p', 'afull', build.full),
    el(
      'p',
      'anote',
      'The copy button above takes everything the app keeps, your practices, sessions and notes, for when something fails.',
    ),
  );
}
