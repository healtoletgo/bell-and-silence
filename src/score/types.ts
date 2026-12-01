// The words of a score: kinds, their properties, objects and the store.
import type { Bell, Shaping } from '../engine/index.ts';

export const KINDS = ['bell', 'silence', 'text', 'image', 'sound', 'breath', 'heart', 'score'] as const;
export type Kind = (typeof KINDS)[number];
/** How a breath is heard. */
export const VOICES = ['ocean', 'person'] as const;
export type Voice = (typeof VOICES)[number];

/** seconds, or a range chosen by chance each time; exact is min = max */
export interface Range {
  min: number;
  max: number;
}
/** How long something lasts: a range of seconds, or the time that is left. Which forms a kind takes is in KIND. */
export type Duration = Range | 'fill';
/** How many times a score runs: once (null), up to n times, or as many as fit ('fill': the room that is left, as a duration's). */
export type Repeat = null | number | 'fill';
/** A picture or a recording: a URL, or `asset:<id>` for a file kept in this browser. Sounds know their duration. */
export interface Media {
  name: string;
  src: string;
  /** seconds; every sound has one */
  duration?: number;
}
/** One of the things a text, image or sound chooses from each time: a line of text, or media. */
export type Choice = string | Media;

/** Every property any kind has, with its type. A key means one thing in every kind that has it. */
export interface Props extends Shaping {
  name: string;
  icon: string;
  notes: string;
  // bell
  bell: Bell | null;
  /** dB: how hard the mallet strikes */
  force: number;
  /** seconds the mallet touches the bell */
  contact: number;
  /** the mallet's pulse shape exponent */
  shape: number;
  // silence, text, image, score
  duration: Duration;
  // text, image, sound
  choices: Choice[];
  // breath: a guided pattern's four phases, seconds each (holds may be 0)
  inhale: number;
  holdIn: number;
  exhale: number;
  holdOut: number;
  /** how a breath is heard: not a person (the ocean), or a person's breath, far off */
  voice: Voice;
  // heart: a simulated heartbeat, heard (never shown)
  /** beats a minute: 40..130, or 0 for no heartbeat (the built-in "No heartbeat") */
  rate: number;
  /** how much the time between beats varies, 0..100 (the RMSSD it aims for, in ms) */
  variability: number;
  /** how much of that variation follows the breath, 0..1 */
  coherence: number;
  // score
  contents: string[];
  repeat: Repeat;
}
/** A heart that beats, as heartOf gives it: beats a minute, variability (ms), coherence with the breath (0..1). */
export interface Heart {
  rate: number;
  variability: number;
  coherence: number;
}
export type PropKey = keyof Props;
export type Own = Partial<Props>;

export interface Obj {
  id: string;
  proto: string | null;
  own: Own;
  /** a catalog prototype: listed by name, and based on; a user one is yours */
  catalog?: true;
  /** a draft: changes to a built-in score, not saved under a name yet (one per built-in) */
  draft?: true;
  /** when it was last written (ms since 1970): stamped as it is kept (store.ts), read by merge
   * (the later write wins); the kernel never reads it */
  written?: number;
}

/** Built-ins are never written; user objects are. */
export interface Store {
  builtin: Record<string, Obj>;
  user: Record<string, Obj>;
}
