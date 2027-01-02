// The warm-up: quiet between Play and the start of a practice, to settle in. It is before the practice and no part of it:
// not in the score, its time or its session. One for every practice, kept on this device. The player counts it down.
import { noteError } from '../dom.ts';
import * as K from '../score/index.ts';
import { choice } from './choice.ts';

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
  const c = choice({
    label: 'Warm-up',
    title: 'Quiet before every practice starts, to settle in. Kept on this device.',
    change(s) {
      localStorage.setItem(KEY, s);
      c.set(String(warmUp()));
    },
  });
  c.set(
    String(warmUp()),
    WARM_UPS.map((s) => [String(s), said(s)] as const),
  );
  return c.el;
}
