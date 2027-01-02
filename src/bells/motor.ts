// Vibration: how strongly a bell is felt (kept on this phone, not synced), and a strike by hand felt.

import { fail, noteError } from '../dom.ts';
import type { Patch } from '../engine/index.ts';
import { vibrate } from '../native-sit.ts';
import { type Feel, feelOf } from './feel.ts';

const KEY = 'bellsilence.vibration';
/** How strongly bells are felt, 0 (off, as it starts) to 1. */
export function vibration(): number {
  const kept = localStorage.getItem(KEY);
  // as the switch it was kept it, until 2027
  if (kept === null || kept === 'off') return 0;
  if (kept === 'on') return 1;
  const x = Number(kept);
  if (kept.trim() && x >= 0 && x <= 1) return x;
  noteError('read how strong Vibration is', new Error(`“${kept.slice(0, 40)}” is not 0 to 1, so it is off`));
  localStorage.setItem(KEY, '0');
  return 0;
}
export const setVibration = (x: number): void => localStorage.setItem(KEY, String(x));

/** A bell's feel as it is now, at Vibration's strength (a bell is edited in place, so none is kept); null when it cannot be
 *  made, which is said unless `said` already. */
export function feelFor(p: Patch, said = false): Feel | null {
  try {
    return feelOf(p, vibration());
  } catch (err) {
    if (said) noteError(`make the vibration for ${p.bell.name}`, err);
    else fail(['make the vibration for', p.bell.name], err);
    return null;
  }
}
/** A strike by hand, felt while Vibration is on. */
export function feelNow(p: Patch): void {
  if (!vibration()) return;
  const f = feelFor(p);
  if (f) vibrate(f);
}
