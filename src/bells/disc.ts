// The strike disc. Tap: strike, firmer toward the rim (force for this sound only). Drag: set the
// bell's usual force, drawn as a faint ring; Enter strikes with it. The glow follows the real output
// level; a thin arc around the rim fills over the bell's length. Also strike() and prefetch.

import { $, cssVar, ctx2d } from '../dom.ts';
import { linToDb, type Mallet } from '../engine/index.ts';
import { ensureAudio, level, sampleRate, started } from './audio.ts';
import { syncControls } from './controls.ts';
import {
  atUnitForce,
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
  stopAll,
} from './play.ts';
import { audition, changed, compileView, onChange, patch, type Slot, setActive, state } from './state.ts';
import { drawDecay, drawWave, workshopOpen } from './views.ts';

const FMIN = -24;
const FMAX = 6;
const forceAt = (u: number): number => Math.round((FMIN + (FMAX - FMIN) * Math.min(1, Math.max(0, u))) * 2) / 2;
const radiusOf = (db: number): number => Math.min(1, Math.max(0, (db - FMIN) / (FMAX - FMIN)));

interface Point {
  x: number;
  y: number;
}
let ripples: { t: number; at: Point | null }[] = [];
let discDrag: { id: number; x: number; y: number; moved: boolean; pt: Point & { u: number } } | null = null;
let peakLevel = 1e-9;
let smooth = 0;

function showRender(r: Pcm): void {
  state.pcm = r;
  drawDecay();
  drawWave();
}

// keep the views current without striking: render quietly after edits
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
      .catch(() => {});
  }, 200);
}

/** Strike the active bell (or a slot's). `touch` is a mallet for this one sound, never stored. */
export function strike(slot?: Slot, touch?: Partial<Mallet>, at?: Point): void {
  const { ctx } = ensureAudio();
  if (slot && slot !== state.active) setActive(slot);
  const stored = patch();
  const aud = audition();
  const p = touch && stored.mallet ? { ...stored, mallet: { ...stored.mallet, ...touch } } : stored;
  if (!$('overlap').checked) stopAll(0.04);
  const plan = compileView(atUnitForce(p));
  if (!plan) return;
  const v = makeVoice(p, plan, { match: $('match').checked, room: !aud.ablate.includes('room'), slot: state.active });
  const key = keyOf(p, aud, ctx.sampleRate);
  ripples.push({ t: performance.now(), at: at ?? null });
  peakLevel = 1e-9;
  const hit = cached(key);
  if (hit) {
    schedule(v, hit.L, hit.R, 0);
    v.done = true;
    return;
  }
  cancel(prefetchJob);
  prefetchJob = null;
  v.job = render(atUnitForce(p), ctx.sampleRate, aud, {
    firstChunk: 2048,
    chunk: 24000,
    onChunk: (m) => schedule(v, m.L, m.R, m.offset),
  });
  v.job.promise
    .then((r) => {
      v.done = true;
      remember(key, r);
      if (!touch && p === patch()) showRender(r);
    })
    .catch(() => {
      v.stopped = true;
    })
    .finally(() => releaseIfSilent(v));
}

function discPoint(ev: PointerEvent): Point & { u: number; inside: boolean } {
  const r = $('padCanvas').getBoundingClientRect();
  const R = r.width / 2 - 6;
  const x = ev.clientX - r.left - r.width / 2;
  const y = ev.clientY - r.top - r.height / 2;
  return { x, y, u: Math.hypot(x, y) / R, inside: Math.hypot(x, y) <= R + 4 };
}

export function drawPad(): void {
  const cv = $('padCanvas');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const side = cv.clientWidth;
  if (!side) return;
  if (cv.width !== Math.round(side * dpr)) {
    cv.width = Math.round(side * dpr);
    cv.height = cv.width;
  }
  const g = ctx2d(cv);
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const c = side / 2;
  const R = c - 6;
  const p = patch();
  const lvl = level();
  peakLevel = Math.max(peakLevel, lvl);
  const target = lvl > 1e-7 ? Math.min(1, Math.max(0, (linToDb(lvl / peakLevel) + 60) / 60)) : 0;
  smooth += (target - smooth) * 0.25;
  g.clearRect(0, 0, side, side);
  const accent = cssVar('--accent');
  // the bronze face
  const face = g.createRadialGradient(c * 0.82, c * 0.72, R * 0.05, c, c, R);
  face.addColorStop(0, cssVar('--surface'));
  face.addColorStop(1, cssVar('--sunk'));
  g.fillStyle = face;
  g.beginPath();
  g.arc(c, c, R, 0, 7);
  g.fill();
  // glow: the real sound, dimming along its decay
  if (smooth > 0.002) {
    const glow = g.createRadialGradient(c, c, 0, c, c, R);
    glow.addColorStop(0, accent);
    glow.addColorStop(1, 'transparent');
    g.globalAlpha = 0.5 * smooth * smooth;
    g.fillStyle = glow;
    g.beginPath();
    g.arc(c, c, R, 0, 7);
    g.fill();
    g.globalAlpha = 1;
  }
  // faint tool marks: concentric turning lines, as on a lathe-finished bowl
  g.strokeStyle = accent;
  g.lineWidth = 1;
  for (let k = 1; k <= 3; k++) {
    g.globalAlpha = 0.07;
    g.beginPath();
    g.arc(c, c, (R * k) / 4, 0, 7);
    g.stroke();
  }
  // the usual force
  if (p.mallet) {
    g.globalAlpha = discDrag?.moved ? 0.8 : 0.28;
    g.setLineDash([2, 5]);
    g.beginPath();
    g.arc(c, c, Math.max(3, R * radiusOf(p.mallet.strengthDb)), 0, 7);
    g.stroke();
    g.setLineDash([]);
  }
  // rim
  g.globalAlpha = 0.35 + 0.4 * smooth;
  g.lineWidth = 1.5;
  g.beginPath();
  g.arc(c, c, R, 0, 7);
  g.stroke();
  g.globalAlpha = 1;
  // ripples from each strike
  const now = performance.now();
  ripples = ripples.filter((r) => now - r.t < 3200);
  if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches)
    for (const r of ripples) {
      const u = (now - r.t) / 3200;
      const at = r.at ?? { x: 0, y: 0 };
      g.save();
      g.beginPath();
      g.arc(c, c, R, 0, 7);
      g.clip();
      g.lineWidth = 1.2;
      for (const k of [0, 0.12, 0.24]) {
        const uu = u - k;
        if (uu <= 0) continue;
        g.globalAlpha = (1 - uu) * 0.45;
        g.beginPath();
        g.arc(c + at.x, c + at.y, R * 1.6 * Math.sqrt(uu), 0, 7);
        g.stroke();
      }
      g.restore();
    }
  g.globalAlpha = 1;
  // the ring is the clock: an arc around the rim over the bell's length
  const a = started();
  const v = latestVoice();
  const t = a && v && !v.stopped ? a.ctx.currentTime - v.t0 : -1;
  if (v && t >= 0 && t <= v.length && v.slot === state.active) {
    g.strokeStyle = accent;
    g.globalAlpha = 0.6;
    g.lineWidth = 2;
    g.beginPath();
    g.arc(c, c, R + 3, -Math.PI / 2, -Math.PI / 2 + (2 * Math.PI * t) / v.length);
    g.stroke();
    g.globalAlpha = 1;
    const s = Math.floor(t);
    $('timer').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  } else if ($('timer').textContent) $('timer').textContent = '';
}

function bindPad(): void {
  const cv = $('padCanvas');
  cv.addEventListener('pointerdown', (ev) => {
    const pt = discPoint(ev);
    if (!pt.inside) return;
    ev.preventDefault();
    cv.focus({ preventScroll: true });
    cv.setPointerCapture(ev.pointerId);
    discDrag = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, moved: false, pt };
  });
  cv.addEventListener('pointermove', (ev) => {
    if (!discDrag || ev.pointerId !== discDrag.id) return;
    if (!discDrag.moved && Math.hypot(ev.clientX - discDrag.x, ev.clientY - discDrag.y) < 6) return;
    const p = patch();
    if (!p.mallet) return;
    discDrag.moved = true;
    p.mallet = { ...p.mallet, strengthDb: forceAt(discPoint(ev).u) };
    syncControls();
    drawPad();
  });
  const end = (ev: PointerEvent): void => {
    const d = discDrag;
    if (!d) return;
    discDrag = null;
    if (d.moved) {
      changed();
      return;
    }
    if (ev.type === 'pointercancel') return;
    if (patch().mallet) strike(undefined, { strengthDb: forceAt(d.pt.u) }, { x: d.pt.x, y: d.pt.y });
    else strike();
  };
  cv.addEventListener('pointerup', end);
  cv.addEventListener('pointercancel', end);
  cv.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') {
      ev.preventDefault();
      strike();
      return;
    }
    const p = patch();
    const step = ev.key === 'ArrowUp' ? 1.5 : ev.key === 'ArrowDown' ? -1.5 : 0;
    if (!p.mallet || !step) return;
    ev.preventDefault();
    p.mallet = { ...p.mallet, strengthDb: Math.min(FMAX, Math.max(FMIN, p.mallet.strengthDb + step)) };
    changed();
  });
}

let lastCursorDraw = 0;
function frame(nowMs: number): void {
  if (!$('room').hidden || workshopOpen()) drawPad();
  const v = latestVoice();
  if (workshopOpen() && v && !v.stopped && nowMs - lastCursorDraw > 66) {
    lastCursorDraw = nowMs;
    drawDecay();
    drawWave();
  }
  requestAnimationFrame(frame);
}

export function installDisc(): void {
  bindPad();
  onChange(() => {
    drawPad();
    prefetch();
  });
  requestAnimationFrame(frame);
}
