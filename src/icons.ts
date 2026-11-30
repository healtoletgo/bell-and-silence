// The app's one icon family: line glyphs on a 24 px grid, 1.75 px stroke, round caps and joins,
// in the text colour. Play and pause are filled, as the primary actions they draw.
const line = (d: string): string =>
  `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const solid = (d: string): string => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">${d}</svg>`;

export const ICONS = {
  back: line('<path d="M15 5l-7 7 7 7"/>'),
  close: line('<path d="M6 6l12 12M18 6L6 18"/>'),
  plus: line('<path d="M12 5v14M5 12h14"/>'),
  minus: line('<path d="M5 12h14"/>'),
  play: solid('<path d="M8 5.5v13a.8.8 0 0 0 1.2.7l10.4-6.5a.8.8 0 0 0 0-1.4L9.2 4.8A.8.8 0 0 0 8 5.5z"/>'),
  // a circle's arrow going round (clockwise), open between its head and its tail: from the start again
  restart: line('<path d="M19.39 13.3A7.5 7.5 0 1 1 15.75 5.5"/><path d="M14.7 1.64l1.05 3.86-3.86 1.04"/>'),
  pause: solid('<rect x="6.5" y="5" width="4" height="14" rx="1"/><rect x="13.5" y="5" width="4" height="14" rx="1"/>'),
  copy: line('<rect x="8" y="8" width="11" height="11" rx="2"/><path d="M5 15V7a2 2 0 0 1 2-2h8"/>'),
  save: line('<path d="M7 4h10a1 1 0 0 1 1 1v15l-6-4-6 4V5a1 1 0 0 1 1-1z"/>'),
  undo: line('<path d="M9 7L5 11l4 4"/><path d="M5 11h9a5 5 0 0 1 0 10h-2"/>'),
} as const;
export type IconName = keyof typeof ICONS;

/** Fill every element marked `data-icon` in the page with its icon. */
export function paintIcons(root: ParentNode = document): void {
  for (const n of root.querySelectorAll<HTMLElement>('[data-icon]')) {
    const name = n.dataset['icon'] as IconName;
    if (ICONS[name]) n.innerHTML = ICONS[name];
  }
}

/** A button showing only an icon, named for screen readers and on hover. */
export function iconButton(name: IconName, label: string, onClick: () => void, cls = 'iconbtn'): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = cls;
  b.innerHTML = ICONS[name];
  b.setAttribute('aria-label', label);
  b.title = label;
  b.addEventListener('click', onClick);
  return b;
}
