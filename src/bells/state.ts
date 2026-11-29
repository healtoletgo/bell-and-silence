// The instrument's state: two slots (A and B) to compare, what is auditioned, and the one change
// pipeline every edit goes through.

import { toast } from '../dom.ts';
import {
  type Audition,
  compile,
  DEFAULT_SHAPING,
  type Measured,
  measure,
  type Patch,
  type Plan,
  SHAPING_KEYS,
  type Shaping,
} from '../engine/index.ts';
import { BUILT_IN } from '../presets.ts';
import { sampleRate } from './audio.ts';
import { emptyAudition, type Pcm } from './play.ts';

export type Slot = 'A' | 'B';
export const SLOTS: readonly Slot[] = ['A', 'B'];
export type Sort = 'frequency' | 'strength' | 'decay';

const first = (i: number): Patch => {
  const p = BUILT_IN[i];
  if (!p) throw new Error('no built-in bells');
  return structuredClone(p);
};
export const state = {
  slots: { A: first(0), B: first(1) } as Record<Slot, Patch>,
  audition: { A: emptyAudition(), B: emptyAudition() } as Record<Slot, Audition>,
  active: 'A' as Slot,
  /** a mode id */
  selected: null as string | null,
  sort: 'frequency' as Sort,
  varySeed: 1,
  /** axes and dB scales on the pictures */
  scales: false,
  /** the active bell's compiled plan, for the views; null when it does not compile */
  plan: null as Plan | null,
  /** the active bell's latest full render, for the views */
  pcm: null as Pcm | null,
  measured: measure(first(0).bell),
};
export const patch = (): Patch => state.slots[state.active];
export const audition = (): Audition => state.audition[state.active];
export const measured = (): Measured => state.measured;

/** The built-in a patch was made from (variations included). */
export const builtInOf = (p: Patch): Patch | undefined => BUILT_IN.find((b) => b.bell.id === p.bell.id.split('~')[0]);

/** Only the characteristic keys survive, with the types they have; anything older is dropped. */
export function cleanShaping(sh: unknown): Partial<Shaping> {
  const out: Record<string, unknown> = {};
  if (typeof sh !== 'object' || sh === null) return {};
  const src = sh as Record<string, unknown>;
  for (const k of SHAPING_KEYS) {
    const v = src[k];
    const d = DEFAULT_SHAPING[k];
    if (v != null && typeof v === typeof (d ?? 0)) out[k] = v;
  }
  return out as Partial<Shaping>;
}

export interface ChangeOptions {
  /** false while a slider moves: the controls are already current */
  controls: boolean;
}
const listeners: ((o: ChangeOptions) => void)[] = [];
/** Run after every change, in the order registered. */
export const onChange = (f: (o: ChangeOptions) => void): void => {
  listeners.push(f);
};

export function compileView(p: Patch): Plan | null {
  try {
    return compile(p, sampleRate(), audition());
  } catch (err) {
    toast(err instanceof Error ? err.message : String(err));
    return null;
  }
}

/** The change pipeline: prune what left the bell, recompile, redraw. */
export function changed(opts: ChangeOptions = { controls: true }): void {
  const p = patch();
  const ids = new Set(p.bell.modes.map((m) => m.id));
  const aud = audition();
  aud.muted = aud.muted.filter((i) => ids.has(i));
  aud.solo = aud.solo.filter((i) => ids.has(i));
  if (state.selected && !ids.has(state.selected)) state.selected = null;
  state.measured = measure(p.bell);
  state.plan = compileView(p);
  state.pcm = null;
  for (const f of listeners) f(opts);
}
export const liveChanged = (): void => changed({ controls: false });

export function setActive(slot: Slot): void {
  state.active = slot;
  state.selected = null;
  changed();
}
export function setPatch(p: Patch, slot: Slot = state.active): void {
  const copy = structuredClone(p);
  copy.shaping = cleanShaping(p.shaping);
  state.slots[slot] = copy;
  state.audition[slot] = emptyAudition();
  if (slot === state.active) changed();
  else changed({ controls: false });
}
export function setBell(bell: Patch['bell']): void {
  patch().bell = bell;
  changed();
}
