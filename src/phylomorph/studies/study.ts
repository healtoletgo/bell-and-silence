import { coloursOf, type Frame, type Point, type Scene, scene } from '../../ink/index.ts';

type Options = NonNullable<Parameters<typeof scene>[1]> & { night?: boolean };

export const reduced = matchMedia('(prefers-reduced-motion: reduce)');

export function demo(id: string, build: (s: Scene) => void, options: Options = {}): Scene {
  const view = document.getElementById(id);
  if (!(view instanceof HTMLCanvasElement)) throw new Error(`Missing example ${id}`);
  const s = scene(view, { maxDpr: 2, ...options });
  s.set({ night: options.night ?? true, still: reduced.matches });
  reduced.addEventListener('change', () => s.set({ still: reduced.matches }));
  build(s);
  return s;
}

export function ground(s: Scene, f: Frame): void {
  const c = coloursOf(f.palette, f.night).ground;
  s.canvas.style.setProperty('--ground', `rgb(${c.join(' ')})`);
}

export const size = (f: Frame): number => Math.min(f.w, f.h);
export const point = (f: Frame, x: number, y: number): Point => [f.w * x, f.h * y];
export const phase = (f: Frame, ms = 5000): number => (f.t % ms) / ms;
export const pulse = (f: Frame, ms = 5000): number => 0.5 - 0.5 * Math.cos(2 * Math.PI * phase(f, ms));

export function choice<T extends string>(id: string, change: (value: T) => void): void {
  const el = document.getElementById(id);
  if (!(el instanceof HTMLSelectElement)) throw new Error(`Missing chooser ${id}`);
  el.addEventListener('change', () => change(el.value as T));
}

export function slider(id: string, change: (value: number) => void): void {
  const el = document.getElementById(id);
  if (!(el instanceof HTMLInputElement)) throw new Error(`Missing slider ${id}`);
  el.addEventListener('input', () => change(el.valueAsNumber));
}

export function press(id: string, action: () => void): void {
  document.getElementById(id)?.addEventListener('click', action);
}

export function canvas(parent: HTMLElement, id: string, label: string, caption = label): void {
  const figure = document.createElement('figure');
  const el = document.createElement('canvas');
  el.id = id;
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', label);
  const name = document.createElement('figcaption');
  name.textContent = caption;
  figure.append(el, name);
  parent.append(figure);
}
