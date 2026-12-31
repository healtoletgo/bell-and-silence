// Messages between the page and the render worker.
import type { Audition, Patch } from '../engine/index.ts';

export type Request =
  | {
      type: 'render';
      job: number;
      patch: Patch;
      sampleRate: number;
      audition: Audition;
      firstChunk: number;
      chunk: number;
    }
  | { type: 'cancel'; job: number };

export type Reply =
  | { type: 'begin'; job: number; length: number; channels: 1 | 2 }
  | { type: 'chunk'; job: number; offset: number; L: Float32Array<ArrayBuffer>; R: Float32Array<ArrayBuffer> | null }
  | { type: 'done'; job: number }
  | { type: 'cancelled'; job: number }
  | { type: 'error'; job: number; name: string; message: string; stack: string };
