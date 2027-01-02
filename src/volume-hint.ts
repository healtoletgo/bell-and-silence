// The volume hint: where this phone is silent and a practice would be missed for it, the black of its edge swells
// in beside the real Volume Up button, with a small speaker in it. A picture, which takes no taps: the words are the
// speaker's (studio/volumes.ts). No system says where its buttons are, so each model's are written here; on a model
// that is not, nothing is drawn, since a hint at the wrong place is worse than none.
import { el } from './dom.ts';
import { deviceModel } from './native-sit.ts';

/** mm, from Apple's dimensional drawings (developer.apple.com/accessories/dimensional-drawings): from the phone's top
 * to the middle of Volume Up, from its top to the picture's, and the picture's height. All are on the left side. */
type Body = readonly [up: number, top: number, height: number];
const BODIES: Record<string, Body> = {
  'iPhone13,1': [36.68, 3.27, 124.96], // 12 mini
  'iPhone13,2': [39.31, 3.47, 139.77], // 12
  'iPhone13,3': [39.31, 3.47, 139.77], // 12 Pro
  'iPhone13,4': [46.65, 3.47, 153.9], // 12 Pro Max
  'iPhone14,4': [36.68, 3.27, 124.96], // 13 mini
  'iPhone14,5': [45.53, 3.47, 139.77], // 13
  'iPhone14,2': [45.53, 3.47, 139.77], // 13 Pro
  'iPhone14,3': [45.53, 3.47, 153.9], // 13 Pro Max
  'iPhone14,6': [34.56, 17.19, 104.05], // SE, 3rd generation
  'iPhone14,7': [45.43, 3.47, 139.77], // 14
  'iPhone14,8': [45.43, 3.47, 153.9], // 14 Plus
  'iPhone15,2': [44.59, 3.19, 141.09], // 14 Pro
  'iPhone15,3': [44.59, 3.19, 154.34], // 14 Pro Max
  'iPhone15,4': [46.27, 3.27, 141.09], // 15
  'iPhone15,5': [45.39, 3.27, 154.34], // 15 Plus
  'iPhone16,1': [45.22, 2.76, 141.09], // 15 Pro
  'iPhone16,2': [45.22, 2.76, 154.34], // 15 Pro Max
  'iPhone17,3': [48.23, 3.27, 141.09], // 16
  'iPhone17,4': [48.23, 3.27, 154.34], // 16 Plus
  'iPhone17,1': [48.23, 2.44, 144.79], // 16 Pro
  'iPhone17,2': [48.23, 2.36, 158.31], // 16 Pro Max
  'iPhone17,5': [45.43, 3.47, 139.77], // 16e
  'iPhone18,3': [48.23, 2.44, 144.79], // 17
  'iPhone18,1': [48.43, 2.64, 144.73], // 17 Pro
  'iPhone18,2': [48.43, 2.56, 158.31], // 17 Pro Max
  'iPhone18,4': [48.23, 2.58, 151.03], // Air
  'iPhone18,5': [45.43, 3.47, 139.77], // 17e
  'iPhone19,2': [48.43, 2.64, 144.73], // 18 Pro
  'iPhone19,3': [48.43, 2.56, 158.31], // 18 Pro Max
};

export type Edge = 'left' | 'top' | 'bottom';
/** Which edge of the picture the button is at, and how far along it (0 to 1, from the left or the top). `turn`: how
 * far the picture is turned from upright (window.orientation: 90, the phone's top is to the left). null: not known. */
export function volumeUpAt(model: string, turn: number): { edge: Edge; along: number } | null {
  const body = BODIES[model];
  if (!body) return null;
  const [up, top, height] = body;
  const along = (up - top) / height;
  if (turn === 0) return { edge: 'left', along };
  if (turn === 90) return { edge: 'bottom', along };
  if (turn === -90) return { edge: 'top', along: 1 - along };
  return null;
}

/** The hint for a place that has a speaker: shown or not, and drawn where the button is as the phone is turned. */
export function volumeHint(): { hint: HTMLElement; show(on: boolean): void } {
  const hint = el('div', 'volhint');
  hint.setAttribute('aria-hidden', 'true');
  // the edge swelling in from the left, 150 long and 24 deep, its curve lit; a speaker and its waves, upright
  hint.innerHTML =
    '<div><svg viewBox="0 0 24 150" fill="none"><path class="swell" d="M0 0C0 32 22 30 22 58V92C22 120 0 118 0 150Z"/><path class="lit" d="M14 33C19 39 22 46 22 58V92C22 104 19 111 14 117"/></svg>' +
    '<svg class="say" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 9.8v4.4h3L11 18V6L6.5 9.8z" fill="currentColor"/><path d="M15.2 9.3a3.8 3.8 0 0 1 0 5.4M17.8 6.9a7.2 7.2 0 0 1 0 10.2"/></svg></div>';
  let on = false;
  const place = (): void => {
    const at = volumeUpAt(deviceModel(), window.orientation ?? 0);
    hint.toggleAttribute('data-on', on && !!at);
    if (!at) return;
    hint.dataset['edge'] = at.edge;
    hint.style.setProperty('--along', `${(at.along * 100).toFixed(2)}%`);
  };
  window.addEventListener('resize', place);
  return {
    hint,
    show(now) {
      on = now;
      place();
    },
  };
}
