// The one slider: a pill whose track is the control, filled to its value, its name inside at the
// left and its value at the right. The sheet's properties and the player's volumes are both this.
import { el } from './dom.ts';

export interface PillOptions {
  label: string;
  /** least, most, step */
  range: readonly [number, number, number];
  value: number;
  /** the value as it is said */
  text: (x: number) => string;
  /** as it moves */
  input?: (x: number) => void;
  /** where it is let go */
  change?: (x: number) => void;
  /** a faint tick at a value (where it was built), saying so on hover */
  mark?: { at: number; title: string };
}
export interface Pill {
  el: HTMLLabelElement;
  input: HTMLInputElement;
}
export function pill(o: PillOptions): Pill {
  const [min, max, step] = o.range;
  const at = (x: number): string => `${(100 * (Math.min(max, Math.max(min, x)) - min)) / (max - min || 1)}%`;
  const box = el('label', 'pill');
  const fill = el('span', 'pfill');
  const val = el('span', 'pval', o.text(o.value));
  const inp = el('input', 'pin');
  Object.assign(inp, { type: 'range', min: String(min), max: String(max), step: String(step), value: String(o.value) });
  inp.setAttribute('aria-label', o.label);
  const show = (x: number): void => {
    fill.style.width = at(x);
    box.style.setProperty('--p', String(Number.parseFloat(at(x)) / 100));
    // at the bottom there is nothing filled, and at the top it is all filled: no edge to draw
    fill.classList.toggle('empty', x <= min);
    fill.classList.toggle('full', x >= max);
    box.classList.toggle('off', x <= min);
    val.textContent = o.text(x);
  };
  show(o.value);
  box.append(fill);
  if (o.mark) {
    const tick = el('span', 'ptick');
    tick.style.left = at(o.mark.at);
    tick.title = o.mark.title;
    box.appendChild(tick);
  }
  box.append(el('span', 'plabel', o.label), val, inp);
  inp.addEventListener('input', () => {
    show(Number(inp.value));
    o.input?.(Number(inp.value));
  });
  inp.addEventListener('change', () => o.change?.(Number(inp.value)));
  slide(inp, box);
  return { el: box, input: inp };
}

/**
 * A range input moved from anywhere on `area` (its pill or row, which it covers): a touch browser
 * (iOS) moves a range only from its thumb, which a pill hides, so the input takes no presses itself
 * and the area moves it. A move across takes it to the finger; a tap sets it there; a finger's move
 * up or down is left to the page (it scrolls, and nothing changes). Keys still move the input.
 */
export function slide(inp: HTMLInputElement, area: HTMLElement): void {
  inp.style.pointerEvents = 'none';
  area.style.touchAction = 'pan-y';
  area.addEventListener('pointerdown', (e) => {
    // a button on the row (its changed dot) is its own
    if (inp.disabled || e.button !== 0 || (e.target instanceof Element && e.target.closest('button'))) return;
    const x0 = e.clientX;
    const y0 = e.clientY;
    const was = inp.value;
    // a mouse slides at once; a finger first says which way it means
    let moving = e.pointerType === 'mouse';
    let scrolling = false;
    const to = (x: number): void => {
      const r = area.getBoundingClientRect();
      const min = Number(inp.min);
      const max = Number(inp.max);
      const up = area.classList.contains('up');
      const u = Math.min(1, Math.max(0, up ? (r.bottom - 14 - x) / (r.height - 28 || 1) : (x - r.left) / (r.width || 1)));
      inp.value = String(min + u * (max - min));
      inp.dispatchEvent(new Event('input', { bubbles: true }));
    };
    const move = (m: PointerEvent): void => {
      if (m.pointerId !== e.pointerId || scrolling) return;
      if (!moving) {
        const dx = Math.abs(area.classList.contains('up') ? m.clientY - y0 : m.clientX - x0);
        const dy = Math.abs(area.classList.contains('up') ? m.clientX - x0 : m.clientY - y0);
        if (Math.max(dx, dy) < 6) return;
        scrolling = dy > dx;
        if (scrolling) return;
        moving = true;
      }
      m.preventDefault();
      to(area.classList.contains('up') ? m.clientY : m.clientX);
    };
    const end = (u: PointerEvent): void => {
      if (u.pointerId !== e.pointerId) return;
      area.removeEventListener('pointermove', move);
      area.removeEventListener('pointerup', end);
      area.removeEventListener('pointercancel', end);
      if (u.type === 'pointerup' && !scrolling) to(area.classList.contains('up') ? u.clientY : u.clientX);
      if (inp.value !== was) inp.dispatchEvent(new Event('change', { bubbles: true }));
    };
    e.preventDefault();
    inp.focus({ preventScroll: true });
    area.setPointerCapture(e.pointerId);
    area.addEventListener('pointermove', move);
    area.addEventListener('pointerup', end);
    area.addEventListener('pointercancel', end);
    if (moving) to(area.classList.contains('up') ? y0 : x0);
  });
}
