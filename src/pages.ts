// Pages: every screen with a ‹ Back slides in from the right as it opens and back out as it goes.
// Whatever shows or hides a page only sets `hidden`; this watches for it. A leaving page is hidden
// at once (to every check and key), and only drawn while it slides away. Where one page gives way to
// another, only the upper one moves: the new one over the old going on, the old one off the new going back.

const PAGES = ['practice', 'about', 'sync', 'editor', 'time', 'player'] as const;
const EASE = 'cubic-bezier(0.3, 0.7, 0.2, 1)';
const MS = 300;

import { reducedMotion } from './dom.ts';

/** Whether the last place gone to is further on (nav.ts says), or Back. */
let onward = true;
export const going = (on: boolean): void => {
  onward = on;
};

const running = new WeakMap<HTMLElement, Animation>();
function slide(page: HTMLElement, opening: boolean): void {
  running.get(page)?.cancel();
  page.classList.toggle('leaving', !opening);
  page.classList.remove('covered');
  page.classList.add('sliding');
  const frames = reducedMotion()
    ? [{ opacity: 0 }, { opacity: 1 }]
    : [
        { transform: 'translateX(100%)', boxShadow: '0 0 0 rgba(0,0,0,0)' },
        { transform: 'translateX(0)', boxShadow: '-12px 0 32px rgba(0,0,0,0.12)' },
      ];
  const a = page.animate(opening ? frames : frames.slice().reverse(), {
    duration: reducedMotion() ? 120 : MS,
    easing: EASE,
  });
  running.set(page, a);
  const done = (): void => {
    if (running.get(page) !== a) return;
    running.delete(page);
    page.classList.remove('leaving', 'sliding');
  };
  a.onfinish = done;
  a.oncancel = done;
}

const covers = new WeakMap<HTMLElement, number>();
/** A page under one sliding in: still drawn until the page covers it. */
function keepUnder(page: HTMLElement): void {
  page.classList.add('covered');
  clearTimeout(covers.get(page));
  covers.set(
    page,
    window.setTimeout(() => page.classList.remove('covered'), reducedMotion() ? 120 : MS),
  );
}

export function installPages(): void {
  const watch = new MutationObserver((records) => {
    // a page shown and hidden again in one go has not moved: compare its first state with its last
    const first = new Map<HTMLElement, boolean>();
    for (const r of records) {
      const page = r.target as HTMLElement;
      if (!first.has(page)) first.set(page, r.oldValue !== null);
    }
    const moved = [...first].filter(([page, was]) => was !== page.hidden).map(([page]) => page);
    const over = moved.filter((p) => p.id !== 'home' && p.id !== 'player');
    const swap = over.some((p) => p.hidden) && over.some((p) => !p.hidden);
    for (const page of moved) {
      if (swap && over.includes(page) && page.hidden === onward) {
        // the lower of two pages: it stays where it is
        if (page.hidden) keepUnder(page);
        continue;
      }
      if (page.id === 'home') {
        if (page.hidden) keepUnder(page);
      } else slide(page, !page.hidden);
    }
  });
  for (const id of [...PAGES, 'home']) {
    const page = document.getElementById(id);
    if (page) watch.observe(page, { attributes: true, attributeFilter: ['hidden'], attributeOldValue: true });
  }
}
