// The page's elements by id, with their tags: one table, so a missing or renamed element is a type
// error here and a test failure against page.html, never a null at run time.

export const IDS = {
  // studio
  home: 'section',
  continue: 'button',
  homeList: 'div',
  ctop: 'div',
  csearch: 'input',
  clist: 'div',
  editor: 'section',
  back: 'button',
  scoreName: 'button',
  lengthIn: 'input',
  save: 'button',
  restore: 'button',
  lengthFixed: 'span',
  needs: 'span',
  play: 'button',
  canvas: 'div',
  notation: 'div',
  catalog: 'aside',
  sheet: 'aside',
  trash: 'div',
  plus: 'button',
  player: 'section',
  pName: 'div',
  pClose: 'button',
  pRing: 'canvas',
  pMedia: 'div',
  pTime: 'div',
  pSession: 'fieldset',
  pPause: 'button',
  toast: 'div',
  // the bell room
  room: 'main',
  roomClose: 'button',
  bellName: 'h1',
  bellNote: 'p',
  padCanvas: 'canvas',
  timer: 'span',
  mallets: 'div',
  bells: 'nav',
  hush: 'button',
  workshopOpen: 'button',
  master: 'input',
  masterOut: 'output',
  // the Workshop
  workshop: 'section',
  workshopClose: 'button',
  wsStrike: 'button',
  controls: 'div',
  facts: 'p',
  numbers: 'div',
  bellNotes: 'p',
  warnings: 'p',
  spectrum: 'canvas',
  decay: 'canvas',
  wave: 'canvas',
  onset: 'canvas',
  scales: 'input',
  ablate: 'div',
  slotA: 'div',
  slotB: 'div',
  nameA: 'input',
  nameB: 'input',
  metaA: 'span',
  metaB: 'span',
  copyAB: 'button',
  copyBA: 'button',
  match: 'input',
  overlap: 'input',
  vary: 'button',
  reset: 'button',
  keep: 'button',
  savedList: 'ol',
  importFile: 'input',
  exportJson: 'button',
  bench: 'details',
  modeTable: 'table',
  modeCount: 'span',
  addMode: 'button',
  exName: 'input',
  exRate: 'select',
  exBits: 'select',
  exCh: 'select',
  exLevel: 'select',
  exGain: 'input',
  exGainWrap: 'label',
  exMax: 'input',
  exRoom: 'input',
  exRes: 'input',
  exInfo: 'span',
  exportWav: 'button',
} as const satisfies Record<string, keyof HTMLElementTagNameMap>;

export type Id = keyof typeof IDS;
export type ElementOf<K extends Id> = HTMLElementTagNameMap[(typeof IDS)[K]];

const found = new Map<Id, HTMLElement>();
/** The page's element with this id, of the tag the table says. */
export function $<K extends Id>(id: K): ElementOf<K> {
  const hit = found.get(id);
  if (hit) return hit as ElementOf<K>;
  const e = document.getElementById(id);
  if (!e || e.tagName.toLowerCase() !== IDS[id]) throw new Error(`#${id} is missing or is not a <${IDS[id]}>`);
  found.set(id, e);
  return e as ElementOf<K>;
}

/** A new element with a class and text. */
/** Set a time (a duration or a position) as text, its unit letters in spans the stylesheet sets smaller. */
export function setTime(node: HTMLElement, text: string): void {
  node.textContent = '';
  // a unit letter follows a digit and ends the part: 1h 30m, 0m:05s, 10–20m
  const parts = text.split(/(?<=\d)([hms])(?![a-z])/);
  parts.forEach((p, i) => {
    if (!p) return;
    if (i % 2) {
      const u = document.createElement('span');
      u.className = 'u';
      u.textContent = p;
      node.appendChild(u);
    } else node.appendChild(document.createTextNode(p));
  });
}
/** An element holding a time, set by setTime. */
export function timeEl<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls: string | null,
  text: string,
): HTMLElementTagNameMap[K] {
  const e = el(tag, cls);
  setTime(e, text);
  return e;
}
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls?: string | null,
  text?: string | null,
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

/** The nearest element (from an event target) matching a selector. */
export function closest<E extends Element = HTMLElement>(target: EventTarget | null, selector: string): E | null {
  return target instanceof Element ? target.closest<E>(selector as 'div') : null;
}

/** Why something failed, for "Could not ‹act›: ‹reason›." (no trailing period of its own). */
export const reason = (e: unknown): string =>
  (e instanceof Error
    ? e.message
    : typeof e === 'object' && e && 'message' in e
      ? String(e.message)
      : String(e)
  ).replace(/\.+$/, '');
/** Controls that own their keys: a page shortcut never fires while one has focus. */
export const KEY_OWNERS = 'button,a,summary,input,select,textarea';
/** Esc in a field: leave the field, and nothing else. */
export function blurTarget(e: KeyboardEvent): void {
  if (e.target instanceof HTMLElement) e.target.blur();
}
/** A message as a sentence: a capital and a period. */
export const sentence = (s: string): string => `${s.charAt(0).toUpperCase()}${s.slice(1).replace(/\.+$/, '')}.`;
/** A CSS custom property's value. */
const leaving = new WeakMap<HTMLElement, number>();
/** Show or hide a sheet with its slide: in, then `.open`; out, then `hidden` once the slide is done. */
export function slide(node: HTMLElement, open: boolean): void {
  const timer = leaving.get(node);
  if (open) {
    if (timer != null) clearTimeout(timer);
    leaving.delete(node);
    if (!node.hidden && node.classList.contains('open')) return;
    node.hidden = false;
    void node.offsetWidth; // start from the closed place
    node.classList.add('open');
    return;
  }
  if (node.hidden || timer != null) return;
  node.classList.remove('open');
  leaving.set(
    node,
    window.setTimeout(() => {
      leaving.delete(node);
      node.hidden = true;
    }, 260),
  );
}
/** Whether a sheet is open or on its way open (not hidden, not sliding out). */
export const shown = (node: HTMLElement): boolean => !node.hidden && node.classList.contains('open');
export const cssVar = (name: string): string =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim();

let still: MediaQueryList | undefined;
/** Whether the person asked for less motion: slides become fades and ripples are not drawn. */
export function reducedMotion(): boolean {
  still ??= window.matchMedia('(prefers-reduced-motion: reduce)');
  return still.matches;
}

/** A 2D context, which every canvas here has. */
export function ctx2d(cv: HTMLCanvasElement, opts?: CanvasRenderingContext2DSettings): CanvasRenderingContext2D {
  const g = cv.getContext('2d', opts);
  if (!g) throw new Error('no 2D canvas');
  return g;
}

let toastTimer = 0;
/** A short message at the bottom of the page; `action` adds a button (Undo). */
export function toast(msg: string, action?: { label: string; run: () => void }): void {
  const t = $('toast');
  t.textContent = action ? `${msg} ` : msg;
  if (action) {
    const b = el('button', 'quiet toastaction', action.label);
    b.addEventListener('click', () => {
      action.run();
      t.classList.remove('show');
    });
    t.appendChild(b);
  }
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => t.classList.remove('show'), action ? 5000 : 3200);
}
