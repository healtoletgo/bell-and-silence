// The kind table: each kind's properties, defaults, duration forms and choices, declared once.
// The six roots are built from it; the sheet, the layout and every check read it.
import { DEFAULT_SHAPING, isBell, MALLET_BOUNDS, ROOMS, type RoomName } from '../engine/index.ts';
import { DEFAULT_MALLET } from '../presets.ts';
import {
  type Choice,
  type Duration,
  type Kind,
  type Media,
  type Own,
  type PropKey,
  type Props,
  type Range,
  type Repeat,
  VOICES,
  type Voice,
} from './types.ts';

export type DurationForm = 'exact' | 'between' | 'fill';
interface KindSpec {
  /** the kind's plural noun, for labels ("Texts" is the label of a text's choices) */
  plural: string;
  /** the root's own values: every property the kind has */
  defaults: Own;
  /** the properties its sheet edits, in order ('duration' and 'choices' included where it has them) */
  sheet: readonly PropKey[];
  /** the duration forms it takes; [] when it has no duration */
  durations: readonly DurationForm[];
  /** what each of its choices must be; null when it has none */
  choice: ((x: unknown) => x is Choice) | null;
  /** its choices carry their own duration, and it lasts as long as the one chosen */
  timedChoices: boolean;
}

const exact = (sec: number): Range => ({ min: sec, max: sec });
const isText = (x: unknown): x is string => typeof x === 'string' && x.trim() !== '';
const isMedia = (x: unknown): x is Media =>
  typeof x === 'object' &&
  x !== null &&
  typeof (x as Media).name === 'string' &&
  typeof (x as Media).src === 'string' &&
  ((x as Media).duration === undefined || nonNeg((x as Media).duration));
const isSound = (x: unknown): x is Media => isMedia(x) && typeof x.duration === 'number' && x.duration > 0;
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
    durations: [],
    choice: null,
    timedChoices: false,
  },
  silence: {
    plural: 'Silences',
    defaults: { icon: 'silence', duration: exact(60) },
    sheet: ['duration'],
    durations: ['exact', 'between', 'fill'],
    choice: null,
    timedChoices: false,
  },
  text: {
    plural: 'Texts',
    // shown until the next text takes its place: it takes no time, like a strike
    defaults: { icon: 'text', choices: [] },
    sheet: ['choices'],
    durations: [],
    choice: isText,
    timedChoices: false,
  },
  image: {
    plural: 'Images',
    // the scene, until the next image takes its place: a picture, or one the player draws
    // (`scene:hills`, `scene:colour:#rrggbb`); takes no time
    defaults: { icon: 'image', choices: [] },
    sheet: ['choices'],
    durations: [],
    choice: isMedia,
    timedChoices: false,
  },
  sound: {
    plural: 'Sounds',
    defaults: { icon: 'sound', choices: [] },
    sheet: ['choices'],
    durations: [],
    choice: isSound,
    timedChoices: true,
  },
  breath: {
    plural: 'Breaths',
    // a guided breathing pattern, until the next breath takes its place: it takes no time. One
    // rule: inhale and exhale both 0 is no breathing (the built-in "No breathing")
    defaults: { icon: 'breath', inhale: 4, holdIn: 0, exhale: 6, holdOut: 0, voice: 'ocean' },
    sheet: ['inhale', 'holdIn', 'exhale', 'holdOut', 'voice'],
    durations: [],
    choice: null,
    timedChoices: false,
  },
  heart: {
    plural: 'Hearts',
    // a simulated heartbeat, heard until the next heart takes its place: it takes no time. One
    // rule: a rate of 0 is no heartbeat (the built-in "No heartbeat")
    defaults: { icon: 'heart', rate: 60, variability: 40, coherence: 0.5 },
    sheet: ['rate', 'variability', 'coherence'],
    durations: [],
    choice: null,
    timedChoices: false,
  },
  score: {
    plural: 'Scores',
    // a score's duration is the time it is given when it is played as the whole
    defaults: { icon: 'score', contents: [], repeat: null, duration: exact(20 * 60) },
    sheet: ['duration', 'repeat'],
    // exact: a practice, its allotment when played whole; fill: a piece, it takes the time its place gives it
    durations: ['exact', 'between', 'fill'],
    choice: null,
    timedChoices: false,
  },
};

/** A breath's pattern; null when it is no breathing (inhale and exhale both 0, the one rule). */
export function patternOf(p: {
  inhale: number | undefined;
  holdIn: number | undefined;
  exhale: number | undefined;
  holdOut: number | undefined;
}): { inhale: number; holdIn: number; exhale: number; holdOut: number } | null {
  const q = { inhale: p.inhale ?? 0, holdIn: p.holdIn ?? 0, exhale: p.exhale ?? 0, holdOut: p.holdOut ?? 0 };
  return q.inhale <= 0 && q.exhale <= 0 ? null : q;
}
/** A heart's settings; null when it is no heartbeat (a rate of 0, the one rule). */
export function heartbeatOf(p: {
  rate: number | undefined;
  variability: number | undefined;
  coherence: number | undefined;
}): { rate: number; variability: number; coherence: number } | null {
  const rate = p.rate ?? 0;
  return rate <= 0 ? null : { rate, variability: p.variability ?? 0, coherence: p.coherence ?? 0 };
}
/** Which form a duration is. */
export const formOf = (len: Duration): DurationForm =>
  len === 'fill' ? 'fill' : len.min === len.max ? 'exact' : 'between';

// ---------- one guard per property: TypeScript requires every key, each tied to its type ----------
type Guard<T> = (v: unknown) => v is T;
const isRange = (v: unknown): v is Range =>
  typeof v === 'object' &&
  v !== null &&
  nonNeg((v as Range).min) &&
  nonNeg((v as Range).max) &&
  (v as Range).min <= (v as Range).max;
const isDuration = (v: unknown): v is Duration => v === 'fill' || isRange(v);
const isRepeat = (v: unknown): v is Repeat => v === null || v === 'all' || (Number.isInteger(v) && (v as number) >= 1);
const isStr = (v: unknown): v is string => typeof v === 'string';
const isIds = (v: unknown): v is string[] => Array.isArray(v) && v.every(isStr);
const isChoices = (v: unknown): v is Choice[] => Array.isArray(v) && v.every((c) => isText(c) || isMedia(c));
// a characteristic: null is "as built"; Hz and seconds above 0 (the engine's list)
const scalar = (v: unknown): v is number | null => v === null || fin(v);
const above0 = (v: unknown): v is number | null => v === null || (fin(v) && v > 0);
const inBounds =
  (b: { readonly min: number; readonly max: number }) =>
  (v: unknown): v is number =>
    fin(v) && v >= b.min && v <= b.max;
export const PROPS: { readonly [K in PropKey]: Guard<Props[K]> } = {
  pitch: above0,
  ring: above0,
  highsRing: above0,
  shimmer: above0,
  brightness: scalar,
  fullness: scalar,
  shimmerDepth: scalar,
  imperfection: scalar,
  width: scalar,
  clack: scalar,
  room: (v): v is RoomName => v === 'dry' || (isStr(v) && Object.hasOwn(ROOMS, v)),
  roomAmount: inBounds({ min: 0, max: 1 }),
  name: isStr,
  icon: isStr,
  notes: isStr,
  bell: (v): v is Props['bell'] => v === null || isBell(v),
  force: inBounds(MALLET_BOUNDS.force),
  contact: inBounds(MALLET_BOUNDS.contact),
  shape: inBounds(MALLET_BOUNDS.shape),
  duration: isDuration,
  choices: isChoices,
  inhale: inBounds({ min: 0, max: 60 }),
  holdIn: inBounds({ min: 0, max: 60 }),
  exhale: inBounds({ min: 0, max: 60 }),
  holdOut: inBounds({ min: 0, max: 60 }),
  voice: (v): v is Voice => VOICES.includes(v as Voice),
  // no heartbeat, or a heart's own range
  rate: (v): v is number => v === 0 || inBounds({ min: 40, max: 130 })(v),
  variability: inBounds({ min: 0, max: 100 }),
  coherence: inBounds({ min: 0, max: 1 }),
  contents: isIds,
  repeat: isRepeat,
};

/** Why a kind cannot have this value for this key; null when it can. */
export function propError(kind: Kind, key: PropKey, v: unknown): string | null {
  const spec = KIND[kind];
  if (!Object.hasOwn(spec.defaults, key) && key !== 'name' && key !== 'notes') return `a ${kind} has no ${key}`;
  if (!PROPS[key](v)) return `that is not a ${key}`;
  if (key === 'duration' && !spec.durations.includes(formOf(v as Duration)))
    return `a ${kind} cannot have that duration`;
  if (key === 'choices' && spec.choice && !(v as unknown[]).every(spec.choice))
    return `a ${kind} cannot choose from that`;
  return null;
}
/** The first value an object of this kind cannot have, as a message; null when every one is fine. */
export function ownError(kind: Kind, own: Own): string | null {
  for (const [k, v] of Object.entries(own)) {
    const err = propError(kind, k as PropKey, v);
    if (err) return err;
  }
  return null;
}
