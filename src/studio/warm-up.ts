// The warm-up: quiet between Play and the start of a practice, to settle in. It is before the practice and no part of it:
// not in the score, its time or its session. One for every practice, kept on this device. The player counts it down.
import { el, noteError } from '../dom.ts';
import { ICONS } from '../icons.ts';
import * as K from '../score/index.ts';

const KEY = 'bellsilence.warmup';
/** What it can be, in seconds; 0 is off. The phones take a `lead` up to 61 (Sit.swift, Sit.java). */
export const WARM_UPS = [0, 5, 10, 15, 20, 30, 45, 60] as const;
const USUAL = 5;
export function warmUp(): number {
  const kept = localStorage.getItem(KEY);
  if (kept === null) return USUAL;
  const s = WARM_UPS.find((x) => String(x) === kept);
  if (s !== undefined) return s;
  noteError(
    'read how long the warm-up is',
    new Error(`“${kept.slice(0, 40)}” is not one of ${WARM_UPS.join(', ')} s, so it is ${USUAL} s`),
  );
  localStorage.setItem(KEY, String(USUAL));
  return USUAL;
}
const said = (s: number): string => (s ? K.fmtSeconds(s) : 'off');

/** It, on a practice's page: its time, and a tap chooses another. */
export function warmUpChoice(): HTMLElement {
  const box = el('label', 'warmup');
  const time = el('span', 'warmtime', said(warmUp()));
  const pick = el('select');
  pick.title = 'Quiet before every practice starts, to settle in. Kept on this device.';
  pick.setAttribute('aria-label', 'Warm-up');
  for (const s of WARM_UPS) {
    const o = el('option', null, said(s));
    o.value = String(s);
    o.selected = s === warmUp();
    pick.append(o);
  }
  pick.addEventListener('change', () => {
    localStorage.setItem(KEY, pick.value);
    time.textContent = said(warmUp());
  });
  const sign = el('span');
  sign.innerHTML = ICONS.choose;
  box.append(el('span', null, 'Warm-up'), time, sign, pick);
  return box;
}
