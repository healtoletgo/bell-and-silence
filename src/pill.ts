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
    // at the bottom there is nothing filled, and no edge to draw
    fill.classList.toggle('empty', x <= min);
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
  return { el: box, input: inp };
}
