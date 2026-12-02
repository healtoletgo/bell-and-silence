// The page's elements by id, with their tags: one table, so a missing or renamed element is a type
// error here and a test failure against page.html, never a null at run time.

export const IDS = {
  // studio
  home: 'section',
  homeUndo: 'button',
  timeCanvas: 'div',
  timeNotation: 'div',
  homeSheet: 'aside',
  toNow: 'button',
  ctop: 'div',
  csearch: 'input',
  clist: 'div',
  editor: 'section',
  ehead: 'header',
  canvas: 'div',
  notation: 'div',
  catalog: 'aside',
  sheet: 'aside',
  trash: 'div',
  plus: 'button',
  player: 'section',
  pName: 'div',
  pLeave: 'button',
  pRing: 'canvas',
  pMedia: 'div',
  pTime: 'div',
  pSession: 'fieldset',
  pPause: 'button',
  toast: 'div',
  theme: 'button',
  // a bell's details, shown in its sheet
  bellmore: 'div',
  pictures: 'section',
  controls: 'div',
  facts: 'p',
  numbers: 'div',
  warnings: 'p',
  spectrum: 'canvas',
  decay: 'canvas',
  wave: 'canvas',
  onset: 'canvas',
  ablate: 'div',
  vary: 'button',
  modeTable: 'table',
  modeCount: 'span',
  addMode: 'button',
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
type ElementOf<K extends Id> = HTMLElementTagNameMap[(typeof IDS)[K]];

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

/**
 * Set a time (a duration, a position or a civil time) as text, its unit letters and am/pm in spans
 * the stylesheet sets smaller and quieter.
 */
export function setTime(node: HTMLElement, text: string): void {
  node.textContent = '';
  // a unit letter follows a digit and ends the part: 1h 30m, 0m:05s, 10–20m; am/pm follows one too (7:30am)
  // a range's dash is set quieter too, so it is not read as a minus; ∞ is a count like 3, drawn as
  // large as a numeral (the font's sign sits small, at the height of a lowercase letter)
  const parts = text.split(/((?<=\d)(?:[hms](?![a-z])|am|pm)|–|∞)/);
  parts.forEach((p, i) => {
    if (!p) return;
    if (i % 2) {
      const u = document.createElement('span');
      // a range is drawn from one end to the other: its dash is an arrow (typed, it stays a dash)
      u.className = p === '–' ? 'dash' : p === '∞' ? 'inf' : 'u';
      u.textContent = p === '–' ? '→' : p;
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
/** A new element with a class and text. */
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
/** A CSS custom property's value. */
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

/** A message's one button (Undo). */
interface Action {
  label: string;
  run: () => void;
}
let toastTimer = 0;
function show(msg: string, ms: number, action?: Action): void {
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
  // long enough to read: at least `ms`, and 60 ms a character
  toastTimer = window.setTimeout(() => t.classList.remove('show'), Math.max(ms, msg.length * 60));
}
/** A short message at the bottom of the page; `action` adds a button (Undo). */
export function toast(msg: string, action?: Action): void {
  // an offer to act (Undo, Resume) stays long enough to read and reach
  show(msg, action ? 8000 : 3200, action);
}
/**
 * Something went wrong: "Could not ‹act›: ‹reason›.", with the error's own words, so it can be
 * reported. Every failure ends here (DESIGN.md, "When something goes wrong"); it stays longer.
 */
export function fail(act: string, err: unknown, action?: Action): void {
  show(`Could not ${act}: ${reason(err)}.`, 10_000, action);
}

/** How long a panel takes to come in (the stylesheet's --calm), and a frame more. */
export const CALM_MS = 600;
/** A box on the screen. */
export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
/** What shows of `scroller`: its own box, less whatever of it the open panels cover. */
export function shownOf(scroller: HTMLElement, panels: readonly HTMLElement[]): Box {
  const box = scroller.getBoundingClientRect();
  let { left, top, right, bottom } = box;
  for (const p of panels) {
    if (p.hidden || !p.classList.contains('open')) continue;
    const r = p.getBoundingClientRect();
    if (r.width === 0 || r.bottom <= top || r.top >= bottom || r.right <= left || r.left >= right) continue;
    // a sheet from below takes the bottom; one from the side takes that side
    if (r.top > top + 1 && r.left <= left + 1) bottom = Math.min(bottom, r.top);
    else if (r.left > left + 1) right = Math.min(right, r.left);
  }
  return { left, top, right, bottom };
}
/**
 * Scroll `target` into the middle of what shows of `scroller` (shownOf). Left where it is when it
 * already shows whole, with a little room around it. Smooth, unless motion is reduced.
 */
export function revealIn(scroller: HTMLElement, target: Element | null, panels: readonly HTMLElement[]): void {
  if (!target) return;
  const { left, top, right, bottom } = shownOf(scroller, panels);
  const t = target.getBoundingClientRect();
  const ROOM = 24;
  const fits = (lo: number, hi: number, a: number, b: number): boolean => a >= lo + ROOM && b <= hi - ROOM;
  const dx = fits(left, right, t.left, t.right) ? 0 : (t.left + t.right) / 2 - (left + right) / 2;
  const dy = fits(top, bottom, t.top, t.bottom) ? 0 : (t.top + t.bottom) / 2 - (top + bottom) / 2;
  if (dx || dy) scroller.scrollBy({ left: dx, top: dy, behavior: reducedMotion() ? 'auto' : 'smooth' });
}

// ---------- files ----------
/** Who takes a file saveFile hands over: the artifact viewer's downloads, or the native shell's share sheet (native.ts).
 * It rejects with code 'declined' when the person says no. */
export interface Downloads {
  save(o: { filename: string; data: Blob }): Promise<void>;
}
declare global {
  interface Window {
    claude?: { use(name: string): Promise<unknown> };
  }
}
let downloads: Downloads | null = null;
// asked for at once, so a save made from a click is still made within it (outside a page, as in tests, there is no viewer)
(typeof window === 'undefined' ? undefined : window.claude)
  ?.use('downloads')
  .then((d) => {
    // the shell's, when it was set (setDownloads), stays
    downloads ??= (d as Downloads | null) ?? null;
  })
  // quiet: outside the artifact viewer there is no downloads tool, and a download link does the job
  .catch(() => {});
/** Files go to the native shell's downloads (where the page is wrapped: a download link does nothing there). They win
 * over the viewer's, whichever comes first. */
export function setDownloads(d: Downloads): void {
  downloads = d;
}
/** Hand a file to the person: the downloads set (the viewer's, where the page is an artifact; the shell's), else a download link. */
export async function saveFile(filename: string, blob: Blob): Promise<void> {
  if (downloads) {
    try {
      await downloads.save({ filename, data: blob });
      toast(`Saved ${filename}.`);
    } catch (e) {
      // quiet when the person said no: declining is not a failure
      const code = typeof e === 'object' && e && 'code' in e ? e.code : null;
      if (code !== 'declined') fail('save the file', e);
    }
    return;
  }
  const a = el('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

/** Bytes as base64 (a file carried in JSON, a sound passed to the shell). */
export function base64Of(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
