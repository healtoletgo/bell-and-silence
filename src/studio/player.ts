// The player: a sky, three hills, and the sun crossing its arc over the practice. A bell sends sound
// arcs up from the sun, and the sun's halo follows the real output level.
import * as B from '../bells/index.ts';
import { $, cssVar, ctx2d, el, toast } from '../dom.ts';
import { linToDb, type Patch } from '../engine/index.ts';
import type { Layout, PlayEvent, Range } from '../score/index.ts';
import * as K from '../score/index.ts';
import { assetUrl } from './media.ts';
import { clock, rootLength } from './notation.ts';
import { patchOf, S } from './store.ts';

interface Playing {
  id: string;
  L: Layout;
  timers: number[];
  sources: AudioBufferSourceNode[];
  /** the sound files' bus, so Close fades them like the bells */
  sounds: GainNode;
  scheduled: Set<number>;
  t0: number;
  showTime: boolean;
  peak: number;
  glow: number;
  ripples: number[];
  patches: Map<string, Patch>;
  tick: number;
  hideT: number;
}
let player: Playing | null = null;
let showTime = true;
let frame = 0;
const rand = {
  draw: (_: string, r: Range): number => r.min + Math.random() * (r.max - r.min),
  pick: (_: string, n: number): number => Math.floor(Math.random() * n),
};

/** Play any object: a bell in the bell player, anything else in the player. */
export function playObject(id: string, path: readonly number[] | null): void {
  const kind = K.kindOf(S, id);
  if (kind === 'bell') {
    B.openPlayer(patchOf(id));
    return;
  }
  const len = kind === 'score' ? (path && path.length === 0 ? rootLength() : K.secondsOf(S, id)) : 0;
  void startPlayer(id, len);
}

async function startPlayer(id: string, len: number): Promise<void> {
  let L: Layout;
  let patches: Map<string, Patch>;
  try {
    L = K.layout(S, id, len, rand);
    // snapshot the bells now: edits made while it plays never reach it
    patches = new Map();
    for (const ev of L.events) if (ev.kind === 'bell' && !patches.has(ev.id)) patches.set(ev.id, patchOf(ev.id));
  } catch (err) {
    toast(`This cannot be played: ${err instanceof Error ? err.message : String(err)}`);
    return;
  }
  if (!L.fits) {
    toast(`This needs at least ${K.fmtLen(L.required)}.`);
    return;
  }
  const ctx = B.ensureAudio().ctx;
  stopPlayer(true);
  const p: Playing = {
    id,
    L,
    timers: [],
    sources: [],
    sounds: B.ensureAudio().ctx.createGain(),
    scheduled: new Set(),
    t0: 0,
    showTime,
    peak: 1e-9,
    glow: 0,
    ripples: [],
    patches,
    tick: 0,
    hideT: 0,
  };
  p.sounds.connect(B.ensureAudio().master);
  player = p;
  $('player').hidden = false;
  document.body.style.overflow = 'hidden';
  $('pName').textContent = K.displayName(S, id);
  $('pTime').textContent = 'preparing';
  if (!frame) frame = requestAnimationFrame(drawPlayer);
  try {
    await Promise.all([...patches.values()].map((x) => B.prepare(x)));
  } catch (err) {
    if (player !== p) return;
    closePlayer();
    toast(`A bell could not be prepared: ${err instanceof Error ? err.message : String(err)}`);
    return;
  }
  if (player !== p) return;
  p.t0 = ctx.currentTime + 0.35;
  // every bell goes on the audio clock now: timers in a hidden tab may be throttled, the clock is not
  p.L.events.forEach((ev, i) => {
    if (ev.kind !== 'bell') return;
    const patch = p.patches.get(ev.id);
    if (patch) B.strikeAt(patch, p.t0 + ev.t);
    p.scheduled.add(i);
    later(p, p.t0 + ev.t, () => {
      p.peak = 1e-9;
      p.ripples.push(performance.now());
    });
  });
  p.tick = window.setInterval(() => scheduleAhead(p), 250);
  scheduleAhead(p);
}

function later(p: Playing, when: number, f: () => void): void {
  p.timers.push(window.setTimeout(f, Math.max(0, (when - B.now()) * 1000)));
}
function scheduleAhead(p: Playing): void {
  const ctx = B.ensureAudio().ctx;
  const now = ctx.currentTime - p.t0;
  p.L.events.forEach((ev, i) => {
    if (p.scheduled.has(i) || ev.t > now + 2) return;
    p.scheduled.add(i);
    const when = p.t0 + ev.t;
    // bells were put on the audio clock at the start
    if (ev.kind === 'text' || ev.kind === 'image') later(p, when, () => showMedia(p, ev));
    else if (ev.kind === 'sound' && ev.choice) {
      assetUrl(ev.choice)
        .then((u) => fetch(u))
        .then((r) => r.arrayBuffer())
        .then((a) => ctx.decodeAudioData(a))
        .then((buf) => {
          if (player !== p) return;
          const s = ctx.createBufferSource();
          s.buffer = buf;
          s.connect(p.sounds);
          s.start(Math.max(ctx.currentTime, when));
          p.sources.push(s);
        })
        .catch(() => {});
    }
  });
}
function showMedia(p: Playing, ev: PlayEvent): void {
  if (player !== p) return;
  const m = $('pMedia');
  m.textContent = '';
  if (ev.kind === 'text') m.appendChild(el('p', null, typeof ev.choice === 'string' ? ev.choice : ''));
  else if (ev.choice) {
    const img = el('img');
    img.alt = '';
    void assetUrl(ev.choice).then((u) => {
      img.src = u;
    });
    m.appendChild(img);
  }
  m.classList.add('show');
  clearTimeout(p.hideT);
  p.hideT = window.setTimeout(() => {
    if (player === p) m.classList.remove('show');
  }, Math.max(1, ev.len) * 1000);
}

function drawPlayer(nowMs: number): void {
  const p = player;
  if (!p || $('player').hidden) {
    frame = 0;
    return;
  }
  const cv = $('pRing');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const W = cv.clientWidth;
  const H = cv.clientHeight;
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) {
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
  }
  const g = ctx2d(cv);
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, W, H);
  const t = p.t0 ? Math.max(0, B.now() - p.t0) : 0;
  const total = p.L.length || 0;
  const u = total > 0 ? Math.min(1, t / total) : 0;
  const lvl = B.level();
  p.peak = Math.max(p.peak, lvl);
  const target = lvl > 1e-7 ? Math.min(1, Math.max(0, (linToDb(lvl / p.peak) + 60) / 60)) : 0;
  p.glow += (target - p.glow) * 0.2;
  // the sun's path: a shallow arc from the left horizon to the right
  const horizon = H * 0.7;
  const cx = W / 2;
  const rx = Math.min(W * 0.42, 520);
  const ry = Math.min(H * 0.42, 340);
  const ang = Math.PI * (1 - u);
  const sx = cx + rx * Math.cos(ang);
  const sy = horizon - ry * Math.sin(ang) * 0.92 - 6;
  const r = Math.max(12, Math.min(W, H) * 0.028);
  g.setLineDash([2, 7]);
  g.strokeStyle = cssVar('--muted');
  g.globalAlpha = 0.35;
  g.lineWidth = 1;
  g.beginPath();
  g.ellipse(cx, horizon - 6, rx, ry * 0.92, 0, Math.PI, 2 * Math.PI);
  g.stroke();
  g.setLineDash([]);
  g.globalAlpha = 1;
  const gilded = cssVar('--gilded');
  // halo with the sound
  if (p.glow > 0.003) {
    const gr = g.createRadialGradient(sx, sy, r, sx, sy, r * 9);
    gr.addColorStop(0, gilded);
    gr.addColorStop(1, 'transparent');
    g.globalAlpha = 0.35 * p.glow * p.glow;
    g.fillStyle = gr;
    g.beginPath();
    g.arc(sx, sy, r * 9, 0, 7);
    g.fill();
    g.globalAlpha = 1;
  }
  // sound arcs rising from the sun after each strike
  p.ripples = p.ripples.filter((r0) => nowMs - r0 < 4200);
  if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches)
    for (const r0 of p.ripples) {
      const k = (nowMs - r0) / 4200;
      g.strokeStyle = cssVar('--accent');
      g.lineWidth = 1.6;
      g.lineCap = 'round';
      for (const off of [0, 0.14, 0.28]) {
        const kk = k - off;
        if (kk <= 0) continue;
        g.globalAlpha = (1 - kk) * 0.55;
        g.beginPath();
        g.arc(sx, sy, r * 1.8 + kk * Math.min(W, H) * 0.22, Math.PI * 1.18, Math.PI * 1.82);
        g.stroke();
      }
    }
  g.globalAlpha = 1;
  g.fillStyle = gilded;
  g.beginPath();
  g.arc(sx, sy, r, 0, 7);
  g.fill();
  // the hills, in front of the sun as it sets
  const hill = (y0: number, amp: number, phase: number, color: string, alpha: number): void => {
    g.fillStyle = color;
    g.globalAlpha = alpha;
    g.beginPath();
    g.moveTo(0, H);
    for (let x = 0; x <= W; x += 8)
      g.lineTo(
        x,
        y0 +
          amp * Math.sin((x / W) * Math.PI * 1.6 + phase) +
          amp * 0.4 * Math.sin((x / W) * Math.PI * 3.3 + phase * 2),
      );
    g.lineTo(W, H);
    g.closePath();
    g.fill();
    g.globalAlpha = 1;
  };
  hill(horizon - 4, H * 0.035, 0.6, cssVar('--hill1'), 1);
  hill(horizon + H * 0.08, H * 0.03, 2.1, cssVar('--hill2'), 1);
  hill(horizon + H * 0.17, H * 0.025, 4.0, cssVar('--hill3'), 0.85);
  const left = Math.max(0, total - t);
  $('pTime').textContent = !p.t0
    ? 'preparing'
    : !p.showTime
      ? ''
      : total > 0 && left > 0
        ? clock(left)
        : total > 0
          ? 'complete'
          : '';
  frame = requestAnimationFrame(drawPlayer);
}

function stopPlayer(silent: boolean): void {
  const p = player;
  if (!p) return;
  player = null;
  clearInterval(p.tick);
  for (const t of p.timers) clearTimeout(t);
  clearTimeout(p.hideT);
  // the same ending as the bells: a 2 s fade (a quick one when another play replaces it)
  const fade = silent ? 0.03 : 2;
  const t = B.now();
  p.sounds.gain.setValueAtTime(p.sounds.gain.value, t);
  p.sounds.gain.linearRampToValueAtTime(0, t + fade);
  for (const s of p.sources) {
    try {
      s.stop(t + fade + 0.02);
    } catch {
      // already stopped
    }
  }
  setTimeout(() => p.sounds.disconnect(), (fade + 0.1) * 1000);
  if (!silent) B.hush();
  $('pMedia').classList.remove('show');
}
export function closePlayer(): void {
  stopPlayer(false);
  $('player').hidden = true;
  document.body.style.overflow = '';
}
export const playerOpen = (): boolean => !$('player').hidden;

export function installPlayer(): void {
  $('pClose').addEventListener('click', closePlayer);
  $('pTime').addEventListener('click', () => {
    showTime = !showTime;
    if (player) player.showTime = showTime;
  });
}
