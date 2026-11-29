// Drag and drop: one pointer protocol for score items and catalog cards. A tap selects (or adds);
// moving drags. Dropping on the notation places; dropping on the trash removes.
import { $, el } from '../dom.ts';
import * as K from '../score/index.ts';
import { type Drop, drops, geom, landscape } from './notation.ts';
import { addFromCatalog } from './sheet.ts';
import { mutate, render, root, S, st } from './store.ts';

/** What is dragged: an object in the score (by path), or a catalog prototype. */
export type Source = { path: number[] } | { proto: string };
interface Drag {
  source: Source;
  ghost: HTMLElement;
  drop: Drop | null;
  overTrash: boolean;
}
let drag: Drag | null = null;
const startsWith = (a: readonly number[], prefix: readonly number[]): boolean =>
  a.length >= prefix.length && prefix.every((v, i) => a[i] === v);

function startDrag(source: Source, ev: PointerEvent, glyph: Element): void {
  const ghost = glyph.cloneNode(true);
  if (!(ghost instanceof HTMLElement)) return;
  ghost.classList.add('ghost');
  document.body.appendChild(ghost);
  drag = { source, ghost, drop: null, overTrash: false };
  if ('path' in source) $('trash').hidden = false;
  moveDrag(ev);
}
function moveDrag(ev: PointerEvent): void {
  const d = drag;
  if (!d) return;
  d.ghost.style.left = `${ev.clientX}px`;
  d.ghost.style.top = `${ev.clientY}px`;
  const tr = $('trash').getBoundingClientRect();
  const fromScore = 'path' in d.source ? d.source.path : null;
  d.overTrash =
    !!fromScore &&
    ev.clientX >= tr.left - 10 &&
    ev.clientX <= tr.right + 10 &&
    ev.clientY >= tr.top - 10 &&
    ev.clientY <= tr.bottom + 10;
  $('trash').classList.toggle('over', d.overTrash);
  const notation = $('notation');
  const box = notation.getBoundingClientRect();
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
    // beside the braces means inside; beyond the line means outside
    const deep = geom.land ? crossP > geom.axis + 20 : crossP < geom.axis - 12;
    for (const x of near) if (!best || (deep ? x.depth > best.depth : x.depth < best.depth)) best = x;
    // never into itself
    if (fromScore && best && startsWith(best.score, fromScore)) best = null;
  }
  d.drop = best;
  let mark = notation.querySelector<HTMLElement>('.dropmark');
  if (best) {
    if (!mark) {
      mark = el('div', 'dropmark');
      notation.appendChild(mark);
    }
    const len = 70;
    const c = geom.axis;
    if (geom.land)
      Object.assign(mark.style, {
        left: `${best.main - 2}px`,
        top: `${c - len / 2}px`,
        width: '4px',
        height: `${len}px`,
      });
    else
      Object.assign(mark.style, {
        top: `${best.main - 2}px`,
        left: `${c - len / 2 - best.depth * 8}px`,
        height: '4px',
        width: `${len}px`,
      });
  } else mark?.remove();
}
function endDrag(): void {
  const d = drag;
  if (!d) return;
  drag = null;
  d.ghost.remove();
  $('trash').hidden = true;
  $('trash').classList.remove('over');
  $('notation').querySelector('.dropmark')?.remove();
  const src = d.source;
  if ('path' in src && d.overTrash) {
    st.sel = null;
    st.sheet = false;
    mutate(() => K.remove(S, root(), src.path), 'Removed.');
    return;
  }
  const drop = d.drop;
  if (!drop) return;
  if ('proto' in src) {
    addFromCatalog(src.proto, drop.score, drop.index);
    return;
  }
  const wasSel = st.sel?.join('.') === src.path.join('.');
  const np = mutate(() => K.move(S, root(), src.path, drop.score, drop.index));
  if (np && wasSel) {
    st.sel = np;
    render();
  }
}

/** Bind the pointer protocol to a container; `sourceOf` finds what a press is on. */
export function bindPointer(
  container: HTMLElement,
  sourceOf: (target: Element) => { node: HTMLElement; source: Source } | null,
  onTap: (source: Source) => void,
): void {
  container.addEventListener('pointerdown', (ev) => {
    if (!(ev.target instanceof Element) || ev.button !== 0) return;
    const t = sourceOf(ev.target);
    if (!t) return;
    const x0 = ev.clientX;
    const y0 = ev.clientY;
    let dragging = false;
    const strip = container === $('strip');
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
        // in the catalog strip, moving along it scrolls; moving out of it drags
        if (strip && e.pointerType !== 'mouse') {
          const along = landscape.matches ? Math.abs(dy) : Math.abs(dx);
          const across = landscape.matches ? Math.abs(dx) : Math.abs(dy);
          if (along > across) {
            cleanup();
            return;
          }
        }
        dragging = true;
        try {
          t.node.setPointerCapture(e.pointerId);
        } catch {
          // fine
        }
        startDrag(t.source, e, t.node.querySelector('.glyph') ?? t.node);
      }
      moveDrag(e);
      e.preventDefault();
    };
    const up = (e: PointerEvent): void => {
      cleanup();
      if (dragging) endDrag();
      else if (e.type === 'pointerup') onTap(t.source);
    };
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  });
}
