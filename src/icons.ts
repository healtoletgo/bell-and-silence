// The app's one icon family: line glyphs on a 24 px grid, 1.75 px stroke, round caps and joins,
// in the text colour. Play and pause are filled, as the primary actions they draw.
const line = (d: string): string =>
  `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const solid = (d: string): string => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">${d}</svg>`;

/** The sun: a disc and its rays. */
export const SUN_ICON = line(
  '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
);
/** The moon in `phase` (0 new, ½ full): its outline faint, its lit part filled, lit on the right while it waxes. */
export function moonIcon(phase: number): string {
  const r = 8;
  const k = Math.cos(2 * Math.PI * (phase < 0.5 ? phase : 1 - phase));
  // the lit half's rim, then back along the terminator: bulging out while a crescent, in once gibbous
  const lit = `M12 ${12 - r}A${r} ${r} 0 0 1 12 ${12 + r}A${Math.max(0.01, Math.abs(k) * r).toFixed(2)} ${r} 0 0 ${k > 0 ? 0 : 1} 12 ${12 - r}Z`;
  const flip = phase < 0.5 ? '' : ' transform="matrix(-1 0 0 1 24 0)"';
  return `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="${r}" fill="none" stroke="currentColor" stroke-width="1.5" opacity="0.45"/><path d="${lit}" fill="currentColor"${flip}/></svg>`;
}

/** The bell, as one bowl and its striker: Strike's icon and every bell's glyph in the score (notation.ts). */
export const BELL = '<path d="M4 11h16a8 7 0 0 1-16 0zM9 20h6M14 6l4-3"/>';

export const ICONS = {
  back: line('<path d="M15 5l-7 7 7 7"/>'),
  find: line('<path d="M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13ZM15.5 15.5 21 21"/>'),
  close: line('<path d="M6 6l12 12M18 6L6 18"/>'),
  plus: line('<path d="M12 5v14M5 12h14"/>'),
  pen: line('<path d="M14.5 5.5l4 4L8 20H4v-4zM12.5 7.5l4 4"/>'),
  scan: line(
    '<path d="M4 8.5V6a2 2 0 0 1 2-2h2.5M15.5 4H18a2 2 0 0 1 2 2v2.5M20 15.5V18a2 2 0 0 1-2 2h-2.5M8.5 20H6a2 2 0 0 1-2-2v-2.5M7.5 12h9"/>',
  ),
  more: solid('<circle cx="5.5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="18.5" cy="12" r="1.7"/>'),
  check: line('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
  choose: line('<path d="M7 10l5 5 5-5"/>'),
  minus: line('<path d="M5 12h14"/>'),
  play: solid('<path d="M8 5.5v13a.8.8 0 0 0 1.2.7l10.4-6.5a.8.8 0 0 0 0-1.4L9.2 4.8A.8.8 0 0 0 8 5.5z"/>'),
  // a circle's arrow going round (clockwise), open between its head and its tail: from the start again
  restart: line('<path d="M19.39 13.3A7.5 7.5 0 1 1 15.75 5.5"/><path d="M14.7 1.64l1.05 3.86-3.86 1.04"/>'),
  pause: solid('<rect x="6.5" y="5" width="4" height="14" rx="1"/><rect x="13.5" y="5" width="4" height="14" rx="1"/>'),
  copy: line('<rect x="8" y="8" width="11" height="11" rx="2"/><path d="M5 15V7a2 2 0 0 1 2-2h8"/>'),
  // to a file (Export): an arrow up out of a tray
  out: line('<path d="M12 15V3.5M7.5 8L12 3.5 16.5 8M5 13v6.5h14V13"/>'),
  save: line('<path d="M7 4h10a1 1 0 0 1 1 1v15l-6-4-6 4V5a1 1 0 0 1 1-1z"/>'),
  undo: line('<path d="M9 7L5 11l4 4"/><path d="M5 11h9a5 5 0 0 1 0 10h-2"/>'),
  // a bell (the score's glyph for one): Strike
  bell: line(BELL),
  /* Do Not Disturb: a circle with a bar */
  quiet: line('<circle cx="12" cy="12" r="8.5"/><path d="M7.5 12h9"/>'),
  /* Vibration: a phone that trembles */
  vibrate: line(
    '<rect x="8" y="4" width="8" height="16" rx="2"/><path d="M4.5 8.5v7M1.8 10.5v3M19.5 8.5v7M22.2 10.5v3"/>',
  ),
  // one step of a session's rating: a five-pointed star, outlined; filled (by its class) up to the rating
  rating: line('<path d="M12 3.6l2.55 5.17 5.7.83-4.12 4.02.97 5.68L12 16.62l-5.1 2.68.97-5.68L3.75 9.6l5.7-.83z"/>'),
  // what a device is (Devices): a computer, a phone, a tablet, a browser's window
  computer: line('<rect x="4" y="5" width="16" height="11" rx="1.5"/><path d="M2 19.5h20"/>'),
  phone: line('<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>'),
  tablet: line('<rect x="4.5" y="2.5" width="15" height="19" rx="2"/><path d="M11 18.5h2"/>'),
  heart: line('<path d="M12 20s-7.5-4.6-7.5-10A4.2 4.2 0 0 1 12 7.4 4.2 4.2 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"/>'),
  // a file from here (Import): an arrow down into a tray
  into: line('<path d="M12 3.5V15M7.5 10.5L12 15l4.5-4.5M5 13v6.5h14V13"/>'),
  sync: line(
    '<path d="M19 10a7 7 0 0 0-12.6-3.4M5 14a7 7 0 0 0 12.6 3.4"/><path d="M6 3.5v3.3h3.3M18 20.5v-3.3h-3.3"/>',
  ),
  privacy: line(
    '<rect x="5.5" y="10.5" width="13" height="9.5" rx="1.5"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>',
  ),
  // GitHub's own mark, solid as theirs is
  github:
    '<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/></svg>',
  about: line('<circle cx="12" cy="12" r="8.5"/><path d="M12 11.2v5M12 7.9h.01"/>'),
  browser: line('<rect x="3" y="4.5" width="18" height="15" rx="2"/><path d="M3 9h18M6 6.8h.01M8.5 6.8h.01"/>'),
  // a question, drawn in the icons' line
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
