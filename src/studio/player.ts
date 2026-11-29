// The player: a sky, three hills, and the sun crossing its arc over the practice. A bell sends sound
// arcs up from the sun, and the sun's halo follows the real output level.

import * as B from '../bells/index.ts';
import { $, closest, cssVar, ctx2d, el, KEY_OWNERS, reason, toast } from '../dom.ts';
import { linToDb, type Patch } from '../engine/index.ts';
import { ICONS } from '../icons.ts';
import type { Layout, Range } from '../score/index.ts';
import * as K from '../score/index.ts';
import { mediaUrl } from './media.ts';
import { css, type DayColours, mix, rgb, skyAt } from './sky.ts';
import { lengthOf, needsText, S } from './store.ts';

/** One stretch of playback from a position: Play, Resume and End each start one. */
interface Run {
  /** the audio-clock time of position 0 */
  t0: number;
  /** the position it started from */
  at: number;
  /** false once it has ended: anything still loading for it is dropped */
  live: boolean;
  /** sound-file events already started */
  scheduled: Set<number>;
  sources: AudioBufferSourceNode[];
  /** this run's sound-file bus, faded when the run ends */
  sounds: GainNode;
}
type State = 'preparing' | 'playing' | 'paused';
interface Playing {
  id: string;
  L: Layout;
  patches: Map<string, Patch>;
  state: State;
  run: Run | null;
  /** the position while paused (playing, it is read off the clock) */
  held: number;
  /** the position last drawn, so a strike draws its ripples once */
  drawn: number;
  /** the text or image event showing, by index */
  showing: number;
  peak: number;
  glow: number;
  ripples: number[];
  tick: number;
}
let player: Playing | null = null;
let showTime = true;
let frame = 0;
const rand = {
  draw: (_: string, r: Range): number => r.min + Math.random() * (r.max - r.min),
  pick: (_: string, n: number): number => Math.floor(Math.random() * n),
};
/** Seconds between pressing Play (or Resume) and the first sound. */
const LEAD = 0.35;
/** hush's fade: End starts the closing after it, so the closing falls in quiet */
const HUSH = 2;

/** Play any object: a bell in the bell player, anything else in the player. */
export function playObject(id: string): void {
  if (K.kindOf(S, id) === 'bell') B.openPlayer(K.patchOf(S, id));
  // played as the whole: a score gets its own length (anything else ignores it)
  else void startPlayer(id, lengthOf(id));
}

async function startPlayer(id: string, len: number): Promise<void> {
  let L: Layout;
  let patches: Map<string, Patch>;
  try {
    L = K.layout(S, id, len, rand);
    // snapshot the bells now: edits made while it plays never reach it
    patches = new Map();
    for (const ev of L.events) if (ev.kind === 'bell' && !patches.has(ev.id)) patches.set(ev.id, K.patchOf(S, ev.id));
  } catch (err) {
    toast(`Could not play this: ${reason(err)}.`);
    return;
  }
  if (!L.fits) {
    toast(`This ${needsText(L.required)}.`);
    return;
  }
  stopPlayer(true);
  const p: Playing = {
    id,
    L,
    patches,
    state: 'preparing',
    run: null,
    held: 0,
    drawn: 0,
    showing: -1,
    peak: 1e-9,
    glow: 0,
    ripples: [],
    tick: 0,
  };
  player = p;
  $('player').hidden = false;
  document.body.style.overflow = 'hidden';
  $('pName').textContent = K.displayName(S, id);
  renderControls();
  if (!frame) frame = requestAnimationFrame(drawPlayer);
  try {
    await Promise.all([...patches.values()].map((x) => B.prepare(x)));
  } catch (err) {
    if (player !== p) return;
    closePlayer();
    toast(`Could not prepare the bell: ${reason(err)}.`);
    return;
  }
  if (player !== p) return;
  p.tick = window.setInterval(() => {
    if (p.run) scheduleSounds(p, p.run);
  }, 250);
  runFrom(p, 0, LEAD);
}

/** The position in the practice: off the clock while playing, held while paused. */
function posOf(p: Playing): number {
  const r = p.run;
  if (p.state !== 'playing' || !r) return p.held;
  return Math.min(p.L.length, Math.max(r.at, B.now() - r.t0));
}
/**
 * Play from a position: every bell at or after it goes on the audio clock now (timers in a
 * hidden tab may be throttled, the clock is not); sound files are started a little ahead.
 */
function runFrom(p: Playing, at: number, lead: number): void {
  const ctx = B.ensureAudio().ctx;
  const sounds = ctx.createGain();
  sounds.connect(B.ensureAudio().master);
  const r: Run = { t0: ctx.currentTime + lead - at, at, live: true, scheduled: new Set(), sources: [], sounds };
  p.run = r;
  p.state = 'playing';
  p.drawn = at;
  for (const ev of p.L.events) {
    if (ev.kind !== 'bell' || ev.t < at) continue;
    const patch = p.patches.get(ev.id);
    if (patch) B.strikeAt(patch, r.t0 + ev.t);
  }
  scheduleSounds(p, r);
  renderControls();
}
/** Start the sound files that sound within the next 2 s, each at its place even if it is late. */
function scheduleSounds(p: Playing, r: Run): void {
  const ctx = B.ensureAudio().ctx;
  const ahead = Math.max(r.at, ctx.currentTime - r.t0) + 2;
  p.L.events.forEach((ev, i) => {
    if (ev.kind !== 'sound' || r.scheduled.has(i) || ev.t > ahead || ev.t + ev.len <= r.at) return;
    if (typeof ev.choice !== 'object' || !ev.choice) return;
    r.scheduled.add(i);
    mediaUrl(ev.choice)
      .then((u) => fetch(u))
      .then((res) => res.arrayBuffer())
      .then((a) => ctx.decodeAudioData(a))
      .then((buf) => {
        if (!r.live || p.run !== r) return;
        const when = r.t0 + ev.t;
        const start = Math.max(ctx.currentTime, when);
        const offset = start - when;
        if (offset >= buf.duration) return;
        const s = ctx.createBufferSource();
        s.buffer = buf;
        s.connect(r.sounds);
        s.start(start, offset);
        r.sources.push(s);
      })
      .catch(() => {});
  });
}
/** End a run: its sound files fade like the bells, and anything still loading for it is dropped. */
function endRun(p: Playing, fade: number): void {
  const r = p.run;
  if (!r) return;
  p.run = null;
  r.live = false;
  const t = B.now();
  r.sounds.gain.setValueAtTime(r.sounds.gain.value, t);
  r.sounds.gain.linearRampToValueAtTime(0, t + fade);
  for (const s of r.sources) {
    try {
      s.stop(t + fade + 0.02);
    } catch {
      // already stopped
    }
  }
  setTimeout(() => r.sounds.disconnect(), (fade + 0.1) * 1000);
}

// ---------- pause and end ----------
const canPause = (p: Playing): boolean => p.state !== 'preparing' && posOf(p) < p.L.length;
/** End goes to the closing: there must be one, still ahead. */
const canEnd = (p: Playing): boolean => p.state !== 'preparing' && p.L.closingAt != null && posOf(p) < p.L.closingAt;
/** Pause: hold the position and hush. Resume: play on from it. */
function togglePause(): void {
  const p = player;
  if (!p || !canPause(p)) return;
  if (p.state === 'paused') runFrom(p, p.held, LEAD);
  else {
    p.held = posOf(p);
    p.state = 'paused';
    endRun(p, HUSH);
    B.hush(HUSH);
    renderControls();
  }
}
/** End: hush, then the closing, which starts once the hush has faded. */
function endNow(): void {
  const p = player;
  const at = p?.L.closingAt;
  if (!p || at == null || !canEnd(p)) return;
  endRun(p, HUSH);
  B.hush(HUSH);
  runFrom(p, at, HUSH + LEAD);
}
function renderControls(): void {
  const p = player;
  const pause = $('pPause');
  const end = $('pEnd');
  const label = p?.state === 'paused' ? 'Resume' : 'Pause';
  // only what changed is written (this runs every frame)
  if (pause.title !== label) {
    pause.title = label;
    pause.setAttribute('aria-label', label);
    pause.innerHTML = ICONS[label === 'Pause' ? 'pause' : 'play'];
  }
  if (pause.disabled !== (!p || !canPause(p))) pause.disabled = !pause.disabled;
  if (end.disabled !== (!p || !canEnd(p))) end.disabled = !end.disabled;
}

/** Under the title: the next bell and when it sounds ("Next: Earth · 4:12"); nothing after the last. */
function renderNext(p: Playing, pos: number): void {
  const ev = p.L.events.find((e) => e.kind === 'bell' && e.t > pos + 0.05);
  const text = ev ? `Next: ${K.displayName(S, ev.id)} in ${K.fmtLen(Math.ceil(ev.t - pos))}` : '';
  const n = $('pNext');
  // only when it changes (this runs every frame)
  if (n.textContent !== text) n.textContent = text;
}
/** The text or image showing: the last one reached; it stays until the next takes its place. */
function mediaAt(p: Playing, pos: number): number {
  let found = -1;
  p.L.events.forEach((ev, i) => {
    if ((ev.kind === 'text' || ev.kind === 'image') && ev.t <= pos) found = i;
  });
  return found;
}
/** How long a text or image takes to fade out, and the next to fade in (the CSS transition's). */
const FADE_MS = 1200;
let swap = 0;
const still = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
/** The text or image changes: the one showing fades out, then the next fades in. */
function showMedia(p: Playing, i: number): void {
  p.showing = i;
  const m = $('pMedia');
  clearTimeout(swap);
  if (m.classList.contains('show') && !still()) {
    m.classList.remove('show');
    swap = window.setTimeout(() => fillMedia(p, i), FADE_MS);
  } else fillMedia(p, i);
}
function fillMedia(p: Playing, i: number): void {
  const m = $('pMedia');
  const ev = p.L.events[i];
  if (!ev || player !== p) {
    m.classList.remove('show');
    return;
  }
  m.textContent = '';
  if (ev.kind === 'text') m.appendChild(el('p', null, typeof ev.choice === 'string' ? ev.choice : ''));
  else if (typeof ev.choice === 'object' && ev.choice) {
    const img = el('img');
    img.alt = '';
    void mediaUrl(ev.choice).then((u) => {
      img.src = u;
    });
    m.appendChild(img);
  }
  void m.offsetWidth; // start from transparent, so it fades in
  m.classList.add('show');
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
  const t = posOf(p);
  const total = p.L.length || 0;
  // strikes between the last frame and this one send up their arcs; texts and images follow the position
  if (p.state === 'playing' && p.run) {
    // the clock itself, not the position: before a run's first sound the position waits at its start
    const clock = B.now() - p.run.t0;
    for (const ev of p.L.events)
      if (ev.kind === 'bell' && ev.t >= p.drawn && ev.t <= clock) {
        p.peak = 1e-9;
        p.ripples.push(nowMs);
      }
    if (clock >= p.drawn) p.drawn = clock + 1e-9;
  }
  const showing = mediaAt(p, t);
  if (showing !== p.showing) showMedia(p, showing);
  renderNext(p, t);
  // the controls change as the position passes the closing and the end
  renderControls();
  const u = total > 0 ? Math.min(1, t / total) : 0;
  const lvl = B.level();
  p.peak = Math.max(p.peak, lvl);
  const target = lvl > 1e-7 ? Math.min(1, Math.max(0, (linToDb(lvl / p.peak) + 60) / 60)) : 0;
  p.glow += (target - p.glow) * 0.2;
  // the sun's path: a shallow arc from the left horizon to the right. It rises just peeking over
  // the hills and sets below them, and the sky follows it through the day
  const horizon = H * 0.7;
  const cx = W / 2;
  const rx = Math.min(W * 0.42, 520);
  const ry = Math.min(H * 0.42, 340);
  const ang = Math.PI * (1 - u);
  const sx = cx + rx * Math.cos(ang);
  const r = Math.max(12, Math.min(W, H) * 0.028);
  const lift = ry * 0.92;
  const ridge = (x: number): number => hillY(x, W, horizon - 4, H * 0.035, 0.6);
  // its centre's height over the ridge: half a radius under it at the start, well under at the end
  const heightAt = (k: number): number => -r * (0.5 + 1.3 * k) + lift * Math.sin(Math.PI * k);
  const above = heightAt(u);
  const sy = ridge(sx) - above;
  const sky = skyAt(above / lift, dayColours());
  const sg = g.createLinearGradient(0, 0, 0, horizon);
  sg.addColorStop(0, css(sky.top));
  sg.addColorStop(1, css(sky.horizon));
  g.fillStyle = sg;
  g.fillRect(0, 0, W, H);
  if (sky.glow > 0.01) {
    const R = Math.max(W, H) * 0.6;
    const gl = g.createRadialGradient(sx, sy, r, sx, sy, R);
    gl.addColorStop(0, css(sky.sun, 0.45 * sky.glow));
    gl.addColorStop(1, css(sky.sun, 0));
    g.fillStyle = gl;
    g.fillRect(0, 0, W, H);
  }
  if (sky.stars > 0.01) drawStars(g, W, horizon, sky.stars, still() ? 0 : nowMs);
  skyWords(sky, sx, sy);
  g.setLineDash([2, 7]);
  g.strokeStyle = css(sky.muted);
  g.globalAlpha = 0.35;
  g.lineWidth = 1;
  g.beginPath();
  for (let k = 0; k <= 64; k++) {
    const x = cx - rx * Math.cos((Math.PI * k) / 64);
    const y = ridge(x) - heightAt(k / 64);
    if (k) g.lineTo(x, y);
    else g.moveTo(x, y);
  }
  g.stroke();
  g.setLineDash([]);
  g.globalAlpha = 1;
  const gilded = css(sky.sun);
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
    for (let x = 0; x <= W; x += 8) g.lineTo(x, hillY(x, W, y0, amp, phase));
    g.lineTo(W, H);
    g.closePath();
    g.fill();
    g.globalAlpha = 1;
  };
  hill(horizon - 4, H * 0.035, 0.6, css(sky.hills[0]), 1);
  hill(horizon + H * 0.08, H * 0.03, 2.1, css(sky.hills[1]), 1);
  hill(horizon + H * 0.17, H * 0.025, 4.0, css(sky.hills[2]), 0.85);
  const left = Math.max(0, total - t);
  $('pTime').textContent =
    p.state === 'preparing'
      ? 'preparing'
      : total > 0 && left <= 0 && (!p.run || B.now() - p.run.t0 >= total)
        ? 'complete'
        : !showTime
          ? p.state === 'paused'
            ? 'paused'
            : ''
          : total > 0
            ? `${K.fmtClock(left)}${p.state === 'paused' ? ' · paused' : ''}`
            : '';
  frame = requestAnimationFrame(drawPlayer);
}

/** A hill's ridge at x. */
function hillY(x: number, W: number, y0: number, amp: number, phase: number): number {
  return (
    y0 + amp * Math.sin((x / W) * Math.PI * 1.6 + phase) + amp * 0.4 * Math.sin((x / W) * Math.PI * 3.3 + phase * 2)
  );
}
/** The theme's midday, read from its colours. */
function dayColours(): DayColours {
  return {
    sky1: rgb(cssVar('--sky1')),
    sky2: rgb(cssVar('--sky2')),
    hills: [rgb(cssVar('--hill1')), rgb(cssVar('--hill2')), rgb(cssVar('--hill3'))],
    sun: rgb(cssVar('--gilded')),
  };
}
// the stars: the same sky every time (a fixed seed), above the hills
const STARS = (() => {
  let seed = 7;
  const next = (): number => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  return Array.from({ length: 160 }, () => ({ x: next(), y: next() ** 1.4, r: 0.4 + next() * 1.1, ph: next() * 7 }));
})();
function drawStars(g: CanvasRenderingContext2D, W: number, horizon: number, out: number, ms: number): void {
  g.fillStyle = '#fff8e8';
  for (const st of STARS) {
    // lower stars come out last, and each one twinkles a little
    const a = out * (1 - st.y * 0.6) * (0.75 + 0.25 * Math.sin(ms / 900 + st.ph * 3));
    if (a <= 0.01) continue;
    g.globalAlpha = a;
    g.beginPath();
    g.arc(st.x * W, st.y * horizon * 0.95, st.r, 0, 7);
    g.fill();
  }
  g.globalAlpha = 1;
}
/** The words on the sky take its tone: they read against it, and lean warm toward the sun. */
let lastWords = '';
function skyWords(sky: ReturnType<typeof skyAt>, sx: number, sy: number): void {
  const pl = $('player');
  const m = $('pMedia').getBoundingClientRect();
  const deg = (Math.atan2(sx - (m.left + m.width / 2), -(sy - (m.top + m.height / 2))) * 180) / Math.PI;
  const words = `${css(sky.ink)}|${css(sky.muted)}|${css(mix(sky.ink, sky.sun, 0.6))}|${Math.round(deg)}`;
  if (words === lastWords) return;
  lastWords = words;
  const [ink, muted, near, a] = words.split('|');
  pl.style.setProperty('--sky-ink', ink ?? '');
  pl.style.setProperty('--sky-muted', muted ?? '');
  pl.style.setProperty('--sky-near', near ?? '');
  pl.style.setProperty('--sun-ang', `${a}deg`);
}

function stopPlayer(silent: boolean): void {
  const p = player;
  if (!p) return;
  player = null;
  clearInterval(p.tick);
  // the same ending as the bells: a 2 s fade (a quick one when another play replaces it)
  endRun(p, silent ? 0.03 : HUSH);
  if (!silent) B.hush(HUSH);
  clearTimeout(swap);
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
  });
  $('pPause').addEventListener('click', togglePause);
  $('pEnd').addEventListener('click', endNow);
  document.addEventListener('keydown', (e) => {
    if (e.key !== ' ' || !playerOpen() || closest(e.target, KEY_OWNERS)) return;
    e.preventDefault();
    togglePause();
  });
}
