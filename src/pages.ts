// Pages: every screen with a ‹ Back slides in from the right as it opens and back out as it goes.
// Whatever shows or hides a page only sets `hidden`; this watches for it. A leaving page is hidden
// at once (to every check and key), and only drawn while it slides away.

const PAGES = ['editor', 'player', 'room', 'workshop'] as const;
const EASE = 'cubic-bezier(0.3, 0.7, 0.2, 1)';
const MS = 300;
const still = window.matchMedia('(prefers-reduced-motion: reduce)');

const running = new WeakMap<HTMLElement, Animation>();
function slide(page: HTMLElement, opening: boolean): void {
  running.get(page)?.cancel();
  page.classList.toggle('leaving', !opening);
  const frames = still.matches
    ? [{ opacity: 0 }, { opacity: 1 }]
    : [
        { transform: 'translateX(100%)', boxShadow: '0 0 0 rgba(0,0,0,0)' },
        { transform: 'translateX(0)', boxShadow: '-12px 0 32px rgba(0,0,0,0.12)' },
      ];
  const a = page.animate(opening ? frames : frames.slice().reverse(), {
    duration: still.matches ? 120 : MS,
    easing: EASE,
  });
  running.set(page, a);
  const done = (): void => {
    if (running.get(page) !== a) return;
    running.delete(page);
    page.classList.remove('leaving');
  };
  a.onfinish = done;
  a.oncancel = done;
}

/** Home, under a page sliding in: still drawn until the page covers it. */
function keepUnder(home: HTMLElement): void {
  home.classList.add('covered');
  window.setTimeout(() => home.classList.remove('covered'), still.matches ? 120 : MS);
}

export function installPages(): void {
  const watch = new MutationObserver((records) => {
    // a page shown and hidden again in one go has not moved: compare its first state with its last
    const first = new Map<HTMLElement, boolean>();
    for (const r of records) {
      const page = r.target as HTMLElement;
      if (!first.has(page)) first.set(page, r.oldValue !== null);
    }
    for (const [page, was] of first) {
      if (was === page.hidden) continue;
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
