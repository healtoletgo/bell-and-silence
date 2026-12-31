// Vibration: the one switch (kept on this phone, not synced), and a strike by hand felt.

import { fail, noteError } from '../dom.ts';
import type { Patch } from '../engine/index.ts';
import { vibrate } from '../native-sit.ts';
import { type Feel, feelOf } from './feel.ts';

const KEY = 'bellsilence.vibration';
export const vibrationOn = (): boolean => localStorage.getItem(KEY) === 'on';
export const setVibration = (on: boolean): void => localStorage.setItem(KEY, on ? 'on' : 'off');

/** A bell's feel as it is now (a bell is edited in place, so none is kept); null when it cannot be
 *  made, which is said unless `said` already. */
export function feelFor(p: Patch, said = false): Feel | null {
  try {
    return feelOf(p);
  } catch (err) {
    if (said) noteError(`make the vibration for ${p.bell.name}`, err);
    else fail(['make the vibration for', p.bell.name], err);
    return null;
  }
}
/** A strike by hand, felt while Vibration is on. */
export function feelNow(p: Patch): void {
  if (!vibrationOn()) return;
  const f = feelFor(p);
  if (f) vibrate(f);
}
