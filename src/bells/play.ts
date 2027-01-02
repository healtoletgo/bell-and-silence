// Rendering in the worker, a cache of finished renders, and voices on the audio clock.
// Rendering is linear in force, so renders are made at 0 dB and force is applied as gain.

import workerSource from 'virtual:worker';
import { fail } from '../dom.ts';
import {
  type Audition,
  atUnitForce,
  compile,
  DEFAULT_SHAPING,
  dbToLin,
  type Patch,
  type Plan,
} from '../engine/index.ts';
import { Bug } from '../errors.ts';
import { ensureAudio, roomBuffer, started } from './audio.ts';
import type { Reply, Request } from './protocol.ts';
import type { Slot } from './state.ts';

type F32 = Float32Array<ArrayBuffer>;
export interface Pcm {
  L: F32;
  R: F32 | null;
  rate: number;
}
interface Job {
  job: number;
  promise: Promise<Pcm>;
  length: number;
  rendered: number;
}
interface Hooks {
  firstChunk: number;
  chunk: number;
  onChunk?: (m: Extract<Reply, { type: 'chunk' }>) => void;
  onProgress?: (fraction: number) => void;
}
interface Running extends Job, Hooks {
  /** the sample rate asked for */
  rate: number;
  pcm: Pcm | null;
  resolve: (p: Pcm) => void;
  reject: (e: Error) => void;
}

/** A render stopped because it was asked to: not a failure, so it is never reported. */
export class Cancelled extends Error {
  constructor() {
    super('cancelled');
  }
}

export const emptyAudition = (): Audition => ({ muted: [], solo: [], ablate: [] });

let worker: Worker | null = null;
const jobs = new Map<number, Running>();
let jobSeq = 0;

function onReply(m: Reply): void {
  const j = jobs.get(m.job);
  if (!j) return;
  switch (m.type) {
    case 'begin':
      j.length = m.length;
      j.pcm = {
        L: new Float32Array(m.length),
        R: m.channels === 2 ? new Float32Array(m.length) : null,
        rate: j.rate,
      };
      break;
    case 'chunk':
      if (!j.pcm) return;
      j.pcm.L.set(m.L, m.offset);
      if (j.pcm.R && m.R) j.pcm.R.set(m.R, m.offset);
      j.rendered = m.offset + m.L.length;
      j.onChunk?.(m);
      j.onProgress?.(j.rendered / j.length);
      break;
    case 'done':
      jobs.delete(m.job);
      if (j.pcm) j.resolve(j.pcm);
      else j.reject(new Error('the render never began'));
      break;
    case 'error':
      jobs.delete(m.job);
      j.reject(Object.assign(new Error(m.message), { name: m.name, stack: m.stack }));
      break;
    case 'cancelled':
      jobs.delete(m.job);
      j.reject(new Cancelled());
      break;
  }
}
function post(m: Request): void {
  if (!worker) {
    worker = new Worker(URL.createObjectURL(new Blob([workerSource], { type: 'text/javascript' })));
    worker.onmessage = (e: MessageEvent<Reply>) => onReply(e.data);
    // a worker that dies takes its jobs with it: fail them, and start a fresh worker next time
    worker.onerror = (e) => {
      e.preventDefault();
      worker?.terminate();
      worker = null;
      // a dead worker is a bug: what the event knows of where it died is its stack
      const err = new Bug(e.message || 'the render worker failed', { cause: e.error ?? undefined });
      err.stack = `${err.stack ?? ''}\n    in the render worker at ${e.filename}:${e.lineno}:${e.colno}`;
      // its jobs' callers say so; with none running, it is said here
      if (!jobs.size) fail('render the bell', err);
      for (const [id, j] of jobs) {
        jobs.delete(id);
        j.reject(err);
      }
    };
  }
  worker.postMessage(m);
}

export function render(p: Patch, sampleRate: number, audition: Audition, hooks: Hooks): Job {
  const job = ++jobSeq;
  let resolve: (p: Pcm) => void = () => {};
  let reject: (e: Error) => void = () => {};
  const promise = new Promise<Pcm>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  const entry: Running = {
    ...hooks,
    job,
    rate: sampleRate,
    promise,
    length: 0,
    rendered: 0,
    pcm: null,
    resolve,
    reject,
  };
  jobs.set(job, entry);
  try {
    post({
      type: 'render',
      job,
      patch: { bell: p.bell, shaping: p.shaping, mallet: p.mallet, ...(p.render ? { render: p.render } : {}) },
      sampleRate,
      audition,
      firstChunk: hooks.firstChunk,
      chunk: hooks.chunk,
    });
  } catch (err) {
    jobs.delete(job);
    reject(err instanceof Error ? err : new Error(String(err)));
  }
  return entry;
}
export function cancel(j: Job | null): void {
  if (j && jobs.has(j.job)) post({ type: 'cancel', job: j.job });
}

// ---------- the cache of complete renders, keyed by everything that changes the sound ----------
/** Complete renders kept for striking again: each is up to 3 minutes of PCM, so memory bounds the count. */
const CACHE_RENDERS = 24;
const cache = new Map<string, Pcm>();
const forceGain = (p: Patch): number => (p.mallet ? dbToLin(p.mallet.strengthDb) : 1);
/** The room is applied while playing, never rendered, so it is not part of the key. */
export const keyOf = (p: Patch, aud: Audition, rate: number): string => {
  const { room: _room, roomAmount: _amount, ...shaping } = p.shaping;
  return JSON.stringify([
    p.bell,
    shaping,
    p.mallet && { ...p.mallet, strengthDb: 0 },
    aud.muted,
    aud.solo,
    aud.ablate.filter((a) => a !== 'room'),
    rate,
  ]);
};
/** A cached render; a hit makes it the most recently used. */
export function cached(key: string): Pcm | undefined {
  const hit = cache.get(key);
  if (hit) remember(key, hit);
  return hit;
}
export function remember(key: string, pcm: Pcm): void {
  cache.delete(key);
  cache.set(key, pcm);
  while (cache.size > CACHE_RENDERS) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
}

// ---------- voices ----------
export interface Voice {
  sources: AudioBufferSourceNode[];
  stopped: boolean;
  done: boolean;
  gain: GainNode;
  t0: number;
  /** seconds */
  length: number;
  /** the slot it came from (B: a kin heard to compare); null for a plain strike */
  slot: Slot | null;
  job: Job | null;
}
const voices = new Set<Voice>();
let lastVoice: Voice | null = null;
export const latestVoice = (): Voice | null => lastVoice;

/**
 * Hush: the one way sound ends early. What sounds fades (2 s by default; a new strike that must
 * not overlap uses a short one); a strike not yet sounded is cancelled, never heard faded. `only`: that one
 * strike, and the rest ring on.
 */
export function hush(fade = 2, only: Voice | null = null): void {
  const a = started();
  if (!a) return;
  const t = a.ctx.currentTime;
  for (const v of only ? [only] : voices) {
    // it ended by itself, or was hushed already
    if (!voices.has(v)) continue;
    if (v.t0 > t) {
      for (const s of v.sources) {
        try {
          s.stop();
        } catch {
          // quiet: it had already stopped, which is what was asked
        }
      }
      cancel(v.job);
      v.stopped = true;
      v.gain.disconnect();
      voices.delete(v);
      continue;
    }
    v.gain.gain.cancelScheduledValues(t);
    v.gain.gain.setValueAtTime(v.gain.gain.value, t);
    v.gain.gain.linearRampToValueAtTime(0, t + fade);
    for (const s of v.sources) {
      try {
        s.stop(t + fade + 0.02);
      } catch {
        // quiet: it had already stopped, which is what was asked
      }
    }
    cancel(v.job);
    v.stopped = true;
    setTimeout(() => v.gain.disconnect(), (fade + 0.1) * 1000);
    voices.delete(v);
  }
}

interface VoiceOptions {
  /** the loudness (RMS at unit force) to match it to, to compare bells; null: as it is */
  match: number | null;
  /** the room, unless ablated */
  room: boolean;
  slot: Slot | null;
}
export function makeVoice(p: Patch, plan: Plan, opts: VoiceOptions): Voice {
  const { ctx, channels } = ensureAudio();
  const master = channels.bells;
  const gain = ctx.createGain();
  // plan is at unit force; matching evens out bells, then force applies on top
  let g = forceGain(p);
  if (opts.match != null && plan.rmsEstimate > 0) g *= Math.min(8, opts.match / plan.rmsEstimate);
  gain.gain.value = g;
  gain.connect(master);
  const roomName = opts.room ? (p.shaping.room ?? 'dry') : 'dry';
  const ir = roomBuffer(ctx, roomName);
  if (ir) {
    const conv = ctx.createConvolver();
    conv.normalize = false;
    conv.buffer = ir;
    const wet = ctx.createGain();
    wet.gain.value = p.shaping.roomAmount ?? DEFAULT_SHAPING.roomAmount;
    gain.connect(conv);
    conv.connect(wet);
    wet.connect(master);
  }
  const v: Voice = {
    sources: [],
    stopped: false,
    done: false,
    gain,
    t0: ctx.currentTime + 0.06,
    length: plan.length / plan.sampleRate,
    slot: opts.slot,
    job: null,
  };
  voices.add(v);
  lastVoice = v;
  return v;
}
/** Forget a voice that has finished rendering and has nothing left sounding. */
export function releaseIfSilent(v: Voice): void {
  v.done = true;
  if (v.sources.length) return;
  voices.delete(v);
  if (v.stopped) v.gain.disconnect();
}
/** The sound of samples already made into one: every strike of a bell shares it (a minute of one is 20 MB). */
const made = new WeakMap<F32, AudioBuffer>();
/** Play samples into a voice, `at` samples after its start. */
export function schedule(v: Voice, L: F32, R: F32 | null, at: number): void {
  if (v.stopped) return;
  const ctx = ensureAudio().ctx;
  let b = made.get(L);
  if (!b) {
    b = ctx.createBuffer(R ? 2 : 1, L.length, ctx.sampleRate);
    b.copyToChannel(L, 0);
    if (R) b.copyToChannel(R, 1);
    made.set(L, b);
  }
  const s = ctx.createBufferSource();
  s.buffer = b;
  s.connect(v.gain);
  s.start(Math.max(ctx.currentTime, v.t0 + at / ctx.sampleRate));
  v.sources.push(s);
  s.onended = () => {
    v.sources = v.sources.filter((x) => x !== s);
    if (!v.sources.length && v.done) voices.delete(v);
  };
}

// ---------- renders made ahead, then struck on the audio clock ----------
const preparing = new Map<string, Promise<Pcm>>();
/** Render a patch ahead (once, however many ask), so strikeAt can play it on the audio clock. */
export function prepare(p: Patch): Promise<Pcm> {
  const rate = ensureAudio().ctx.sampleRate;
  const key = keyOf(p, emptyAudition(), rate);
  const hit = cached(key);
  if (hit) return Promise.resolve(hit);
  const running = preparing.get(key);
  if (running) return running;
  const promise = render(atUnitForce(p), rate, emptyAudition(), { firstChunk: 96000, chunk: 192000 })
    .promise.then((pcm) => {
      remember(key, pcm);
      return pcm;
    })
    .finally(() => preparing.delete(key));
  preparing.set(key, promise);
  return promise;
}
/** Whether a patch is ready to strike as the sound is now (made again at another rate, it is not). */
export const prepared = (p: Patch): boolean => !!cached(keyOf(p, emptyAudition(), ensureAudio().ctx.sampleRate));
/** Strike a prepared patch at an audio-clock time; null when it was not prepared. */
export function strikeAt(p: Patch, when: number): Voice | null {
  const ctx = ensureAudio().ctx;
  const hit = cached(keyOf(p, emptyAudition(), ctx.sampleRate));
  if (!hit) return null;
  let plan: Plan;
  try {
    plan = compile(atUnitForce(p), ctx.sampleRate, emptyAudition());
  } catch (err) {
    fail(['strike', p.bell.name], err);
    return null;
  }
  const v = makeVoice(p, plan, { match: null, room: true, slot: null });
  v.t0 = Math.max(ctx.currentTime, when);
  schedule(v, hit.L, hit.R, 0);
  v.done = true;
  return v;
}
