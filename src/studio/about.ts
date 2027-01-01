// The About page: which build this is, and whose words, letters and stars it shows (src/about.html, put into the page
// by the build). It is a page of the app, so an old app shows its own. DESIGN.md, "About".
import build from 'virtual:build';
import { $, copyButton, el } from '../dom.ts';
import { ICONS } from '../icons.ts';
import { page } from '../pages.ts';
import { list, row } from '../row.ts';
import { stateText } from './state.ts';
import { render, ui } from './ui.ts';

export function showAbout(): void {
  ui.view = 'about';
  render();
  const words = $('about').querySelector('.words');
  if (words) words.scrollTop = 0;
}

/** The build writes each list of sources (scripts/about.ts); here they are drawn as every list is. */
function drawSources(): void {
  for (const ul of $('about').querySelectorAll('ul.sources')) {
    const rows = [...ul.children].map((li) => {
      const a = li.querySelector('a');
      const said = li.querySelector('span')?.textContent;
      if (!a || !said) throw new Error(`about: a source has no link or no words: ${li.textContent}`);
      return row({ name: a.textContent ?? '', href: a.href, say: [el('span', null, said)] });
    });
    ul.replaceWith(list(rows));
  }
}

export function installAbout(): void {
  drawSources();
  page('about', { title: 'About', acts: [], column: '900px', sky: true });
  const date = new Date(build.date).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
  // the build's own line, and the way to what it was made from: that commit, whatever has changed since
  const source = el('a', 'sword', 'Its source');
  source.href = `https://github.com/healtoletgo/bell-and-silence/tree/${build.commit}`;
  source.target = '_blank';
  source.rel = 'noopener';
  source.title = 'This version’s source, on GitHub';
  source.insertAdjacentHTML('afterbegin', ICONS.github);
  const acts = el('div', 'btns');
  acts.append(copyButton('Copy a report', stateText, true), source);
  $('aboutBuild').append(
    el('p', 'aversion', `Version ${build.name}`),
    el('p', null, `Build ${build.build}, ${date}`),
    el('p', 'afull', build.full),
    acts,
    el('p', 'anote', 'All the app keeps: practices, sessions and notes. For when something fails.'),
  );
}
