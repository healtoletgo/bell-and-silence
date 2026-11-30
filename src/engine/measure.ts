// A bell's characteristics, measured from its modes. Never stored beside them.
import { at, cxMag, linToDb } from './math.ts';
import type { Bell, Measured, Shaping } from './types.ts';

/** null always means "as the bell is built"; see DESIGN.md, shaping. */
export const DEFAULT_SHAPING: Readonly<Shaping> = Object.freeze({
  pitch: null,
  ring: null,
  highsRing: null,
  brightness: null,
  fullness: null,
  shimmer: null,
  shimmerDepth: null,
  imperfection: null,
  width: null,
  clack: null,
  room: 'dry',
  roomAmount: 0.35,
});
export const SHAPING_KEYS = Object.keys(DEFAULT_SHAPING) as (keyof Shaping)[];

/** A mode's group: compile's working modes carry .group, a bell's modes carry metadata.groupId. */
export interface Grouped {
  id: string;
  group?: string;
  metadata?: { groupId?: string };
}
export const groupOf = (m: Grouped): string => m.group ?? m.metadata?.groupId ?? m.id;
/** The seed a bell's imperfections are drawn from: its own (an empty one is none), else its id. */
export function seedOf(bell: Bell): string {
  const s = bell.metadata.instrumentSeed ?? '';
  return s === '' ? bell.id : s;
}

/** Indices of the modes in each group, in first-seen order. */
export function groupsOf(modes: readonly Grouped[]): Map<string, number[]> {
  const groups = new Map<string, number[]>();
  modes.forEach((m, i) => {
    const g = groupOf(m);
    const list = groups.get(g);
    if (list) list.push(i);
    else groups.set(g, [i]);
  });
  return groups;
}

export const depthToRatio = (d: number): number => Math.min(1, Math.max(1e-4, d / (2 - d)));

interface Group {
  f: number;
  t60: number;
  level: number;
  members: { f: number; mag: number }[];
}

export function measure(bell: Bell): Measured {
  const mags = bell.modes.map(
    (m) => m.channelCoefficients.reduce((a, c) => a + cxMag(c), 0) / m.channelCoefficients.length,
  );
  const groups: Group[] = [];
  for (const idx of groupsOf(bell.modes).values()) {
    const modes = idx.map((i) => at(bell.modes, i));
    const f = modes.reduce((a, m) => a + m.frequencyHz, 0) / idx.length;
    const t60 = modes.reduce((a, m) => a + m.decayT60Seconds, 0) / idx.length;
    const mag = idx.reduce((a, i) => a + at(mags, i), 0);
    const members = idx
      .map((i) => ({ f: at(bell.modes, i).frequencyHz, mag: at(mags, i) }))
      .sort((x, y) => y.mag - x.mag);
    groups.push({ f, t60, level: linToDb(mag), members });
  }
  groups.sort((x, y) => x.f - y.f);
  const first = at(groups, 0);
  const strongest = groups.reduce((a, g) => (g.level > a.level ? g : a), first);
  // a pitch of 0 is none: every ratio is taken against the anchor
  const given = bell.metadata.anchorFrequencyHz ?? 0;
  const anchor = given > 0 ? given : strongest.f;
  const home = groups.reduce(
    (a, g) => (Math.abs(Math.log(g.f / anchor)) < Math.abs(Math.log(a.f / anchor)) ? g : a),
    first,
  );
  // least-squares slope of y against octaves above the anchor
  const fit = (ys: number[]): number | null => {
    const xs = groups.map((g) => Math.log2(g.f / anchor));
    const mx = xs.reduce((a, x) => a + x, 0) / xs.length;
    const my = ys.reduce((a, y) => a + y, 0) / ys.length;
    let num = 0;
    let den = 0;
    xs.forEach((x, i) => {
      num += (x - mx) * (at(ys, i) - my);
      den += (x - mx) * (x - mx);
    });
    return den > 1e-9 ? num / den : null;
  };
  const slopeT = groups.length > 1 ? fit(groups.map((g) => Math.log2(g.t60))) : null;
  const alpha = slopeT == null ? 0 : -slopeT; // T60 ∝ (f/anchor)^-alpha
  const beating = groups.find((g) => g.members.length > 1);
  let shimmer: number | null = null;
  let shimmerDepth: number | null = null;
  if (beating) {
    const fs = beating.members.map((m) => m.f);
    shimmer = Math.max(...fs) - Math.min(...fs);
    if (!(shimmer > 0)) shimmer = null;
    const r = at(beating.members, 1).mag / at(beating.members, 0).mag;
    shimmerDepth = (2 * r) / (1 + r);
  }
  return {
    anchor,
    groupCount: groups.length,
    ring: home.t60,
    alpha,
    highsRing: slopeT == null ? null : home.t60 * 4 ** -alpha,
    brightness: groups.length > 1 ? fit(groups.map((g) => g.level)) : null,
    shimmer,
    shimmerDepth,
  };
}
