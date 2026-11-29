// The words of a score: kinds, their properties, objects and the store.
import type { Bell, Shaping } from '../engine/index.ts';

export const KINDS = ['bell', 'silence', 'text', 'image', 'sound', 'score'] as const;
export type Kind = (typeof KINDS)[number];

/** seconds, or a range chosen by chance each time */
export interface Range {
  min: number;
  max: number;
}
/** A silence lasts a range of seconds, or fills the time that is left. */
export type SilenceLength = Range | 'fill';
/** How many times a score runs: once (null), up to n times, or as many as fit ('all'). */
export type Repeat = null | number | 'all';
/** A file kept in this browser's asset store. */
export interface Asset {
  asset: string;
  name: string;
}
export interface SoundAsset extends Asset {
  /** seconds */
  length: number;
}
/** An image is a URL (built-ins) or an asset. */
export type ImageEntry = string | Asset;
/** The mallet a bell object keeps; force is its own property. */
export interface MalletShape {
  contactDurationSeconds: number;
  shapeExponent: number;
}

/** Every property any kind has, with its type. A key means one thing in every kind that has it. */
export interface Props extends Shaping {
  name: string;
  icon: string;
  notes: string;
  // bell
  bell: Bell | null;
  force: number;
  mallet: MalletShape | null;
  // silence, text, image, score
  length: SilenceLength | number;
  // text, image, sound
  texts: string[];
  images: ImageEntry[];
  sounds: SoundAsset[];
  // score
  contents: string[];
  repeat: Repeat;
}
export type PropKey = keyof Props;
export type Own = Partial<Props>;

export interface Obj {
  id: string;
  proto: string | null;
  own: Own;
  /** a catalog prototype: listed, kept and based on */
  catalog?: true;
}

/** Built-ins are never written; user objects are. */
export interface Store {
  builtin: Record<string, Obj>;
  user: Record<string, Obj>;
  seq: number;
}
