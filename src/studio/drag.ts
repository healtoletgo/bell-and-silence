// Drag and drop: one pointer protocol for score items and catalog rows. A tap selects (or adds);
// moving a selected item's grip, or a catalog row, drags the widget itself, and the score shows,
// pale, what a drop there would make.
// Dropping on the notation places; dropping on the trash deletes.
import { $ } from '../dom.ts';
import * as K from '../score/index.ts';
import { addFromCatalog, deleteAt, moveTo } from './edit.ts';
import { type Drop, pathOf, renderHeader, renderNotation } from './notation.ts';
import { preview, root, S } from './store.ts';
import { type Geometry, render, ui } from './ui.ts';

/** What is dragged: an object in the score (by path), or a catalog prototype. */
export type Source = { path: number[] } | { proto: string };
interface Drag {
  source: Source;
  /** the widget the press began on: kept in the page while the drag lasts (see `hold`) */
  node: HTMLElement;
  ghost: HTMLElement;
  /** where in the widget it was picked up */
  off: { x: number; y: number };
  /** the score as it was: drops are found against it, whatever the preview shows */
  base: Geometry;
  drop: Drop | null;
  overTrash: boolean;
  /** what the notation shows now: '' the score as it is, 'trash', or a drop's key */
  shown: string;
}
let drag: Drag | null = null;
const startsWith = (a: readonly number[], prefix: readonly number[]): boolean =>
  a.length >= prefix.length && prefix.every((v, i) => a[i] === v);

/** Pale every widget of the object at `path` (a score's items too). */
function pale(path: readonly number[]): void {
  for (const n of $('notation').querySelectorAll<HTMLElement>('[data-path]'))
    if (startsWith(pathOf(n), path)) n.classList.add('preview');
}

/** The widget to carry: the row or card itself; a score's box, at most a handful in size, with its name. */
function ghostOf(source: Source, node: HTMLElement): { ghost: HTMLElement; rect: DOMRect } {
  let w = node;
  if ('path' in source && !node.classList.contains('nrow')) {
    const b = $('notation').querySelector<HTMLElement>(`.scorebox[data-path="${node.dataset['path'] ?? ''}"]`);
    if (b) w = b;
  }
  const rect = w.getBoundingClientRect();
  const ghost = w.cloneNode(true) as HTMLElement;
  ghost.classList.remove('sel', 'preview');
  ghost.classList.add('ghost');
  delete ghost.dataset['path'];
  ghost.removeAttribute('title');
  ghost.style.transform = 'none';
  if (w.classList.contains('scorebox')) {
    ghost.textContent = w.title;
    ghost.classList.add('ghostbox');
    ghost.style.width = `${Math.min(rect.width, 260)}px`;
    ghost.style.height = `${Math.min(rect.height, 140)}px`;
  } else {
    ghost.style.width = `${rect.width}px`;
    ghost.style.height = `${rect.height}px`;
  }
  return { ghost, rect };
}

function startDrag(source: Source, ev: PointerEvent, node: HTMLElement): void {
  // the press moves to the page: the widget it began on is redrawn (or slides away) while it moves
  try {
    document.documentElement.setPointerCapture(ev.pointerId);
  } catch {
    // fine: the window still hears the pointer
  }
  if ('proto' in source && ui.panel === 'catalog') {
    // the catalog gets out of the way
    ui.panel = 'none';
    render();
  }
  const { ghost, rect } = ghostOf(source, node);
  document.body.appendChild(ghost);
  const w = Number.parseFloat(ghost.style.width);
  const h = Number.parseFloat(ghost.style.height);
  // no text selection while the widget moves, anywhere on the page
  document.body.classList.add('dragging');
  window.getSelection()?.removeAllRanges();
  drag = {
    source,
    node,
    ghost,
    off: { x: Math.min(ev.clientX - rect.left, w - 10), y: Math.min(ev.clientY - rect.top, h - 10) },
    base: ui.geometry,
    drop: null,
    overTrash: false,
    shown: '',
  };
  if ('path' in source) {
    $('trash').hidden = false;
    mark(source.path);
  }
  moveDrag(ev);
}

/**
 * Keep the pressed widget in the page. A touch keeps reporting to the element it began on; if a
 * redraw takes that element out, iOS sends the rest of the touch (the lift included) nowhere the
 * page can hear, and the drag never ends.
 */
function hold(node: HTMLElement): void {
  if (node.isConnected) return;
  let holder = document.getElementById('dragHolder');
  if (!holder) {
    holder = document.createElement('div');
    holder.id = 'dragHolder';
    holder.hidden = true;
    document.body.appendChild(holder);
  }
  holder.appendChild(node);
}

/** Where a path goes once something is inserted at `index` in the score at `score`. */
function shifted(path: readonly number[], score: readonly number[], index: number): number[] {
  const p = path.slice();
  const k = score.length;
  const at = p[k];
  if (p.length > k && startsWith(p, score) && at !== undefined && at >= index) p[k] = at + 1;
  return p;
}
/** Highlight the widgets of the object at exactly `path`: the one being dragged. */
function mark(path: readonly number[]): void {
  const key = path.join('.');
  for (const n of $('notation').querySelectorAll<HTMLElement>('[data-path]'))
    if (pathOf(n).join('.') === key) n.classList.add('sel');
}
/** A drop that would leave it where it is: just before or just after itself. */
function inPlace(path: readonly number[], drop: Drop): boolean {
  const parent = path.slice(0, -1);
  const i = path[path.length - 1] ?? 0;
  return parent.join('.') === drop.score.join('.') && (drop.index === i || drop.index === i + 1);
}

/**
 * Draw the notation for what the drag would do now. The dragged object stays where it is,
 * highlighted, until it is dropped; a pale copy stands where it would land.
 */
function show(d: Drag): void {
  const sel = ui.sel;
  ui.sel = null;
  const src = d.source;
  const drop = d.drop && 'path' in src && inPlace(src.path, d.drop) ? null : d.drop;
  let from = 'path' in src ? src.path : null;
  const ok =
    !!drop &&
    preview(
      () => {
        // a copy, made from the dragged object, so it looks the same and the original stays put
        const proto = 'proto' in src ? src.proto : (K.at(S, root(), src.path) ?? '');
        return K.insert(S, root(), drop.score, drop.index, proto);
      },
      (at) => {
        renderHeader();
        renderNotation();
        if (at.path) pale(at.path);
        if (from) from = shifted(from, drop.score, drop.index);
        if (from) mark(from);
      },
    );
  if (!ok) {
    // no copy to show: a drop in place, a refused drop (which is then no drop), or none at all
    if (d.drop && !drop) {
      // in place: dropping does nothing, and that is fine
    } else d.drop = null;
    renderHeader();
    renderNotation();
    if (from) {
      mark(from);
      if (d.overTrash) pale(from);
    }
  }
  hold(d.node);
  ui.sel = sel;
}

function moveDrag(ev: PointerEvent): void {
  const d = drag;
  if (!d) return;
  d.ghost.style.left = `${ev.clientX - d.off.x}px`;
  d.ghost.style.top = `${ev.clientY - d.off.y}px`;
  const tr = $('trash').getBoundingClientRect();
  const fromScore = 'path' in d.source ? d.source.path : null;
  d.overTrash =
    !!fromScore &&
    ev.clientX >= tr.left - 10 &&
    ev.clientX <= tr.right + 10 &&
    ev.clientY >= tr.top - 10 &&
    ev.clientY <= tr.bottom + 10;
  $('trash').classList.toggle('over', d.overTrash);
  const { drops, ...geom } = d.base;
  const box = $('notation').getBoundingClientRect();
  const mainP = geom.land ? ev.clientX - box.left : ev.clientY - box.top;
  const crossP = geom.land ? ev.clientY - box.top : ev.clientX - box.left;
  const inside =
    ev.clientX >= box.left - 40 &&
    ev.clientX <= box.right + 40 &&
    ev.clientY >= box.top - 40 &&
    ev.clientY <= box.bottom + 40;
  let best: Drop | null = null;
  if (inside && !d.overTrash && drops.length) {
    const bd = Math.min(...drops.map((x) => Math.abs(x.main - mainP)));
    const near = drops.filter((x) => Math.abs(x.main - mainP) <= bd + 14);
    // toward the boxes' side means inside; beyond the line means outside
    const deep = crossP < geom.axis - 12;
    for (const x of near) if (!best || (deep ? x.depth > best.depth : x.depth < best.depth)) best = x;
    // never into itself
    if (fromScore && best && startsWith(best.score, fromScore)) best = null;
  }
  d.drop = best;
  const key = d.overTrash ? 'trash' : best ? `${best.score.join('.')}:${best.index}` : '';
  if (key !== d.shown) {
    d.shown = key;
    show(d);
  }
}
/** End the drag: `apply` makes the drop (or the delete); otherwise nothing changes. Safe to call twice. */
function endDrag(apply: boolean): void {
  const d = drag;
  drag = null;
  // everything the drag put up comes down, whatever state it got into
  for (const g of document.querySelectorAll('.ghost')) g.remove();
  document.getElementById('dragHolder')?.replaceChildren();
  document.body.classList.remove('dragging');
  $('trash').hidden = true;
  $('trash').classList.remove('over');
  if (!d) return;
  const src = d.source;
  const drop = d.drop;
  if (apply && 'path' in src && d.overTrash) deleteAt(src.path);
  else if (apply && drop && 'proto' in src) addFromCatalog(src.proto, drop.score, drop.index);
  else if (apply && drop && 'path' in src) moveTo(src.path, drop.score, drop.index);
  // the click that follows a drag's lift is not a tap
  const swallow = (e: Event): void => {
    e.stopPropagation();
    e.preventDefault();
  };
  window.addEventListener('click', swallow, { capture: true, once: true });
  setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0);
  // whatever happened, draw the score as it now is
  render();
}
/** A drag the page lost track of (the window lost focus, the page was hidden) ends with no change. */
const abandon = (): void => {
  if (drag) endDrag(false);
};
window.addEventListener('blur', abandon);
document.addEventListener('visibilitychange', abandon);

/**
 * Bind the pointer protocol to a container; `sourceOf` finds what a press is on. A press drags
 * only when `canDrag` allows it (in the score, only a press on a grip); otherwise it is a tap.
 */
export function bindPointer(
  container: HTMLElement,
  sourceOf: (target: Element) => { node: HTMLElement; source: Source } | null,
  onTap: (source: Source) => void,
  canDrag: (target: Element) => boolean = () => true,
): void {
  container.addEventListener('pointerdown', (ev) => {
    if (!(ev.target instanceof Element) || ev.button !== 0) return;
    // a new press while a drag is somehow still up: that drag is over
    abandon();
    const t = sourceOf(ev.target);
    if (!t) return;
    const draggable = canDrag(ev.target);
    const x0 = ev.clientX;
    const y0 = ev.clientY;
    let dragging = false;
    // the catalog list scrolls up and down: on touch, only a sideways move drags out of it
    const list = container === $('clist');
    const cleanup = (): void => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
    const move = (e: PointerEvent): void => {
      if (!dragging) {
        const dx = e.clientX - x0;
        const dy = e.clientY - y0;
        if (Math.hypot(dx, dy) < 7) return;
        if (!draggable || (list && e.pointerType !== 'mouse' && Math.abs(dy) > Math.abs(dx))) {
          // not a drag: the page scrolls, and the lift is no tap
          cleanup();
          return;
        }
        dragging = true;
        startDrag(t.source, e, t.node);
      }
      moveDrag(e);
      e.preventDefault();
    };
    const up = (e: PointerEvent): void => {
      cleanup();
      // a lift drops; a cancel (the browser took the gesture) changes nothing
      if (dragging) endDrag(e.type === 'pointerup');
      else if (e.type === 'pointerup') onTap(t.source);
    };
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  });
}
