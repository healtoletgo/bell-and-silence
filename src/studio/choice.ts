// A choice said in a line: its name, what it is now, and the sign that a tap changes it. The system's own list opens from
// it (a select lies over it), or what `tap` does (a phone's own picker).
import { el } from '../dom.ts';
import { ICONS } from '../icons.ts';

export interface Choice {
  el: HTMLElement;
  /** what it is now, among what it can be */
  set(now: string, all?: readonly (readonly [value: string, said: string])[]): void;
}
export function choice(o: { label: string; title: string; change?(value: string): void; tap?(): void }): Choice {
  const box = o.tap ? el('button', 'choice') : el('label', 'choice');
  const said = el('span', 'chosen');
  const sign = el('span');
  sign.innerHTML = ICONS.choose;
  box.append(el('span', null, o.label), said, sign);
  box.title = o.title;
  if (o.tap) {
    (box as HTMLButtonElement).type = 'button';
    box.addEventListener('click', o.tap);
    return {
      el: box,
      set(now) {
        said.textContent = now;
      },
    };
  }
  const pick = el('select');
  pick.setAttribute('aria-label', o.label);
  box.append(pick);
  pick.addEventListener('change', () => o.change?.(pick.value));
  return {
    el: box,
    set(now, all) {
      if (all)
        pick.replaceChildren(
          ...all.map(([value, words]) => {
            const x = el('option', null, words);
            x.value = value;
            return x;
          }),
        );
      pick.value = now;
      said.textContent = pick.selectedOptions[0]?.textContent ?? '';
    },
  };
}
