// The kind table: each kind's properties, defaults, length forms and choices, declared once.
// The six roots are built from it; the sheet, the layout and every check read it.
import { DEFAULT_SHAPING, isBell, ROOMS, SHAPING_KEYS, type ShapingKey } from '../engine/index.ts';
import { DEFAULT_MALLET } from '../presets.ts';
import type { Choice, Kind, Length, Media, Own, PropKey, Props, Range, Repeat } from './types.ts';

export type LengthForm = 'exact' | 'between' | 'fill';
export interface KindSpec {
  /** the kind's plural noun, for labels ("Texts" is the label of a text's choices) */
  plural: string;
  /** the root's own values: every property the kind has */
  defaults: Own;
  /** the properties its sheet edits, in order ('length' and 'choices' included where it has them) */
  sheet: readonly PropKey[];
  /** the length forms it takes; [] when it has no length */
  lengths: readonly LengthForm[];
  /** what each of its choices must be; null when it has none */
  choice: ((x: unknown) => x is Choice) | null;
  /** its choices carry their own length, and it lasts as long as the one chosen */
  timedChoices: boolean;
}

const exact = (sec: number): Range => ({ min: sec, max: sec });
const isText = (x: unknown): x is string => typeof x === 'string' && x.trim() !== '';
const isMedia = (x: unknown): x is Media =>
  typeof x === 'object' &&
  x !== null &&
  typeof (x as Media).name === 'string' &&
  typeof (x as Media).src === 'string' &&
  ((x as Media).length === undefined || nonNeg((x as Media).length));
const isSound = (x: unknown): x is Media => isMedia(x) && typeof x.length === 'number' && x.length > 0;
const fin = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const nonNeg = (x: unknown): x is number => fin(x) && x >= 0;

export const KIND: Readonly<Record<Kind, KindSpec>> = {
  bell: {
    plural: 'Bells',
    defaults: {
      ...DEFAULT_SHAPING,
      icon: 'bell',
      bell: null,
      force: 0,
      contact: DEFAULT_MALLET.contactDurationSeconds,
      shape: DEFAULT_MALLET.shapeExponent,
    },
    sheet: ['force', 'contact', 'pitch', 'ring'],
    lengths: [],
    choice: null,
    timedChoices: false,
  },
  silence: {
    plural: 'Silences',
    defaults: { icon: 'silence', length: exact(60) },
    sheet: ['length'],
    lengths: ['exact', 'between', 'fill'],
    choice: null,
    timedChoices: false,
  },
  text: {
    plural: 'Texts',
    defaults: { icon: 'text', choices: [], length: exact(30) },
    sheet: ['choices', 'length'],
    lengths: ['exact', 'between'],
    choice: isText,
    timedChoices: false,
  },
  image: {
    plural: 'Images',
    defaults: { icon: 'image', choices: [], length: exact(60) },
    sheet: ['choices', 'length'],
    lengths: ['exact', 'between'],
    choice: isMedia,
    timedChoices: false,
  },
  sound: {
    plural: 'Sounds',
    defaults: { icon: 'sound', choices: [] },
    sheet: ['choices'],
    lengths: [],
    choice: isSound,
    timedChoices: true,
  },
  score: {
    plural: 'Scores',
    // a score's length is its allotment when it is played as the whole
    defaults: { icon: 'score', contents: [], repeat: null, length: exact(20 * 60) },
    sheet: ['repeat', 'length'],
    lengths: ['exact'],
    choice: null,
    timedChoices: false,
  },
};

/** Which form a length is. */
export const formOf = (len: Length): LengthForm =>
  len === 'fill' ? 'fill' : len.min === len.max ? 'exact' : 'between';

// ---------- one guard per property: TypeScript requires every key, each tied to its type ----------
type Guard<T> = (v: unknown) => v is T;
const isRange = (v: unknown): v is Range =>
  typeof v === 'object' &&
  v !== null &&
  nonNeg((v as Range).min) &&
  nonNeg((v as Range).max) &&
  (v as Range).min <= (v as Range).max;
const isLength = (v: unknown): v is Length => v === 'fill' || isRange(v);
const isRepeat = (v: unknown): v is Repeat => v === null || v === 'all' || (Number.isInteger(v) && (v as number) >= 1);
const isStr = (v: unknown): v is string => typeof v === 'string';
const isIds = (v: unknown): v is string[] => Array.isArray(v) && v.every(isStr);
const isChoices = (v: unknown): v is Choice[] => Array.isArray(v) && v.every((c) => isText(c) || isMedia(c));
const positive = (v: unknown): v is number => fin(v) && v > 0;
const finite = (v: unknown): v is number => fin(v);
const shaping = (k: ShapingKey): Guard<never> => {
  if (k === 'room') return ((v: unknown) => v === 'dry' || (isStr(v) && Object.hasOwn(ROOMS, v))) as Guard<never>;
  if (k === 'roomAmount') return ((v: unknown) => fin(v) && v >= 0 && v <= 1) as Guard<never>;
  const pos = k === 'pitch' || k === 'ring' || k === 'highsRing' || k === 'shimmer';
  // null is "as built"
  return ((v: unknown) => v === null || (pos ? positive(v) : finite(v))) as Guard<never>;
};
const shapingGuards = Object.fromEntries(SHAPING_KEYS.map((k) => [k, shaping(k)])) as unknown as {
  [K in ShapingKey]: Guard<Props[K]>;
};
export const PROPS: { readonly [K in PropKey]: Guard<Props[K]> } = {
  ...shapingGuards,
  name: isStr,
  icon: isStr,
  notes: isStr,
  bell: (v): v is Props['bell'] => v === null || isBell(v),
  force: (v): v is number => fin(v) && v >= -60 && v <= 24,
  contact: (v): v is number => fin(v) && v >= 0 && v <= 0.1,
  shape: (v): v is number => fin(v) && v >= 0.25 && v <= 8,
  length: isLength,
  choices: isChoices,
  contents: isIds,
  repeat: isRepeat,
};

/** Why a kind cannot have this value for this key; null when it can. */
export function propError(kind: Kind, key: PropKey, v: unknown): string | null {
  const spec = KIND[kind];
  if (!Object.hasOwn(spec.defaults, key) && key !== 'name' && key !== 'notes') return `a ${kind} has no ${key}`;
  if (!PROPS[key](v)) return `that is not a ${key}`;
  if (key === 'length' && !spec.lengths.includes(formOf(v as Length))) return `a ${kind} cannot have that length`;
  if (key === 'choices' && spec.choice && !(v as unknown[]).every(spec.choice))
    return `a ${kind} cannot choose from that`;
  return null;
}
