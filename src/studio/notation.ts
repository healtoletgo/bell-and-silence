// The notation: rows along a main axis (down in portrait, across in landscape): bells on the line,
// silences as lengths of it, a fill as three dots, scores as tinted boxes, a repeat as an arrow back to the start with its count on it.
import { $, cssVar, el, reducedMotion, setTime, timeEl, toast } from '../dom.ts';
import type { Item, Layout } from '../score/index.ts';
import * as K from '../score/index.ts';
import { LEN_HINT, lenStepper } from './sheet.ts';
import { baseOf, isDraft, lengthOf, mutate, needsText, root, S } from './store.ts';
import { type Geometry, render, ui } from './ui.ts';

// ---------- glyphs ----------
const G: Readonly<Record<string, string>> = {
  // every bell, whatever its family, is drawn as one abstract bowl and striker
  bell: '<path d="M4 11h16a8 7 0 0 1-16 0zM9 20h6M14 6l4-3" />',
  text: '<path d="M7 7c-2 1-3 3-3 6h4v-4H5.5M17 7c-2 1-3 3-3 6h4v-4h-2.5" />',
  image: '<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M4 16l5-5 4 4 2-2 5 5" />',
  sound: '<path d="M3 12h2M7 8v8M11 5v14M15 9v6M19 11v2" />',
  // a practice: the brand's two leaves
  practice: '<path d="M12 20C7 18 5 13 6 7c5 1 7 6 6 13zM12 20c5-2 7-7 6-13-5 1-7 6-6 13z" />',
  score: '<path d="M8 4c-2 0-2 2-2 4s0 3-2 4c2 1 2 2 2 4s0 4 2 4M12 7h7M12 12h7M12 17h7" />',
  silence: '<path d="M12 4v16" />',
  // a breath: one swell, in and out
  breath: '<path d="M3 15c3 0 4-7 9-7s6 7 9 7" />',
  // a silence that fills: three dots, as on the timeline
  fill: '<circle cx="12" cy="6" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><circle cx="12" cy="18" r="1.4" fill="currentColor"/>',
};
const glyphSvg = (name: string): string =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${G[name] ?? G['score']}</svg>`;
/** An object's glyph: its icon, or its kind's. */
/** The dot that marks a thing changed here: hovered, it says what was changed. */
export function modDot(id: string, cls = ''): HTMLSpanElement {
  const dot = el('span', `moddot ${cls}`.trim());
  const said = K.changesSaid(S, id);
  if (said.length) dot.dataset['tip'] = `Changed\n${said.map((x) => `· ${x}`).join('\n')}`;
  return dot;
}
export function glyphEl(id: string, modified = false): HTMLSpanElement {
  const g = el('span', 'glyph');
  const k = K.kindOf(S, id);
  if (k !== 'bell') g.classList.add('media');
  if (modified) {
    g.classList.add('mod');
    g.appendChild(modDot(id));
  }
  const name =
    k === 'bell'
      ? 'bell'
      : k === 'silence' && K.resolve(S, id, 'length') === 'fill'
        ? 'fill'
        : k === 'score' && !K.isPiece(S, id)
          ? 'practice'
          : (K.resolve(S, id, 'icon') ?? k ?? 'score');
  g.insertAdjacentHTML('afterbegin', glyphSvg(name));
  return g;
}

/** Landscape: the score runs across. The stylesheet uses the same query. */
export const landscape = window.matchMedia('(orientation: landscape)');

// ---------- the header ----------
let lastLayout: Layout | null = null;
/** The laid-out item at a path in the score on screen, if there is one. */
/** What the score calls the thing at a path, in its rows, its sheet and its messages: a silence by
 * its own name, else by its length; anything else by its name. */
export function titleAt(id: string, path: readonly number[]): string {
  if (K.kindOf(S, id) !== 'silence' || K.obj(S, id).own.name) return K.displayName(S, id);
  const it = laidOut(path);
  if (it?.lenRange && it.known === false) return K.fmtRange(it.lenRange);
  return it ? K.fmtLen(it.len) : K.displayName(S, id);
}
/** How many runs of a repeat fit the time it has: a count, or fewest–most while lengths are not drawn. */
export function runsFit(it: Item): { most: number; said: string } {
  const rr = it.runRange;
  if (rr && rr.max > rr.min) return { most: rr.max, said: `${rr.min}–${rr.max}` };
  const n = it.iterations ?? 0;
  return { most: n, said: it.iterations == null ? '…' : String(n) };
}
/** A repeat that the time holds no run of: it is skipped. */
export function skipped(it: Item): boolean {
  return it.repeat != null && runsFit(it).most === 0 && it.iterations === 0;
}
export function laidOut(path: readonly number[]): Item | null {
  let it: Item | undefined = lastLayout?.item;
  for (const i of path) it = it?.children?.[i];
  return it ?? null;
}
export function renderHeader(): void {
  const r = root();
  const L = K.layout(S, r, lengthOf(r));
  lastLayout = L;
  // its plain name; a dot after it when it differs from what it is based on (no change words)
  const title = $('scoreName');
  // a draft is called what it is a draft of, with the dot while it has changes to save; yours,
  // its own name (its changes are saved as they are made)
  const draft = isDraft(r);
  const changed = draft && K.isModified(S, r);
  title.textContent = K.resolve(S, baseOf(r), 'name') || K.displayName(S, r);
  if (changed) {
    const dot = el('span', 'dirty');
    dot.title = 'Changes not saved yet';
    title.appendChild(dot);
  }
  // the … menu is always there; what cannot be done yet is offered greyed
  $('save').disabled = !changed;
  $('restore').disabled = !changed;
  $('scoreName').classList.toggle('sel', !!(ui.sel && ui.sel.length === 0 && ui.panel === 'sheet'));
  // its length is the one stepper, as a length is everywhere; a piece has no allotment of its own:
  // it shows how long it is, and is not given a length here
  const given = L.elastic && !K.isPiece(S, r);
  const step = $('lengthStep');
  step.hidden = !given;
  $('lengthFixed').hidden = given;
  if (given) {
    // not while its value is being typed in; after − or +, that button keeps the focus
    const focused = document.activeElement;
    const typing = focused instanceof HTMLInputElement && step.contains(focused);
    const pressed =
      focused instanceof HTMLButtonElement && step.contains(focused) ? focused.getAttribute('aria-label') : null;
    if (!typing) {
      step.replaceChildren(
        lenStepper(lengthOf(r), (v) => {
          if (Math.round(v) <= 0) {
            toast(LEN_HINT);
            render();
          } else mutate(() => K.set(S, root(), 'length', { min: Math.round(v), max: Math.round(v) }));
        }),
      );
      if (pressed) step.querySelector<HTMLButtonElement>(`button[aria-label="${pressed}"]`)?.focus();
    }
  } else setTime($('lengthFixed'), K.fmtRange(K.range(S, r)));
  $('play').disabled = !L.fits || !K.contents(S, r).length;
}

// ---------- the notation ----------
/** Where a dragged object can land: a score (by path) and an index in it, at a place on the axis. */
export interface Drop {
  score: number[];
  index: number;
  main: number;
  depth: number;
}

type RowType = 'event' | 'silence' | 'fill' | 'empty';
interface Row {
  type: RowType;
  it: Item;
  main: number;
  size: number;
  depth: number;
  inRep: boolean;
}
interface Brace {
  it: Item;
  start: number;
  end: number;
  depth: number;
  inRep: boolean;
}
const SVG = 'http://www.w3.org/2000/svg';
const samePath = (a: readonly number[], b: readonly number[]): boolean =>
  a.length === b.length && a.every((v, i) => v === b[i]);
const pathAttr = (p: readonly number[]): string => p.join('.');
/** The path a notation node stands for. */
export const pathOf = (node: HTMLElement): number[] => {
  const p = node.dataset['path'] ?? '';
  return p === '' ? [] : p.split('.').map(Number);
};

let measurer: CanvasRenderingContext2D | null = null;
/** The width of text in the display face, light, at a step of the type scale. */
function textWidth(text: string, step: string): number {
  measurer ??= document.createElement('canvas').getContext('2d');
  const size = cssVar(step) || '16px';
  if (!measurer) return text.length * Number.parseFloat(size) * 0.55;
  measurer.font = `300 ${size} ${cssVar('--f-display')}`;
  return measurer.measureText(text).width;
}
/** The width of a name as the notation sets it. */
const nameWidth = (name: string): number => textWidth(name, '--t-lead');
/** The widest an item's name makes it across the timeline; a longer name is cut short until hovered. */
const NAME_MAX = 170;

/** The timeline's ink: solid, so where strokes meet there is no darker seam. */
const INK = 'color-mix(in srgb, var(--sage) 75%, var(--bg))';

/** Changed by you: a built-in practice's own parts (its soft bells, its lines) are as it was written. */
const changedHere = (id: string): boolean => !S.builtin[id] && K.isModified(S, id);

/** The grip: six dots, the handle that moves the selected object. */
const GRIP =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="currentColor"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></g></svg>';
/** Where a widget sat: its place, and its size when it has one of its own (a score's box). */
interface Was {
  x: number;
  y: number;
  w: string;
  h: string;
}
const wasOf = (n: HTMLElement): Was => ({
  x: Number.parseFloat(n.style.left) || 0,
  y: Number.parseFloat(n.style.top) || 0,
  w: n.style.width,
  h: n.style.height,
});
/**
 * Slide each keyed widget from where it was to where it is, so space opens and closes rather than
 * jumping; what is new fades in, and the ink fades in over the move.
 */
function slideFrom(box: HTMLElement, ink: SVGElement, before: Map<string, Was>): void {
  if (reducedMotion() || !before.size) return;
  const ease = { duration: 220, easing: 'cubic-bezier(0.3, 0.7, 0.2, 1)' };
  const seen = new Set<string>();
  let moved = false;
  for (const n of box.querySelectorAll<HTMLElement>('[data-key]')) {
    const key = n.dataset['key'] ?? '';
    const was = seen.has(key) ? undefined : before.get(key);
    seen.add(key);
    if (!was) {
      n.animate([{ opacity: 0 }, { opacity: getComputedStyle(n).opacity }], ease);
      continue;
    }
    const now = wasOf(n);
    const dx = was.x - now.x;
    const dy = was.y - now.y;
    const sized = was.w !== now.w || was.h !== now.h;
    if (!dx && !dy && !sized) continue;
    moved = true;
    const t = n.style.transform;
    const from: Keyframe = { transform: `translate(${dx}px, ${dy}px) ${t}` };
    const to: Keyframe = { transform: t || 'none' };
    if (sized && was.w && was.h) {
      Object.assign(from, { width: was.w, height: was.h });
      Object.assign(to, { width: now.w, height: now.h });
    }
    n.animate([from, to], ease);
  }
  if (moved) ink.animate([{ opacity: 0.2 }, { opacity: 1 }], ease);
}

/** Draw the notation; returns where things can be dropped on it. */
export function renderNotation(): Geometry {
  const L = lastLayout;
  if (!L) return ui.geometry;
  const box = $('notation');
  // where each keyed widget was, so the redraw can slide it from there (see `slideFrom`)
  const before = new Map<string, Was>();
  for (const n of box.querySelectorAll<HTMLElement>('[data-key]')) {
    const key = n.dataset['key'] ?? '';
    if (!before.has(key)) before.set(key, wasOf(n));
  }
  box.textContent = '';
  const land = landscape.matches;
  const rows: Row[] = [];
  const braces: Brace[] = [];
  const drops: Drop[] = [];
  let maxDepth = 0;
  const canvas = $('canvas');
  // larger in landscape when there is room for it (a tablet, not a phone on its side)
  const k = land && canvas.clientHeight > 520 ? 1.5 : 1;
  const SIZE: Record<RowType, number> = { event: 74 * k, silence: 62 * k, fill: 92 * k, empty: 48 * k };
  // a silence (or a fill) shorter than BRIEF is drawn short, a longer one long: the eye tells a
  // breath between bells from a sitting
  const BRIEF = 30;
  const SPAN: Record<'silence' | 'fill', readonly [brief: number, long: number]> = {
    silence: [40 * k, 104 * k],
    fill: [64 * k, 132 * k],
  };
  let main = land ? 60 : 34;
  // room inside a box at each end: the repeat's arrow (14 in from the box, and 5 more for each
  // level it is nested) and then a hair before the first row's ground, as close as it sits on top
  const PAD = 18;
  const padAt = (depth: number): number => PAD + 5 * depth;
  const walk = (items: readonly Item[], scorePath: number[], depth: number, inRep: boolean): void => {
    maxDepth = Math.max(maxDepth, depth);
    items.forEach((it, i) => {
      drops.push({ score: scorePath, index: i, main, depth });
      const start = main;
      if (it.kind === 'score') {
        const kids = it.children ?? [];
        // room inside the box at both ends, where a repeat's arrow meets the line
        main += padAt(depth);
        walk(kids, it.path, depth + 1, inRep || it.repeat != null);
        if (!kids.length) {
          rows.push({ type: 'empty', it, main, size: SIZE.empty, depth: depth + 1, inRep });
          main += SIZE.empty;
        }
        main += padAt(depth);
        braces.push({ it, start, end: main, depth, inRep });
      } else {
        const type: RowType = it.kind === 'fill' ? 'fill' : it.kind === 'silence' ? 'silence' : 'event';
        // across, an item is as wide as its name needs, a silence as its length does (its label is
        // centred under it); down, the label has the width beside it
        // an item's width follows its name only so far: past NAME_MAX the name is cut short, and shown
        // whole (wrapped) when it is hovered or selected; the word for its change is a line of its own
        const parts = K.nameParts(S, it.id);
        const label =
          type === 'event'
            ? parts.base
            : type === 'silence'
              ? it.lenRange
                ? K.fmtRange(it.lenRange)
                : ''
              : K.fmtLen(it.len);
        const need =
          type === 'event'
            ? Math.max(nameWidth(label), parts.change ? textWidth(parts.change, '--t-small') : 0)
            : nameWidth(label);
        const base = type === 'event' ? SIZE.event : SPAN[type][it.len < BRIEF ? 0 : 1];
        const size = land ? Math.max(base, Math.min(NAME_MAX, need) + 18) : base;
        rows.push({ type, it, main, size, depth, inRep });
        main += size;
      }
    });
    drops.push({ score: scorePath, index: items.length, main, depth });
  };
  // a whole score that repeats gets its arrow in a lane of its own, outside every box
  const rootRep = L.item.children?.length ? K.repeatOf(S, L.item.id) : null;
  const rootStart = main;
  if (rootRep != null) main += PAD;
  walk(L.item.children ?? [], [], 0, false);
  if (rootRep != null) main += PAD;
  const endMain = main;
  main += 40;
  // cross-axis geometry
  const braceW = 22;
  const lanes = maxDepth + (rootRep != null ? 1 : 0);
  const axis = (land ? 72 + 32 * k : 104) + braceW * lanes;
  const P = (m: number, c: number) => (land ? { x: m, y: c } : { x: c, y: m });
  const place = (node: HTMLElement, m: number, c: number, anchor = 'translate(-50%, -50%)'): void => {
    const p = P(m, c);
    node.style.left = `${p.x}px`;
    node.style.top = `${p.y}px`;
    node.style.transform = anchor;
    box.appendChild(node);
  };
  // the cross axis fits the canvas, which never scrolls that way
  const width = land ? main : Math.max(axis + 140, Math.min(axis + 300, canvas.clientWidth));
  // across, room under the names (a silence's own name too) for a box's name in its corner
  // across, room under the names for a change's line when any item shows one, so a group's own
  // name in its corner keeps clear of it
  const changeLine = rows.some((r) => r.type === 'event' && K.nameParts(S, r.it.id).change !== null);
  const height = land ? axis + 120 + (changeLine ? 22 : 0) : main;
  box.style.width = `${width}px`;
  // a row's ground stops short of its neighbours' along the line, and reaches past it across
  box.style.setProperty('--ground', land ? '-8px 2px 0' : '2px -8px');
  box.style.height = `${height}px`;
  box.style.margin = land ? `${Math.max(8, (canvas.clientHeight - height) / 2 - 20)}px auto 0` : '0 auto';
  /** room for an item's name: beside it in portrait, under it in landscape */
  const nameRoom = (size: number): number => (land ? size - 6 : width - axis - 96);

  // ink: the line, broken by fills into three dots; braces
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('class', 'ink');
  svg.setAttribute('width', String(width));
  svg.setAttribute('height', String(height));
  svg.setAttribute('aria-hidden', 'true');
  // where a length too short ends (set once the rows are known): the line past it is drawn red
  let endAt: number | null = null;
  const line = (m1: number, m2: number, sel = false, faint = false): void => {
    if (endAt != null && !faint && m2 > endAt + 0.5) {
      const cut = endAt;
      if (m1 < cut - 0.5) segment(m1, cut, sel, false, false);
      segment(Math.max(m1, cut), m2, sel, false, true);
    } else segment(m1, m2, sel, faint, false);
  };
  const segment = (m1: number, m2: number, sel: boolean, faint: boolean, past: boolean): void => {
    const a = P(m1, axis);
    const b = P(m2, axis);
    const l = document.createElementNS(SVG, 'line');
    l.setAttribute('x1', String(a.x));
    l.setAttribute('y1', String(a.y));
    l.setAttribute('x2', String(b.x));
    l.setAttribute('y2', String(b.y));
    l.style.stroke = past ? 'var(--warn)' : sel ? 'var(--sage)' : INK;
    l.setAttribute('stroke-width', sel ? '3.5' : '2');
    l.setAttribute('stroke-linecap', 'round');
    if (faint) {
      l.style.stroke = 'var(--muted)';
      l.style.opacity = '0.5';
      l.setAttribute('stroke-dasharray', '2 6');
    }
    svg.appendChild(l);
  };
  const dot = (m: number, r: number): void => {
    const p = P(m, axis);
    const c = document.createElementNS(SVG, 'circle');
    c.setAttribute('cx', String(p.x));
    c.setAttribute('cy', String(p.y));
    c.setAttribute('r', String(r));
    c.style.fill = INK;
    svg.appendChild(c);
  };
  if (!rows.length) {
    line(10, 70);
    place(
      el('div', 'empty-hint', 'Tap + to add a bell.'),
      40,
      axis + 30,
      land ? 'translate(-50%, 24px)' : 'translate(0, -50%)',
    );
  }
  const first = rows[0];
  const last = rows[rows.length - 1];
  const isSel = (it: Item): boolean => !!ui.sel && samePath(ui.sel, it.path);
  // a repeat that the time holds no run of is skipped: what is in it is drawn faded, on a faint
  // dashed line, and the line jumps over it (still all there to select and change)
  const skippedPaths = braces.filter((b) => skipped(b.it)).map((b) => b.it.path);
  const within = (p: readonly number[], q: readonly number[]): boolean =>
    p.length >= q.length && q.every((x, i) => p[i] === x);
  const inSkipped = (p: readonly number[]): boolean => skippedPaths.some((q) => within(p, q));
  /** where the selected object's grip goes, once it is drawn */
  let gripAt: { path: number[]; m: number; c: number } | null = null;
  // at the row's far end (down only: across, the selected object is its own handle)
  const far = width - 30;
  // each time is stamped once, wherever it first appears
  const stamped = new Set<number>();
  // upright, the times share one right edge, set by the longest (the end), left of the braces
  const longest = Math.ceil(textWidth(K.fmtClock(L.item.len ?? 0), '--t-body'));
  const stampRight = Math.min(axis - braceW * lanes - 20, Math.max(60, longest + 12));
  // the times are gathered, then placed so none is drawn over another (see `placeStamps`)
  const stamps: { m: number; st: HTMLElement; rank: number; w: number }[] = [];
  const stamp = (m: number, t: number | null, key: string, rank = 1): void => {
    if (t == null || stamped.has(Math.round(t))) return;
    stamped.add(Math.round(t));
    const text = K.fmtClock(t);
    const st = timeEl('div', `stamp${!L.fits && t > lengthOf(root()) + 1e-6 ? ' over' : ''}`, text);
    st.dataset['key'] = `t:${key}`;
    // the start and the end matter most after the end of a length too short
    stamps.push({ m, st, rank: t === 0 || key === 'end' ? Math.max(rank, 2) : rank, w: textWidth(text, '--t-body') });
  };
  /**
   * Each time where it falls, unless it would be drawn over one that matters more (the end of a
   * length too short, then the start and the end, then the earlier): that one is left out.
   */
  const placeStamps = (): void => {
    const kept: { lo: number; hi: number }[] = [];
    const order = stamps.map((s, i) => ({ ...s, i })).sort((a, b) => b.rank - a.rank || a.i - b.i);
    for (const s of order) {
      // across, as wide as its text and a gap; down, a line's height
      const half = land ? s.w / 2 + 8 : 13;
      const lo = s.m - half;
      const hi = s.m + half;
      if (kept.some((k) => lo < k.hi && hi > k.lo)) continue;
      kept.push({ lo, hi });
      place(
        s.st,
        s.m,
        land ? axis - 62 - braceW * lanes - (lanes ? 26 : 0) : stampRight,
        land ? 'translate(-50%, -50%)' : 'translate(-100%, -50%)',
      );
    }
  };
  const ownName = (ann: HTMLElement, r: Row): void => {
    const own = K.obj(S, r.it.id).own.name;
    if (!own) return;
    const s = el('span', 'sub', own);
    s.style.display = 'block';
    s.style.marginLeft = '0';
    s.style.maxWidth = `${nameRoom(r.size)}px`;
    s.style.overflow = 'hidden';
    s.style.textOverflow = 'ellipsis';
    ann.appendChild(s);
  };
  // a length too short: the score is drawn at what it needs, and the end where the length falls;
  // what begins at or after the end, or runs past it, cannot do its job and is drawn red
  const given = lengthOf(root());
  const short = !L.fits;
  const over = (it: Item): boolean =>
    short && !inSkipped(it.path) && it.t != null && (it.t >= given - 1e-6 || it.t + it.len > given + 1e-6);
  endAt = null;
  if (short)
    for (const r of rows) {
      const t = r.it.t;
      if (t == null || inSkipped(r.it.path) || r.inRep || !over(r.it)) continue;
      // inside a silence or fill that runs past it, as far along as the time is; before anything else
      endAt = t < given && r.it.len > 0 ? r.main + (r.size * (given - t)) / r.it.len : r.main;
      break;
    }
  const node = (it: Item, sel: boolean): HTMLDivElement => {
    const n = el('div', `nrow${sel ? ' sel' : ''}${inSkipped(it.path) ? ' skipped' : ''}${over(it) ? ' over' : ''}`);
    n.dataset['path'] = pathAttr(it.path);
    n.dataset['key'] = it.id;
    // across, every row reaches as far down as the longest label, so all are hovered alike
    if (land) n.style.minHeight = `${changeLine ? 98 : 84}px`;
    return n;
  };
  for (const r of rows) {
    const mid = r.main + r.size / 2;
    const sel = isSel(r.it);
    if (r.type === 'event' || r.type === 'empty') {
      // the line begins and ends at the outer events, never beyond them
      const a = r === first ? mid : r.main;
      const z = r === last ? mid : r.main + r.size;
      if (z > a) line(a, z, false, inSkipped(r.it.path));
      if (r.type === 'empty') {
        place(el('div', 'empty-hint', 'empty'), mid, axis + 20, land ? 'translate(-50%, 18px)' : 'translate(0, -50%)');
        continue;
      }
      if (!r.inRep) stamp(mid, r.it.t, r.it.id);
      const n = node(r.it, sel);
      const mod = changedHere(r.it.id);
      n.appendChild(glyphEl(r.it.id, mod));
      // its name beside it (what changed is in the name), and the length under it when it has one
      const ann = el('span', 'ann');
      const { base, change } = K.nameParts(S, r.it.id);
      const name = el('span', 'nname', base);
      name.style.maxWidth = `${nameRoom(r.size)}px`;
      ann.appendChild(name);
      if (change) {
        const ch = el('span', 'nchange', change);
        ch.style.maxWidth = `${nameRoom(r.size)}px`;
        ann.appendChild(ch);
      }
      const kind = r.it.kind;
      if (kind === 'sound' && r.it.lenRange)
        ann.appendChild(timeEl('span', 'len', r.it.known === false ? K.fmtRange(r.it.lenRange) : K.fmtLen(r.it.len)));
      ann.style.marginLeft = land ? '0' : '16px';
      if (land) ann.style.textAlign = 'center';
      n.appendChild(ann);
      if (land) {
        n.style.flexDirection = 'column';
        n.style.gap = '8px';
      }
      // it fills its slot along the line, so its ground meets its neighbours' and never overlaps them
      n.style[land ? 'width' : 'height'] = `${r.size}px`;
      place(n, mid, axis, land ? 'translate(-50%, -23px)' : 'translate(-23px, -50%)');
      if (sel) gripAt = { path: r.it.path, m: mid, c: far };
    } else if (r.type === 'silence') {
      line(r.main, r.main + r.size, sel, inSkipped(r.it.path));
      const n = node(r.it, sel);
      const ann = timeEl('span', 'ann rest', r.it.lenRange ? K.fmtRange(r.it.lenRange) : '');
      // a silence is its length; a name of its own is shown beside it
      ownName(ann, r);
      n.appendChild(ann);
      // down, its length starts where item names do (axis + 39: half a glyph and the name's gap)
      // across, its length on the names' line (glyph's half, 23, and their gap, 8), centred under it
      // it begins where an item's glyph does, so it is as tall (across) or as wide (down) to hover
      n.style.padding = land ? '54px 4px 4px' : '10px 10px 10px 62px';
      if (land) {
        ann.style.textAlign = 'center';
        n.style.justifyContent = 'center';
        n.style.alignItems = 'flex-start';
      }
      n.style[land ? 'width' : 'height'] = `${r.size}px`;
      place(n, mid, axis, land ? 'translate(-50%, -23px)' : 'translate(-23px, -50%)');
      if (sel) gripAt = { path: r.it.path, m: mid, c: far };
    } else {
      // three dots about the line's width, close together, with clear space before the line resumes
      line(r.main, mid - 22, sel, inSkipped(r.it.path));
      line(mid + 22, r.main + r.size, sel, inSkipped(r.it.path));
      for (const off of [-7, 0, 7]) dot(mid + off, sel ? 2.2 : 1.6);
      if (!r.inRep) stamp(r.main + 6, r.it.t, r.it.id);
      const n = node(r.it, sel);
      const ann = timeEl('span', 'ann rest', r.it.known !== false ? K.fmtLen(r.it.len) : '');
      ownName(ann, r);
      n.appendChild(ann);
      // it begins where an item's glyph does, so it is as tall (across) or as wide (down) to hover
      n.style.padding = land ? '54px 4px 4px' : '10px 10px 10px 62px';
      if (land) {
        ann.style.textAlign = 'center';
        n.style.justifyContent = 'center';
        n.style.alignItems = 'flex-start';
      }
      n.style[land ? 'width' : 'height'] = `${r.size}px`;
      place(n, mid, axis, land ? 'translate(-50%, -23px)' : 'translate(-23px, -50%)');
      if (sel) gripAt = { path: r.it.path, m: mid, c: far };
    }
  }
  if (last && last.type !== 'event' && L.item.known !== false) stamp(last.main + last.size, L.item.len, 'end');
  if (endAt != null) {
    // the end, where the length falls: a bar across the line, stamped with the length
    const a = P(endAt, axis - 16);
    const b = P(endAt, axis + 16);
    const bar = document.createElementNS(SVG, 'line');
    bar.setAttribute('x1', String(a.x));
    bar.setAttribute('y1', String(a.y));
    bar.setAttribute('x2', String(b.x));
    bar.setAttribute('y2', String(b.y));
    bar.style.stroke = 'var(--warn)';
    bar.setAttribute('stroke-width', '3');
    bar.setAttribute('stroke-linecap', 'round');
    svg.appendChild(bar);
    const st = timeEl('div', 'stamp endshort', K.fmtClock(given));
    st.dataset['key'] = 't:short';
    st.title = `The length ends here; this ${needsText(L.required)}`;
    stamps.push({ m: endAt, st, rank: 3, w: textWidth(K.fmtClock(given), '--t-body') });
  }
  // a score inside the score: a tinted box behind its items; a repeat, an arrow back to its start
  const backs: HTMLElement[] = [];
  const pt = (m: number, c: number): string => {
    const p = P(m, c);
    return `${p.x} ${p.y}`;
  };
  /** A repeat: from the end, back along the side at `x`, into the line at the start, its count on it. */
  const arrow = (
    it: Item,
    rep: number | 'all',
    top: number,
    bot: number,
    x: number,
    sel: boolean,
    handle: boolean,
  ): void => {
    const r = 10;
    const tip = axis - 5;
    const fits = runsFit(it);
    // three ways a repeat is drawn, as it will play: it repeats (the arrow back, solid); it is set to
    // repeat but only one run fits (the arrow back, faint and dashed); no run fits, so it is skipped
    // (the arrow turned forward: the line jumps over it)
    const skip = skipped(it);
    const short = !skip && rep !== 'all' && fits.most < rep;
    const once = short && fits.most <= 1;
    // the arrow leaves the line at `from` and comes back down to it at `to`, its head there
    const [from, to] = skip ? [top, bot] : [bot, top];
    const s = Math.sign(to - from);
    const path = document.createElementNS(SVG, 'path');
    path.setAttribute(
      'd',
      `M${pt(from, axis)} L${pt(from, x + r)} Q${pt(from, x)} ${pt(from + s * r, x)} L${pt(to - s * r, x)} Q${pt(to, x)} ${pt(to, x + r)} L${pt(to, tip)} M${pt(to - 5, tip - 7)} L${pt(to, tip)} L${pt(to + 5, tip - 7)}`,
    );
    path.setAttribute('fill', 'none');
    // drawn as the timeline is: same colour, weight and opacity
    path.style.stroke = sel ? 'var(--sage)' : INK;
    path.setAttribute('stroke-width', sel ? '3.5' : '2');
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
    if (once) {
      path.setAttribute('stroke-dasharray', '2 6');
      path.style.opacity = '0.6';
    }
    svg.appendChild(path);
    // a count asked for that the time cannot hold says how many do fit, out of it
    const lb = el(
      'div',
      `replabel${once ? ' faint' : ''}`,
      skip ? 'skipped' : rep === 'all' ? `${fits.said}×` : short ? `${fits.said} of ${rep}×` : `${rep}×`,
    );
    lb.dataset['key'] = `r:${it.id}`;
    lb.title = skip
      ? 'Does not fit in the time it has: skipped'
      : rep === 'all'
        ? 'As many times as fit'
        : short
          ? `Set to ${rep} times; ${fits.said} fit`
          : `${rep} times`;
    place(lb, (top + bot) / 2, x);
    if (!handle) return;
    // a nested score's arrow is its handle on a touch screen (the whole score has none)
    lb.dataset['path'] = pathAttr(it.path);
    const hit = el('div', 'bracehit');
    hit.dataset['path'] = pathAttr(it.path);
    hit.title = K.displayName(S, it.id);
    const h1 = P(top, x - 12);
    const h2 = P(bot, x + 12);
    Object.assign(hit.style, {
      left: `${h1.x}px`,
      top: `${h1.y}px`,
      width: `${h2.x - h1.x}px`,
      height: `${h2.y - h1.y}px`,
    });
    box.insertBefore(hit, lb);
  };
  if (rootRep != null && first && last) {
    // the line reaches out past the first and last items to meet the arrow
    const top = rootStart + 10;
    const bot = endMain - 10;
    line(top, first.type === 'event' ? first.main + first.size / 2 : first.main);
    line(last.type === 'event' ? last.main + last.size / 2 : last.main + last.size, bot);
    arrow(L.item, rootRep, top, bot, axis - braceW * lanes - 16, false, false);
  }
  // the line runs on through each box's room at its ends (never past the score's first or last item)
  const lineFrom = first ? (first.type === 'event' ? first.main + first.size / 2 : first.main) : 0;
  const lineTo = last ? (last.type === 'event' ? last.main + last.size / 2 : last.main + last.size) : 0;
  const run = (a: number, z: number): void => {
    const a2 = Math.max(a, lineFrom);
    const z2 = Math.min(z, lineTo);
    if (z2 > a2) line(a2, z2);
  };
  for (const b of braces) {
    const pad = padAt(b.depth);
    if (!inSkipped(b.it.path)) {
      run(b.start, b.start + pad);
      run(b.end - pad, b.end);
      continue;
    }
    // into a skipped box, the line runs on as itself to where the jump leaves it, and faintly after
    const leave = b.start + 14 + 5 * b.depth;
    const land_ = b.end - 14 - 5 * b.depth;
    // the outermost skipped box is where the main line jumps; inside it, everything is faint
    const outer = !inSkipped(b.it.path.slice(0, -1));
    const span = (a: number, z: number, faint: boolean): void => {
      const a2 = Math.max(a, lineFrom);
      const z2 = Math.min(z, lineTo);
      if (z2 > a2) line(a2, z2, false, faint);
    };
    span(b.start, leave, !outer);
    span(leave, b.start + pad, true);
    span(b.end - pad, land_, true);
    span(land_, b.end, !outer);
  }
  for (const b of braces) {
    const inset = 5 * b.depth;
    const m1 = b.start + 4 + inset;
    const m2 = b.end - 4 - inset;
    const c1 = axis - braceW * (maxDepth - b.depth) - 30;
    const c2 = (land ? height : width) - 8 - 8 * b.depth;
    const sel = isSel(b.it);
    if (sel) gripAt = { path: b.it.path, m: m2 - 26, c: c2 - 26 };
    // the box is the score: tap it to select it; its grip, once selected, moves it
    const back = el('div', `scorebox${sel ? ' sel' : ''}${inSkipped(b.it.path) ? ' skipped' : ''}`);
    back.dataset['key'] = `b:${b.it.id}`;
    back.dataset['path'] = pathAttr(b.it.path);
    back.title = K.displayName(S, b.it.id);
    const a = P(m1, c1);
    const z = P(m2, c2);
    Object.assign(back.style, { left: `${a.x}px`, top: `${a.y}px`, width: `${z.x - a.x}px`, height: `${z.y - a.y}px` });
    backs.push(back);
    if (!b.inRep && b.it.t != null) stamp(b.start + 8, b.it.t, b.it.id);
    // its plain name, quietly, in its far corner: the repeat is on the arrow, so no change words
    const nm = el('div', 'boxname', K.resolve(S, b.it.id, 'name') || K.displayName(S, b.it.id));
    nm.dataset['key'] = `n:${b.it.id}`;
    const rep = K.repeatOf(S, b.it.id);
    // across, in its lower right corner, under everything in it
    if (land) place(nm, m2 - 12, c2 - 10, 'translate(-100%, -100%)');
    else place(nm, m1 + 8, c2 - 14, 'translate(-100%, 0)');
    if (rep == null) {
      if (changedHere(b.it.id)) place(modDot(b.it.id, 'boxmark'), m1 + 14, c1 + 14);
      continue;
    }
    arrow(b.it, rep, m1 + 10, m2 - 10, c1 + 14, sel, true);
  }
  // the selected object's grip: the one place a drag in the score starts
  // (across, there is none: the selected object is its own handle, as it is down too)
  if (gripAt && !land) {
    const g = el('div', 'grip');
    g.innerHTML = GRIP;
    g.dataset['path'] = pathAttr(gripAt.path);
    g.title = 'Drag to move';
    g.setAttribute('aria-label', 'Drag to move');
    place(g, gripAt.m, gripAt.c);
  }
  placeStamps();
  box.prepend(svg);
  // the boxes go under the ink, deepest last
  box.prepend(...backs);
  slideFrom(box, svg, before);
  return { drops, land, axis, braceW };
}
