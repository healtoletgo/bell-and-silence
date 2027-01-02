// The page's elements by id, with their tags: one table, so a missing or renamed element is a type
// error here and a test failure against page.html, never a null at run time.

import { type Failure, withoutPlaces } from './clean.ts';
import { Bug, isInside, nativeTrace, Said } from './errors.ts';
import { ICONS, iconButton } from './icons.ts';

export const IDS = {
  // studio
  home: 'section',
  time: 'section',
  timeHours: 'div',
  timeField: 'div',
  timeScroll: 'div',
  timeAll: 'div',
  timeCanvas: 'canvas',
  timeRows: 'ul',
  timeNear: 'canvas',
  timeWords: 'div',
  timeHits: 'ul',
  timePages: 'div',
  timeSaid: 'p',
  timeNone: 'p',
  timeAsk: 'div',
  timeAt: 'div',
  timeFoot: 'div',
  timeScales: 'div',
  homeSheet: 'aside',
  ctop: 'div',
  csearch: 'input',
  clist: 'div',
  practice: 'section',
  about: 'section',
  aboutBuild: 'div',
  sync: 'section',
  editor: 'section',
  ehead: 'div',
  canvas: 'div',
  notation: 'div',
  catalog: 'aside',
  sheet: 'aside',
  trash: 'div',
  plus: 'button',
  player: 'section',
  pName: 'div',
  pLeft: 'button',
  pRight: 'button',
  pRing: 'canvas',
  pMedia: 'div',
  pTime: 'div',
  pPause: 'button',
  toast: 'div',
  toastSaid: 'div',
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
  if (!e || e.tagName.toLowerCase() !== IDS[id]) throw new Bug(`#${id} is missing or is not a <${IDS[id]}>`);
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

// ---------- messages ----------
/** A message as it was shown: when, its words, and for a failure what it says of itself. */
export interface Message {
  at: number;
  text: string;
  /** a failure's own account: its stack, and what caused it */
  error?: string;
  /** what its report says, made as it failed: nothing a person wrote (failure.ts) */
  failure?: Failure;
}
/** The last messages of this run, oldest first: what went wrong is in the copied state after its toast has gone. */
export const messages: Message[] = [];
function note(m: Omit<Message, 'at'>): Message {
  const said = { at: Date.now(), ...m };
  messages.push(said);
  if (messages.length > 100) messages.shift();
  return said;
}
/** An error whole: its words and its stack, a native shell's own stack, and each cause under it; the words as `clean` leaves them. */
export function account(err: unknown, clean: (s: string) => string = (s) => s): string {
  const out: string[] = [];
  const seen = new Set<unknown>();
  for (let e: unknown = err; e !== undefined && !seen.has(e); e = e instanceof Error ? e.cause : undefined) {
    seen.add(e);
    const words = e instanceof Error ? `${e.name}: ${e.message}` : reason(e);
    // Chrome's stack begins with the words, Safari's leaves them out
    const stack = e instanceof Error ? (e.stack ?? '').replace(words, '').trim() : '';
    // a native stack says its own words again, line by line: each line is cleaned, to its end after an open quote
    const native = nativeTrace(e)
      .split('\n')
      .map((line) => clean(withoutPlaces(line)).replace(/["“][^"”…]*$/, '…'))
      .join('\n');
    out.push(
      [clean(words), withoutPlaces(stack), native]
        .join('\n')
        .replace(/\n{2,}/g, '\n')
        .trim(),
    );
  }
  return out.join('\ncaused by ');
}
/** What a failure's Copy and Report give (failure.ts sets it, first of all). */
export interface Reporter {
  /** what may be said of it in public, now: its words, its account (which it cleans), and the name in it, if any */
  failure: (words: string, account: (clean: (s: string) => string) => string, name?: string) => Failure;
  text: (f: Failure) => string;
  url: (f: Failure) => string;
}
let reporter: Reporter | null = null;
export const setReporter = (r: Reporter): void => {
  reporter = r;
};

/** A message's own act (Undo). */
interface Action {
  label: string;
  run: () => void;
}
/** Said once the practice that is open has been left: for what is not about it, and can wait. */
type When = 'now' | 'later';
/** A message: its words; how long it stays, or null for a failure, which stays until it is closed. */
interface Shown {
  words: string;
  ms: number | null;
  action: Action | undefined;
  when: When;
  failure?: { heading: string; why: string; report: Failure | undefined };
}
/** The message on the screen: what it says, and the way to send it off. */
let card: { shown: Shown; leave: () => void } | null = null;
/** What is still to be said, in order: what waits for the practice to be left, and a failure a passing message covers. */
const waiting: Shown[] = [];
/** Whether a practice is open in the player. */
let practising = false;
/** The player says so, as it opens and as it has closed: what can wait, waits for that. */
export function practiceOpen(open: boolean): void {
  if (practising === open) return;
  practising = open;
  if (!open) {
    if (!card) next();
    return;
  }
  const up = card;
  if (!up) return;
  // a failure of before, or what would have waited: it comes back after the practice; a passing one has been read
  if (up.shown.failure || up.shown.when === 'later') waiting.unshift({ ...up.shown, when: 'later' });
  up.leave();
}
/** The next one that may be said now. */
function next(): void {
  const i = waiting.findIndex((x) => !practising || x.when === 'now');
  const [w] = i < 0 ? [] : waiting.splice(i, 1);
  if (w) show(w);
}

/** A word to press on a message. */
function word(label: string, title: string | null, run: () => void): HTMLButtonElement {
  const b = el('button', 'tact', label);
  b.type = 'button';
  if (title) b.title = title;
  b.addEventListener('click', run);
  return b;
}
/** It comes and goes where it stands: a short fade, rising a little (not under reduced motion). */
function moveCard(c: HTMLElement, into: boolean): Animation {
  const frames = [
    { opacity: 0, transform: reducedMotion() ? 'none' : 'translateY(4px)' },
    { opacity: 1, transform: 'none' },
  ];
  return c.animate(into ? frames : frames.reverse(), {
    duration: into ? 200 : 160,
    easing: 'ease-out',
    fill: 'forwards',
  });
}
/** Words for a screen reader alone, from the one place that is always there. */
function speak(words: string, live: 'polite' | 'assertive'): void {
  const said = $('toastSaid');
  said.setAttribute('aria-live', live);
  // the same words again are news too
  said.textContent = '';
  requestAnimationFrame(() => {
    said.textContent = words;
  });
}
function show(what: Shown): void {
  if (practising && what.when === 'later') {
    if (!waiting.some((w) => w.words === what.words)) waiting.push(what);
    return;
  }
  // the same failure again (a page that cannot be drawn, drawn again): the card that says so stays
  if (card && what.failure && card.shown.words === what.words) {
    card.shown = what;
    return;
  }
  // a passing message covers a failure not yet closed, which comes back after it; a newer failure takes its place
  if (card?.shown.failure && !what.failure) waiting.unshift(card.shown);
  card?.leave();
  const c = el('div', 'tcard');
  /** where the keyboard was before it came onto the card */
  let from: Element | null = null;
  const me = { shown: what, leave: (): void => {} };
  let gone = false;
  me.leave = (): void => {
    if (gone) return;
    gone = true;
    clock?.cancel();
    if (card === me) card = null;
    if (c.contains(document.activeElement) && from instanceof HTMLElement) from.focus();
    c.inert = true;
    const off = moveCard(c, false);
    off.onfinish = () => c.remove();
    off.oncancel = () => c.remove();
  };
  /** Closed, by hand or by its time: the next is said. */
  const close = (): void => {
    me.leave();
    if (!card) next();
  };
  const act = what.action;
  const acts = act
    ? [
        word(act.label, null, () => {
          // it goes first: what the act says, the same failure again too, comes on a card of its own
          close();
          act.run();
        }),
      ]
    : [];
  const body = el('div', 'tbody');
  const foot = el('div', 'tfoot');
  /** More than a line: a card, with Close, and what can be done along its foot. */
  const grow = (): void => {
    c.classList.add('more');
    body.append(iconButton('close', 'Close', close, 'iconbtn tclose'));
    foot.append(...acts);
    if (foot.childElementCount) c.append(foot);
  };
  let clock: Animation | undefined;
  card = me;
  if (what.failure) {
    const { heading, why } = what.failure;
    c.classList.add('failure');
    const words = el('div', 'twords');
    words.append(el('p', 'thead', heading), el('p', null, why));
    body.append(words);
    if (reporter) {
      const r = reporter;
      // read when pressed: the same failure again is a newer report on the same card
      const report = (): Failure => {
        const f = me.shown.failure?.report;
        if (!f) throw new Bug('it failed before a report could be made');
        return f;
      };
      const copy = copyButton('Copy', async () => r.text(report()), true);
      copy.title = 'Copy the details';
      copy.classList.add('tact');
      foot.append(
        copy,
        word('Report', 'Opens a public GitHub issue, filled in for you to send', () => {
          window.open(r.url(report()), '_blank', 'noopener');
        }),
      );
    }
    c.append(body);
    $('toast').append(c);
    grow();
  } else {
    const words = el('p', 'twords', what.words);
    // no Close on so small a thing: a tap on its words puts it away
    words.addEventListener('click', close);
    body.append(words, ...acts);
    c.append(body);
    $('toast').append(c);
    const written = document.createRange();
    written.selectNodeContents(words);
    // a box a line
    if (written.getClientRects().length > 1) grow();
  }
  speak(what.words, what.failure ? 'assertive' : 'polite');
  c.inert = true;
  moveCard(c, true).onfinish = () => {
    if (!gone) c.inert = false;
  };
  c.addEventListener('focusin', (e) => {
    if (!(e.relatedTarget instanceof Node && c.contains(e.relatedTarget))) from = e.relatedTarget as Element | null;
  });
  c.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    close();
  });
  if (what.ms === null) return;
  // its time, one clock: drawn as a line that runs out where there is something to do before it has, else only kept.
  // It starts at the first frame the card can be seen in: a card made while the app is behind another (a link,
  // the tile, the icon's menu) would else be timed from the last frame drawn, and be gone on arrival.
  const ms = what.ms;
  const line = act ? el('i', 'tline') : null;
  if (line) c.append(line);
  requestAnimationFrame(() => {
    if (gone) return;
    clock = line
      ? line.animate([{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }], { duration: ms, fill: 'forwards' })
      : c.animate([], { duration: ms });
    clock.onfinish = close;
    if (holds.size) clock.pause();
  });
  // it waits while a mouse is over it, a finger is on it, or the keyboard is in it
  const holds = new Set<string>();
  const hold = (why: string, on: boolean): void => {
    if (on) holds.add(why);
    else holds.delete(why);
    if (gone) return;
    if (holds.size) clock?.pause();
    else clock?.play();
  };
  const isMouse = (e: PointerEvent): boolean => e.pointerType === 'mouse';
  c.addEventListener('pointerenter', (e) => isMouse(e) && hold('mouse', true));
  c.addEventListener('pointerleave', (e) => isMouse(e) && hold('mouse', false));
  c.addEventListener('pointerdown', (e) => isMouse(e) || hold('finger', true));
  c.addEventListener('pointerup', (e) => isMouse(e) || hold('finger', false));
  c.addEventListener('pointercancel', () => hold('finger', false));
  c.addEventListener('focusin', () => hold('keys', c.querySelector(':focus-visible') !== null));
  c.addEventListener('focusout', () => hold('keys', false));
}
/** A short message at the bottom of the page; `action` adds a word to press (Undo). It goes by itself. */
export function toast(msg: string, action?: Action, when: When = 'now'): void {
  note({ text: msg });
  // an offer to act (Undo, Resume) stays long enough to read and reach; any, at least 60 ms a character
  show({ words: msg, ms: Math.max(action ? 8000 : 3200, msg.length * 60), action, when });
}
/** What the screen shows by itself, for who cannot see it: said to a screen reader and kept in the log, with no message. */
export function spoken(words: string): void {
  note({ text: words });
  speak(words, 'polite');
}
/** What was typed cannot be taken: said under its field, until something is typed or pressed there. */
export function fieldError(field: HTMLElement, words: string): void {
  note({ text: words });
  const at = field.closest('.prop') ?? field;
  const was = at.nextElementSibling;
  if (was?.matches('.fielderr')) was.remove();
  const p = el('p', 'fielderr', words);
  p.id = 'fielderr';
  p.setAttribute('role', 'alert');
  at.after(p);
  field.setAttribute('aria-describedby', p.id);
  const off = (): void => {
    p.remove();
    field.removeAttribute('aria-describedby');
    field.removeEventListener('input', off);
    field.removeEventListener('click', off);
  };
  field.addEventListener('input', off);
  field.addEventListener('click', off);
}
/** What the card says of a failure inside the app: its own words are in the report and Copy. */
export const INSIDE = 'something inside the app broke. Report sends the makers the details';
/**
 * Something went wrong: "Could not ‹act›: ‹reason›.", with the error's own words, to be copied or
 * reported. Every failure ends here (DESIGN.md, "When something goes wrong"); it stays until it is closed.
 * An act on something named is given with the name apart (`['play', name]`): a report leaves it out.
 * One that nobody asked for (a sync by itself) waits for the practice to be left: `when` is 'later'.
 * A failure inside the app (errors.ts, isInside) says so instead of its own words, on the card alone.
 */
export function fail(act: Act, err: unknown, action?: Action, when: When = 'now'): void {
  // what was thrown is not always an Error: one is made here, so there is a stack
  const e = err instanceof Error ? err : new Error(reason(err));
  failed(act, e, isInside(e), action, when);
}
/** A failure nothing caught: unexpected, whatever it is, unless its words were written for the person. */
export function broke(act: Act, err: unknown): void {
  const e = err instanceof Error ? err : new Error(reason(err));
  failed(act, e, !(e instanceof Said));
}
type Act = string | [act: string, name: string];
/** A page with no card of its own (the sky page, sky/page.ts) takes the act and its error here. */
let sink: ((act: string, err: Error) => void) | null = null;
export function setFailSink(to: (act: string, err: Error) => void): void {
  sink = to;
}
function failed(act: Act, err: Error, inside: boolean, action?: Action, when: When = 'now'): void {
  const heading = `Could not ${typeof act === 'string' ? act : act.join(' ')}`;
  const own = `${heading}: ${reason(err)}.`;
  const words = inside ? `${heading}: ${INSIDE}.` : own;
  const report = reporter?.failure(own, (clean) => account(err, clean), typeof act === 'string' ? undefined : act[1]);
  note({ text: own, error: account(err), ...(report ? { failure: report } : {}) });
  if (sink) {
    sink(typeof act === 'string' ? act : act.join(' '), err);
    return;
  }
  show({ words, ms: null, action, when, failure: { heading, why: sentence(inside ? INSIDE : reason(err)), report } });
}
/** A failure a person can do nothing about: kept whole in the messages log, with no card. */
export function noteError(what: string, err: unknown): void {
  note({ text: `Could not ${what}: ${reason(err)}.`, error: account(err) });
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

// ---------- the clipboard ----------
/** Who puts text on the clipboard, when not the browser: the native shell (native.ts). A web view's own clipboard
 * refuses what does not come within the instant of the press. */
let clipboard: ((text: string) => Promise<void>) | null = null;
export function setClipboard(f: (text: string) => Promise<void>): void {
  clipboard = f;
}
/**
 * Put text on the clipboard, from a press: the shell's, where there is one. The text may take a moment to gather: the clipboard is handed the
 * promise within the press, since Safari takes nothing after it. Where that is refused (some web views),
 * the older way, a selection copied.
 */
export async function copyText(gather: () => Promise<string>): Promise<void> {
  if (clipboard) return clipboard(await gather());
  const text = gather();
  let refused: unknown = new Error('this browser has no clipboard');
  if (typeof ClipboardItem !== 'undefined' && navigator.clipboard) {
    try {
      const blob = text.then((t) => new Blob([t], { type: 'text/plain' }));
      await navigator.clipboard.write([new ClipboardItem({ 'text/plain': blob })]);
      return;
    } catch (err) {
      refused = err;
    }
  }
  const area = el('textarea');
  area.value = await text;
  area.style.cssText = 'position:fixed;top:0;opacity:0';
  area.readOnly = true;
  document.body.append(area);
  area.select();
  const copied = document.execCommand('copy');
  area.remove();
  if (!copied) throw refused;
  note({ text: 'Copied by a selection: the clipboard refused.', error: account(refused) });
}
/** The one way to copy: a copy icon which, once the clipboard has the text, is a check for a moment. */
export function copyButton(label: string, gather: () => Promise<string>, words = false): HTMLButtonElement {
  let back = 0;
  const say = (icon: 'copy' | 'check', said: string): void => {
    b.classList.toggle('copied', icon === 'check');
    if (words) {
      b.innerHTML = ICONS[icon];
      b.append(el('span', null, said));
      return;
    }
    b.innerHTML = ICONS[icon];
    b.title = said;
    b.setAttribute('aria-label', said);
  };
  const run = (): void => {
    copyText(gather)
      .then(() => {
        say('check', 'Copied');
        clearTimeout(back);
        back = window.setTimeout(() => say('copy', label), 1600);
      })
      .catch((err: unknown) => fail('copy it', err));
  };
  const b = words ? el('button', 'sword') : iconButton('copy', label, run);
  if (words) {
    b.type = 'button';
    b.addEventListener('click', run);
    say('copy', label);
  }
  return b;
}

// ---------- files ----------
/** Who takes a file saveFile hands over: the artifact viewer's downloads, or the native shell's share sheet (native.ts).
 * It rejects with code 'declined' when the person says no; it answers false when another app took the file, which says itself how that
 * ended. */
export interface Downloads {
  save(o: { filename: string; data: Blob }): Promise<boolean | undefined>;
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
      if ((await downloads.save({ filename, data: blob })) !== false) toast(`Saved ${filename}.`);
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
