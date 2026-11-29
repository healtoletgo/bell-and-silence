// Bell numbers said plainly: notes, seconds, dynamics and mallet names.
import { MALLETS, type NamedMallet } from '../presets.ts';

export const fmtHz = (f: number): string =>
  f >= 1000 ? `${(f / 1000).toFixed(f >= 10000 ? 1 : 2)} kHz` : `${f.toFixed(f < 100 ? 2 : 1)} Hz`;
export const fmtS = (s: number): string => `${s >= 10 ? s.toFixed(0) : s >= 1 ? s.toFixed(1) : s.toFixed(2)} s`;
export const fmtMs = (c: number): string => `${(c * 1000).toFixed(c < 0.001 ? 2 : 1)} ms`;
/** A typographic minus. */
export const minus = (s: string | number): string => String(s).replace('-', '−');
export const pct = (v: number): string => `${(v * 100).toFixed(0)} %`;
export const slug = (s: string): string =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'bell';

const NOTE = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'] as const;
/** A frequency as a note, with cents when it is off by 5 or more. */
export function noteName(f: number): string {
  const m = 69 + 12 * Math.log2(f / 440);
  const n = Math.round(m);
  const c = Math.round((m - n) * 100);
  const cents = Math.abs(c) >= 5 ? ` ${c > 0 ? '+' : '−'}${Math.abs(c)}¢` : '';
  return `${NOTE[((n % 12) + 12) % 12]}${Math.floor(n / 12) - 1}${cents}`;
}
/** The note alone, without cents. */
export const noteOnly = (f: number): string => noteName(f).split(' ')[0] ?? '';

type Scale = readonly (readonly [number, string])[];
const pick = (scale: Scale, test: (t: number) => boolean): string => scale.find(([t]) => test(t))?.[1] ?? '';
const BRIGHT: Scale = [
  [-12, 'dark'],
  [-8, 'mellow'],
  [-5, 'warm'],
  [-2, 'clear'],
  [1, 'bright'],
  [Number.POSITIVE_INFINITY, 'brilliant'],
];
export const brightWord = (s: number): string => pick(BRIGHT, (t) => s < t);
const DYN: Scale = [
  [-27, 'ppp'],
  [-21, 'pp'],
  [-15, 'p'],
  [-9, 'mp'],
  [-3, 'mf'],
  [1.5, 'f'],
  [4.5, 'ff'],
  [Number.POSITIVE_INFINITY, 'fff'],
];
/** A force in dB as a dynamic marking. */
export const dynamic = (db: number): string => pick(DYN, (t) => db <= t);

export const MALLET_LIST: readonly NamedMallet[] = Object.values(MALLETS).sort(
  (a, b) => b.contactDurationSeconds - a.contactDurationSeconds,
);
/** The named mallet nearest a contact time. */
export function nearestMallet(contact: number): NamedMallet {
  const d = (m: NamedMallet): number => Math.abs(Math.log(m.contactDurationSeconds / contact));
  return MALLET_LIST.reduce((a, m) => (d(m) < d(a) ? m : a));
}
export const malletName = (contact: number): string => nearestMallet(contact).label.toLowerCase();
/** "about a minute", "about 12 seconds" */
export function about(secs: number): string {
  if (secs >= 90) return `about ${Math.round(secs / 60)} minutes`;
  if (secs >= 50) return 'about a minute';
  return `about ${Math.round(secs)} seconds`;
}
