// Vibration: the one switch (kept on this phone, not synced), and a strike by hand felt.

import { fail } from '../dom.ts';
import type { Patch } from '../engine/index.ts';
import { vibrate } from '../native-sit.ts';
import { type Feel, feelOf } from './feel.ts';

const KEY = 'bellsilence.vibration';
export const vibrationOn = (): boolean => localStorage.getItem(KEY) === 'on';
export const setVibration = (on: boolean): void => localStorage.setItem(KEY, on ? 'on' : 'off');

const felt = new WeakMap<Patch, Feel | null>();
/** A bell's feel; null when it cannot be made, which is said once. */
export function feelFor(p: Patch): Feel | null {
  let f = felt.get(p);
  if (f !== undefined) return f;
  try {
    f = feelOf(p);
  } catch (err) {
    fail(['make the vibration for', p.bell.name], err);
    f = null;
  }
  felt.set(p, f);
  return f;
}
/** A strike by hand, felt while Vibration is on. */
export function feelNow(p: Patch): void {
  if (!vibrationOn()) return;
  const f = feelFor(p);
  if (f) vibrate(f);
}
