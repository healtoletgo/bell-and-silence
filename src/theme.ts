// Day and night: one setting. It decides the app's colours and the half of the circle a session
// plays (circle.ts). The head's script sets it before the first paint (kept, or else the
// device's); from then on this is the only thing that changes it, and only the switch does.
import { fail, noteError, reducedMotion } from './dom.ts';

export type Theme = 'day' | 'night';
/** Where the choice is kept. The head's script (head.html) reads the same key. */
const KEY = 'bellsilence.theme';

export const theme = (): Theme => (document.documentElement.dataset['theme'] === 'day' ? 'day' : 'night');

/** What covers the page's top now (the player, while it shows); null: the page itself. */
let cover: HTMLElement | null = null;
/** `el` now covers the page's top (the player opening), or null: nothing does. The colour follows. */
export function coverTop(el: HTMLElement | null): void {
  cover = el;
  themeColor();
}
/**
 * Say the colour at the top of the window (theme-color, the web's word for it: a browser tints its
 * bar with it, the desktop shell its window buttons' strip). It is read from what is there: the
 * cover's background, else the page's (--bg); never a second list of colours.
 */
export function themeColor(): void {
  const c = cover
    ? getComputedStyle(cover).backgroundColor
    : (skyTop() ?? getComputedStyle(document.documentElement).getPropertyValue('--bg').trim());
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (meta && c && meta.content !== c) meta.content = c;
}

/** The colour at the top of the sky that Home, a practice's page or a page of words shows; null on a
 * page with none. */
function skyTop(): string | null {
  if (document.querySelector('.skied:not([hidden])'))
    return getComputedStyle(document.documentElement).getPropertyValue('--sky-top').trim();
  const sky = document.querySelector<HTMLCanvasElement>(
    '#home:not([hidden]) > canvas.hsky, #practice:not([hidden]) > canvas.pscene',
  );
  if (!sky?.width) return null;
  try {
    const [r, g, b, a] = sky.getContext('2d')?.getImageData(sky.width >> 1, 0, 1, 1).data ?? [];
    return a === 255 ? `rgb(${r}, ${g}, ${b})` : null;
  } catch (err) {
    // a scene with a picture whose pixels may not be read: the page's own colour stands
    noteError('read the colour of the sky', err);
    return null;
  }
}

const listeners: (() => void)[] = [];
/** Run after the theme changes (pictures drawn in it redraw). */
export const onTheme = (f: () => void): void => {
  listeners.push(f);
};

/** Change to `t` and keep it: the whole page fades from one to the other. */
export function setTheme(t: Theme): void {
  try {
    localStorage.setItem(KEY, t);
  } catch (err) {
    fail('keep day or night for your next visit', err);
  }
  const apply = (): void => {
    document.documentElement.dataset['theme'] = t;
    themeColor();
    for (const f of listeners) f();
  };
  const doc = document as Document & { startViewTransition?: (f: () => void) => unknown };
  if (doc.startViewTransition && !reducedMotion()) doc.startViewTransition(apply);
  else apply();
}

/** Where a session's sky is on the circle at `progress` (0..1): Day plays 0 to ½, Night ½ to 1. */
export const circleAt = (t: Theme, progress: number): number => (t === 'night' ? 0.5 : 0) + progress / 2;
