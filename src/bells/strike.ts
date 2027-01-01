// Striking: a bell sounds now, its strikes overlapping. After an edit it is rendered quietly ahead,
// so the next strike is ready and the pictures show it.

import { fail } from '../dom.ts';
import { atUnitForce, type Patch } from '../engine/index.ts';
import { ensureAudio, sampleRate, started } from './audio.ts';
import { feelNow } from './motor.ts';
import {
  Cancelled,
  cached,
  cancel,
  keyOf,
  latestVoice,
  makeVoice,
  type Pcm,
  releaseIfSilent,
  remember,
  render,
  schedule,
} from './play.ts';
import { audition, compileView, onChange, patch, type Slot, state } from './state.ts';
import { drawDecay, drawWave, picturesShown } from './views.ts';

/** A render that failed is said; one that was cancelled was asked for. */
const reportRender = (err: unknown): void => {
  if (!(err instanceof Cancelled)) fail('render the bell', err);
};

function showRender(r: Pcm): void {
  state.pcm = r;
  drawDecay();
  drawWave();
}

// keep the pictures current without striking: render quietly after edits
let prefetchJob: ReturnType<typeof render> | null = null;
let prefetchTimer = 0;
function prefetch(): void {
  clearTimeout(prefetchTimer);
  prefetchTimer = window.setTimeout(() => {
    const rate = sampleRate();
    const p = patch();
    const key = keyOf(p, audition(), rate);
    const hit = cached(key);
    if (hit) {
      showRender(hit);
      return;
    }
    cancel(prefetchJob);
    const j = render(atUnitForce(p), rate, audition(), { firstChunk: 96000, chunk: 192000 });
    prefetchJob = j;
    j.promise
      .then((r) => {
        remember(key, r);
        if (prefetchJob === j) {
          prefetchJob = null;
          showRender(r);
        }
      })
      .catch(reportRender);
  }, 200);
}

/** How loud a bell is at unit force (its RMS), to match another to it. */
export function loudnessOf(p: Patch): number | null {
  const rms = compileView(atUnitForce(p))?.rmsEstimate ?? 0;
  // a silent bell has no loudness to match another to
  return rms > 0 ? rms : null;
}

/** Strike the bell in a slot (strikes overlap). `match`: the loudness to bring it to, to compare. */
export function strike(slot: Slot, match: number | null = null): void {
  const { ctx } = ensureAudio();
  const p = state.slots[slot];
  const aud = state.audition[slot];
  const plan = compileView(atUnitForce(p));
  if (!plan) return;
  feelNow(p);
  const v = makeVoice(p, plan, { match, room: !aud.ablate.includes('room'), slot });
  if (!following) following = requestAnimationFrame(frame);
  const key = keyOf(p, aud, ctx.sampleRate);
  const hit = cached(key);
  if (hit) {
    schedule(v, hit.L, hit.R, 0);
    v.done = true;
    return;
  }
  if (slot === state.active) {
    cancel(prefetchJob);
    prefetchJob = null;
  }
  v.job = render(atUnitForce(p), ctx.sampleRate, aud, {
    firstChunk: 2048,
    chunk: 24000,
    onChunk: (m) => schedule(v, m.L, m.R, m.offset),
  });
  v.job.promise
    .then((r) => {
      v.done = true;
      remember(key, r);
      if (p === patch()) showRender(r);
    })
    .catch((err: unknown) => {
      v.stopped = true;
      reportRender(err);
    })
    .finally(() => releaseIfSilent(v));
}

let lastDraw = 0;
let following = 0;
/** While a strike rings, its pictures follow it; then nothing runs. */
function frame(nowMs: number): void {
  const v = latestVoice();
  const over = !v || v.stopped || (started()?.ctx.currentTime ?? 0) > v.t0 + v.length;
  following = over ? 0 : requestAnimationFrame(frame);
  if (!picturesShown() || (!over && nowMs - lastDraw <= 66)) return;
  lastDraw = nowMs;
  drawDecay();
  drawWave();
}

export function installStrike(): void {
  onChange(() => prefetch());
}
