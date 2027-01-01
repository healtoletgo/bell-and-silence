// Pages: page() is the one shell every page has (its section, label, column, ground and head), and no
// other code makes a page's head. Every page with a ‹ Back slides in from the right as it opens and back
// out as it goes. Whatever shows or hides a page only sets `hidden`; this watches for it. A leaving page is hidden
// at once (to every check and key), and only drawn while it slides away. Where one page gives way to
// another, only the upper one moves: the new one over the old going on, the old one off the new going back.

const PAGES = ['practice', 'about', 'sync', 'editor', 'time', 'player'] as const;
const EASE = 'cubic-bezier(0.3, 0.7, 0.2, 1)';
const MS = 300;

import { el, reducedMotion } from './dom.ts';
import { iconButton } from './icons.ts';

/** The pages that have a head: all but the player. */
export type View = 'home' | 'practice' | 'editor' | 'time' | 'sync' | 'about';
/** A name typed in place: the field's value, what stands in it when empty, its hint, and what keeps it. */
export interface Rename {
  value: string;
  placeholder: string;
  hint: string;
  set(value: string): void;
}
export interface PageOpts {
  title: string;
  /** one quiet line under the title */
  line?: string;
  /** what a screen reader calls the page, where that is not its title */
  label?: string;
  /** false: no Back (Home) */
  back?: boolean;
  /** the title is a name to type in */
  rename?: Rename;
  /** the name's thing is changed: the dot beside it, and what it says */
  changed?: string | null;
  /** a search field in the title's place, hidden until asked for */
  find?: { label: string };
  /** the app's own mark before the title (Home) */
  mark?: boolean;
  /** the signs at the right */
  acts: readonly HTMLElement[];
  /** how wide the words under the head are */
  column: string;
  /** a page of words: the sky lies behind it, and moves at half the words' speed as they scroll */
  sky?: true;
}
export interface Page {
  section: HTMLElement;
  head: HTMLElement;
  back: HTMLButtonElement | null;
  /** where the name stands: the title's words, or the field that renames it */
  name: HTMLElement;
  line: HTMLParagraphElement;
  find: HTMLInputElement | null;
  /** a page with a sky: where its words go, and what scrolls them */
  body: HTMLElement | null;
  say(title: string, line: string): void;
}

const MARK =
  '<svg viewBox="0 0 100 72" aria-hidden="true"><path d="M8 34H92A42 38 0 0 1 8 34Z" fill="var(--mark)" /><circle cx="50" cy="13" r="12" fill="var(--gilded)" /></svg>';

export function nameField(r: Rename): HTMLInputElement {
  const inp = el('input', 'sname');
  inp.type = 'text';
  inp.value = r.value;
  inp.placeholder = r.placeholder;
  inp.setAttribute('aria-label', 'Name');
  inp.title = r.hint;
  inp.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') inp.blur();
  });
  inp.addEventListener('change', () => r.set(inp.value.trim()));
  return inp;
}

/** How far the sky can go, and how much of the words' way it takes (styles.css says the same). */
const REACH = 1800;
const DRIFT = 0.5;
/** A few stars: by night at the top, where it is deepest; by day at the very foot, where dusk comes. */
function stars(cls: string, strength: (y: number) => number): string {
  let n = 7;
  const next = (): number => {
    n = (n * 16807) % 2147483647;
    return n / 2147483647;
  };
  const dots = Array.from({ length: 48 }, () => {
    const y = next();
    const x = next();
    return `<circle cx="${(x * 100).toFixed(1)}%" cy="${(y * 100).toFixed(1)}%" r="${(0.5 + next() * 0.8).toFixed(2)}" opacity="${((0.12 + next() * 0.16) * strength(y)).toFixed(2)}" />`;
  });
  return `<svg class="${cls}">${dots.join('')}</svg>`;
}
/** The sky and the one scroller, made once: what the section already holds goes into the words. */
function skied(section: HTMLElement): HTMLElement {
  const made = section.querySelector<HTMLElement>(':scope > .words > .col');
  if (made) return made;
  section.classList.add('skied');
  const sky = el('div', 'sky');
  sky.setAttribute('aria-hidden', 'true');
  sky.innerHTML = stars('lit', (y) => 1 - y) + stars('first', (y) => y * 3.2);
  const words = el('div', 'words');
  const body = el('div', 'col');
  body.append(...section.childNodes);
  words.append(body);
  section.append(sky, words);
  // where a browser has no scroll timelines, the same move by hand
  if (!CSS.supports('animation-timeline: scroll()'))
    words.addEventListener(
      'scroll',
      () => {
        sky.style.transform = reducedMotion() ? '' : `translateY(${-Math.min(REACH, words.scrollTop * DRIFT)}px)`;
      },
      { passive: true },
    );
  return body;
}

/** A part of a page of words: its name (beside it on a wide window, over it otherwise), then what is in
 * it. `wide`: the name is only said where it stands beside. */
export function part(title: string, nodes: readonly Node[], wide = false): HTMLElement {
  const s = el('section', 'part');
  if (title) s.append(el('h3', wide ? 'wideonly' : null, title));
  s.append(...nodes);
  return s;
}

/**
 * Make a page's shell, or make its head again: the section (in page.html, with the page's own body) gets
 * its label and column, and its head is put first, or where the head it had stands.
 */
export function page(view: View, o: PageOpts): Page {
  const section = document.getElementById(view);
  if (!section) throw new Error(`the page has no section #${view}`);
  section.classList.add('page');
  section.setAttribute('aria-label', o.label ?? o.title);
  section.style.setProperty('--words', o.column);
  const body = o.sky ? skied(section) : null;

  const head = el('header', 'head');
  const backButton = o.back === false ? null : iconButton('back', 'Back', goBack);
  const h = el('h2');
  if (o.mark) h.insertAdjacentHTML('beforeend', MARK);
  const name = o.rename ? nameField(o.rename) : el('span', 'hname', o.title);
  h.append(name);
  if (o.changed) {
    const dot = el('span', 'dirty');
    dot.title = o.changed;
    h.append(dot);
  }
  const line = el('p', null, o.line ?? '');
  const words = el('div', 'htitle');
  words.append(h, line);
  let find: HTMLInputElement | null = null;
  if (o.find) {
    find = el('input', 'tq');
    find.type = 'search';
    find.placeholder = o.find.label;
    find.setAttribute('aria-label', o.find.label);
    find.autocomplete = 'off';
    find.autocapitalize = 'off';
    find.enterKeyHint = 'search';
    find.hidden = true;
  }
  head.append(...[backButton, words, find].filter((x) => x !== null), ...o.acts);
  const old = section.querySelector('header.head');
  const held = !!old?.contains(document.activeElement);
  if (old) old.replaceWith(head);
  else if (body) section.querySelector(':scope > .words')?.before(head);
  else section.prepend(head);
  // a head made again keeps the keyboard's place
  if (held) focusTitle(section);
  const say = (title: string, said: string): void => {
    // written only when it changes: a live region says it again otherwise
    if (name.textContent !== title) name.textContent = title;
    if (line.textContent !== said) line.textContent = said;
  };
  return { section, head, back: backButton, name, line, find, body, say };
}

/** The focus to a page's title, where a person who uses the keyboard or hears the page begins. */
export function focusTitle(section: HTMLElement): void {
  const title = section.querySelector<HTMLElement>('.head h2');
  if (title) title.tabIndex = -1;
  title?.focus({ preventScroll: true });
}

/** Back, as the app does it (nav.ts, which also says which way was gone: so it is handed in, not imported). */
let back: (() => void) | undefined;
const goBack = (): void => {
  if (!back) throw new Error('Back was pressed before the pages were installed');
  back();
};
/** Whether the last place gone to is further on (nav.ts says), or Back. */
let onward = true;
export const going = (on: boolean): void => {
  onward = on;
};

const running = new WeakMap<HTMLElement, Animation>();
function slide(node: HTMLElement, opening: boolean): void {
  running.get(node)?.cancel();
  node.classList.toggle('leaving', !opening);
  node.classList.remove('covered');
  node.classList.add('sliding');
  const frames = reducedMotion()
    ? [{ opacity: 0 }, { opacity: 1 }]
    : [
        { transform: 'translateX(100%)', boxShadow: '0 0 0 rgba(0,0,0,0)' },
        { transform: 'translateX(0)', boxShadow: '-12px 0 32px rgba(0,0,0,0.12)' },
      ];
  const a = node.animate(opening ? frames : frames.slice().reverse(), {
    duration: reducedMotion() ? 120 : MS,
    easing: EASE,
  });
  running.set(node, a);
  const done = (): void => {
    if (running.get(node) !== a) return;
    running.delete(node);
    node.classList.remove('leaving', 'sliding');
  };
  a.onfinish = done;
  a.oncancel = done;
}

const covers = new WeakMap<HTMLElement, number>();
/** A node under one sliding in: still drawn until the node covers it. */
function keepUnder(node: HTMLElement): void {
  node.classList.add('covered');
  clearTimeout(covers.get(node));
  covers.set(
    node,
    window.setTimeout(() => node.classList.remove('covered'), reducedMotion() ? 120 : MS),
  );
}

export function installPages(goingBack: () => void): void {
  back = goingBack;
  const watch = new MutationObserver((records) => {
    // a node shown and hidden again in one go has not moved: compare its first state with its last
    const first = new Map<HTMLElement, boolean>();
    for (const r of records) {
      const node = r.target as HTMLElement;
      if (!first.has(node)) first.set(node, r.oldValue !== null);
    }
    const moved = [...first].filter(([node, was]) => was !== node.hidden).map(([node]) => node);
    const over = moved.filter((p) => p.id !== 'home' && p.id !== 'player');
    const swap = over.some((p) => p.hidden) && over.some((p) => !p.hidden);
    for (const node of moved) {
      if (swap && over.includes(node) && node.hidden === onward) {
        // the lower of two pages: it stays where it is
        if (node.hidden) keepUnder(node);
        continue;
      }
      if (node.id === 'home') {
        if (node.hidden) keepUnder(node);
      } else slide(node, !node.hidden);
    }
    // what was pressed went with its page: the one shown takes the focus, at its title, unless something in it has it
    const shown = moved.find((p) => !p.hidden);
    if (shown && !shown.contains(document.activeElement)) focusTitle(shown);
  });
  for (const id of [...PAGES, 'home']) {
    const node = document.getElementById(id);
    if (node) watch.observe(node, { attributes: true, attributeFilter: ['hidden'], attributeOldValue: true });
  }
}
