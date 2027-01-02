// Sky's own drawings: what a practice and a bell are shown as, the skies the pages stand in, and the
// hour's light on Time. Every mark here is read from the thing itself: when its
// bells ring, how long it lasts, its scene, whether it breathes; a bell's pitch and how long it rings.
import { broke, el, noteError, reason } from '../dom.ts';
import { measure } from '../engine/index.ts';
import { moonIcon } from '../icons.ts';
import type { Media } from '../score/index.ts';
import * as K from '../score/index.ts';
import { theme } from '../theme.ts';
import { moonPhase } from './moon.ts';
import { type Bell, bellsOf, bellsSaid, spaced } from './ringing.ts';
import { drawScene, QUIET, type SceneSpec, sceneOf } from './scene.ts';
import { bodyAt, drawSky, drawStars } from './scenes/circle.ts';
import { page, rgb, type Sky } from './sky.ts';
import { durationOf, S } from './store.ts';

type Breath = NonNullable<ReturnType<typeof K.breathOf>>;
export interface Shape {
  /** seconds; Infinity when it has no end */
  len: number;
  /** the seconds its bells are placed in: its length, or with no end the first ENDLESS_S */
  span: number;
  /** each bell: when it rings, 0..1 of `span`, and whether that is left to chance */
  bells: Bell[];
  /** the breath it leads, if any */
  breath: Breath | null;
  scene: SceneSpec | null;
  /** all it does, as it was laid out to be drawn */
  events: K.Layout['events'];
}
/** As much as is drawn of a practice with no end, seconds (Shawn: two hours). */
const ENDLESS_S = 2 * 3600;
/** What a practice is in time. Throws where it cannot be laid out (too many repetitions). */
export function shapeOf(id: string): Shape {
  let n = 7;
  const L = K.layout(S, id, durationOf(id), {
    draw: (_, r) => {
      n = (n * 16807) % 2147483647;
      return r.min + (n / 2147483647) * (r.max - r.min);
    },
    pick: () => 0,
  });
  const len = L.length;
  const span = Number.isFinite(len) ? Math.max(1, len) : ENDLESS_S;
  const pic = L.events.find((e) => e.kind === 'image')?.choice as Media | undefined;
  const bells = bellsOf(S, id, durationOf(id), L.events, span);
  return {
    len,
    span,
    bells,
    breath: L.events.map((e) => (e.kind === 'breath' ? K.breathOf(S, e.id) : null)).find((b) => b) ?? null,
    scene: pic && typeof pic === 'object' ? sceneOf(pic) : null,
    events: L.events,
  };
}
/** A bell's pitch (Hz) and how long it rings (s). */
function soundOf(id: string): { hz: number; ring: number } {
  const bell = K.resolve(S, id, 'bell');
  if (!bell) throw new Error(`${id} has no bell to draw`);
  const m = measure(bell);
  return { hz: K.resolve(S, id, 'pitch') || m.anchor, ring: K.resolve(S, id, 'ring') || m.ring };
}
const svg = (cls: string, w: number, h: number, body: string): HTMLSpanElement => {
  const s = el('span', cls);
  s.setAttribute('aria-hidden', 'true');
  s.innerHTML = `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
  return s;
};
const f = (x: number): string => x.toFixed(1);

// ---------- the arc the sun will cross, on the practice's own page ----------
/** A point of the arc, k 0..1 along the practice. */
const onArc = (k: number, cx: number, y: number, rx: number, ry: number): [number, number] => {
  const a = Math.PI * (1 - k);
  return [cx + rx * Math.cos(a), y - ry * Math.sin(a)];
};
/** Past the horizon, when it has no end: the line goes on down in dots, each smaller, fainter and further on. */
function goesOn(x: number, y: number): string {
  let at = y + 3;
  return Array.from({ length: 5 }, (_, i) => {
    at += 6 + i * 1.5;
    return `<circle class="on" cx="${f(x)}" cy="${f(at)}" r="${f(2.3 - i * 0.28)}" opacity="${f(0.9 - i * 0.16)}"/>`;
  }).join('');
}
/** The arc of a practice's page: the way the sun will go, its bells on it. With no end, it is its first two hours, and goes on. */
export function arcMarks(sh: Shape, cx: number, y: number, rx: number, ry: number, r: number): string {
  const steps = 96;
  const path = Array.from({ length: steps + 1 }, (_, i) =>
    onArc(i / steps, cx, y, rx, ry)
      .map(f)
      .join(' '),
  ).join('L');
  const many = sh.bells.length > 9;
  // one a minute for two hours: each as small as leaves air between it and the next
  const room = (Math.PI * ((rx + ry) / 2)) / Math.max(1, sh.bells.length - 1);
  const rr = Math.min(many ? r * 0.78 : r, Math.max(0.9, room * 0.3));
  // three at the start would fall on one another at this size: each clears the last
  const min = (rr * 2.2) / (Math.PI * ((rx + ry) / 2));
  const ks = spaced(
    sh.bells.map((b) => b.at),
    min,
    1,
  );
  const dots = sh.bells.map((b, i) => {
    const [x, yy] = onArc(ks[i] as number, cx, y, rx, ry);
    return `<circle class="${b.chance ? 'maybe' : 'bell'}" cx="${f(x)}" cy="${f(yy)}" r="${f(rr)}"/>`;
  });
  const chance = sh.bells.some((b) => b.chance);
  return `<path d="M${path}" stroke-width="1.5" opacity="${many || chance ? 0.4 : 0.6}"/>${Number.isFinite(sh.len) ? '' : goesOn(cx + rx, y)}${dots.join('')}`;
}
// ---------- a line for each practice and each bell, in every list ----------
/** How far along the row a minute goes: every practice at one scale, everywhere it is listed. */
const PX_MIN = 12;
/** No line is drawn longer than this: the widest row there is. */
const LONGEST = 640;
/** Shorter than this, a line would read as longer than it is: a practice is a dot. */
const LEAST = 8;
/** One breath as a height, 0..1, at `u` through it: up as it comes in, held, down as it goes out, held. */
const breathAt = (b: Breath, u: number): number => {
  const whole = b.inhale + b.holdIn + b.exhale + b.holdOut || 1;
  const t = u * whole;
  const ease = (k: number): number => 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, k)));
  return t < b.inhale + b.holdIn ? ease(t / (b.inhale || 1)) : 1 - ease((t - b.inhale - b.holdIn) / (b.exhale || 1));
};
/** How long one breath's wave is drawn, px. */
const WAVE = 32;
const PEAKS = [2, 13, 6, 9, 1, 8, 4, 15, 3, 10, 5, 7, 0, 12, 4] as const;
/** The line a practice is drawn as: its scene's own horizon, `x` along it, or its breath; how high it stands. */
function horizonOf(sh: Shape, w: number): (x: number) => number {
  const b = sh.breath;
  if (b) {
    // texture, not time: the breath's own shape, at one wavelength for every breath (at the line's
    // scale a breath would be a few pixels long)
    return (x) => 10 * breathAt(b, (x % WAVE) / WAVE);
  }
  const name = sh.scene?.draw === 'drawn' ? sh.scene.name : null;
  if (name === 'hills') return (x) => 5 + 4 * Math.sin(x / 31 + 0.6) + 2 * Math.sin(x / 13);
  if (name === 'ocean') return (x) => 2 + 1.3 * Math.sin(x / 5);
  if (name === 'mountains')
    return (x) => {
      const i = Math.floor(x / 14);
      const from = PEAKS[i % PEAKS.length] ?? 0;
      return from + ((PEAKS[(i + 1) % PEAKS.length] ?? 0) - from) * ((x / 14) % 1);
    };
  if (name === 'earth') return (x) => 13 * Math.sin((Math.PI * Math.min(x, w)) / w);
  return () => 3;
}
const lineOf = (y: (x: number) => number, w: number): string => {
  const n = Math.max(1, Math.ceil(w / 1.5));
  return Array.from({ length: n + 1 }, (_, i) => `${f((i / n) * w)} ${f(y((i / n) * w))}`).join('L');
};
/** A row's line that could not be drawn says so where it would be, and the log keeps why. */
function undrawn(what: string, id: string, err: unknown): HTMLElement {
  noteError(`${what} ${K.displayName(S, id)}`, err);
  return el('span', 'hline undrawn', `Could not draw this: ${reason(err)}.`);
}
/** A practice as a line: as long as it lasts, its bells where they ring, over the horizon it is sat before. */
export function practiceLine(id: string): HTMLElement {
  let sh: Shape;
  try {
    sh = shapeOf(id);
  } catch (err) {
    return undrawn('work out the times of', id, err);
  }
  const endless = !Number.isFinite(sh.len);
  const long = (sh.span / 60) * PX_MIN;
  const w = endless ? LONGEST : long;
  const seen = Math.min(w, LONGEST);
  const high = horizonOf(sh, w);
  const y = (x: number): number => 18 - high(x);
  // in space there is no horizon: its bells are stars, over a level line that says how long
  const space = sh.scene?.draw === 'drawn' && sh.scene.name === 'space';
  const r = sh.bells.length > 9 ? 2.1 : 3.2;
  const dot = w < LEAST;
  const xs = spaced(
    sh.bells.map((b) => b.at * long),
    r * 2.4,
    endless ? Number.POSITIVE_INFINITY : w,
  );
  const dots = sh.bells.map((b, i) => {
    const x = xs[i] as number;
    if (x > seen) return '';
    const cy = space ? 16 - ([0, 9, 4, 12, 2, 7, 11, 1, 6][i % 9] ?? 0) : y(x);
    return `<circle class="${b.chance ? 'maybe' : 'bell'}" cx="${f(x)}" cy="${f(cy)}" r="${r}"/>`;
  });
  const path = space ? `M0 19L${f(seen)} 19` : `M${lineOf(y, seen)}`;
  const all = sh.bells.length > 0 && sh.bells.every((b) => b.chance);
  const s = dot
    ? svg('hline', LEAST, 22, `<circle class="${all ? 'maybe' : 'bell'}" cx="3.2" cy="15" r="3.2"/>`)
    : svg('hline', Math.ceil(seen), 22, `<path d="${path}"/>${dots.join('')}`);
  // the row is narrower than this: it goes on, off its edge
  s.classList.toggle('past', w > 24 * PX_MIN);
  // the drawing is hidden from a screen reader; the bells in it are said
  s.removeAttribute('aria-hidden');
  s.firstElementChild?.setAttribute('aria-hidden', 'true');
  s.append(el('span', 'sronly', bellsSaid(sh.bells, sh.len)));
  return s;
}
/** A bell as a line: its strike, then its sound dying away; lower, longer waves; the longer it rings, the longer the line. */
export function bellLine(id: string): HTMLElement {
  let sound: { hz: number; ring: number };
  try {
    sound = soundOf(id);
  } catch (err) {
    return undrawn('draw the sound of', id, err);
  }
  const { hz, ring } = sound;
  const w = Math.min(LONGEST, Math.max(24, ring * 5));
  const wave = Math.min(34, Math.max(7, 16 * (220 / hz) ** 0.7));
  const y = (x: number): number => 11 - 8.5 * Math.exp((-3.2 * x) / w) * Math.sin((2 * Math.PI * x) / wave);
  return svg(
    'hline ringing',
    Math.ceil(w),
    22,
    `<path d="M${lineOf(y, w)}"/><circle class="bell" cx="0" cy="11" r="3.2"/>`,
  );
}

// ---------- the pages' light, in the sky look ----------
const DAY: Sky = {
  top: rgb('#9cc4e4'),
  mid: rgb('#e4eff4'),
  horizon: rgb('#ffe3bd'),
  hills: [rgb('#b4c7a2'), rgb('#7c9d7c'), rgb('#2c4b43')],
  sun: rgb('#ffcf6b'),
  glow: 0.35,
  stars: 0,
  ink: rgb('#16262f'),
  muted: rgb('#465863'),
};
const NIGHT: Sky = {
  top: rgb('#070b1c'),
  horizon: rgb('#2a3058'),
  hills: [rgb('#1d2546'), rgb('#141a33'), rgb('#0b1022')],
  sun: rgb('#e4e9f2'),
  glow: 0,
  // fewer and fainter than in the player: a page is read
  stars: 0.22,
  ink: rgb('#eef1f8'),
  muted: rgb('#a9b2cb'),
};
export const pageSky = (): Sky => (theme() === 'day' ? DAY : NIGHT);
/** Where a scene's land meets its sky, down the page: the arc stands on it. */
export const footOf = (sc: SceneSpec | null): number => (sc?.draw === 'drawn' && sc.name === 'ocean' ? 0.62 : 0.7);
/** Whether a scene is dark by day too. */
export const darkScene = (sc: SceneSpec | null): boolean =>
  sc?.draw !== 'drawn' || sc.name === 'space' || sc.name === 'earth' || theme() === 'night';
/** Paint a scene once, still, as the page's own ground. */
/** A canvas's context; without one nothing can be drawn, and that is said. */
function canvas2d(cv: HTMLCanvasElement, act: string): CanvasRenderingContext2D | null {
  const g = cv.getContext('2d');
  if (!g) broke(act, new Error('no 2D canvas context'));
  return g;
}
/** Set the sky for a page's still picture, whatever a player under it is doing; returns what puts it back. */
function stillPage(): () => void {
  const { dim, crown } = page;
  page.light = pageSky();
  page.dim = 0;
  page.crown = null;
  return () => {
    page.light = null;
    page.dim = dim;
    page.crown = crown;
  };
}
export function paintStill(cv: HTMLCanvasElement, sc: SceneSpec, W: number, H: number): void {
  const dpr = sizeFor(cv, W, H);
  const g = canvas2d(cv, 'draw this practice’s scene');
  if (!g) return;
  g.scale(dpr, dpr);
  const was = stillPage();
  page.sun = false;
  // Earth stands lower here than in the player, clear of the duration over it
  const tall = sc.draw === 'drawn' && sc.name === 'earth' ? H * 1.2 : H;
  try {
    drawScene(g, sc, {
      ...QUIET,
      progress: 0.12,
      circle: theme() === 'night' ? 0.56 : 0.06,
      at: 5,
      seed: 11,
      now: 5000,
      W,
      H: tall,
      still: true,
    });
    // the page is read: a bright nebula, or Earth's clouds, stand back from its words
    const name = sc.draw === 'drawn' ? sc.name : null;
    if (name === 'space' || name === 'earth') {
      g.fillStyle = `rgba(5, 7, 15, ${name === 'space' ? 0.55 : 0.4})`;
      g.fillRect(0, 0, W, H);
    }
  } finally {
    was();
    page.sun = true;
  }
}
/** How many of its pixels to one of the page's. */
const density = (): number => Math.min(2, window.devicePixelRatio || 1);
/** A picture for `W` by `H`: its canvas made that size. */
function sizeFor(cv: HTMLCanvasElement, W: number, H: number): number {
  const dpr = density();
  cv.width = Math.round(W * dpr);
  cv.height = Math.round(H * dpr);
  return dpr;
}
/** Whether the picture behind `host` was painted for another shape than it has now. */
export function outgrown(host: HTMLElement): boolean {
  const cv = host.querySelector<HTMLCanvasElement>(':scope > canvas');
  const dpr = density();
  return (
    !!cv &&
    host.clientWidth > 0 &&
    (cv.width !== Math.round(host.clientWidth * dpr) || cv.height !== Math.round(host.clientHeight * dpr))
  );
}
/** The sky alone (by night, with the stars that are up), once: Home's ground. */
export function paintSky(cv: HTMLCanvasElement, W: number, H: number): void {
  const dpr = sizeFor(cv, W, H);
  const g = canvas2d(cv, 'draw the sky');
  if (!g) return;
  g.scale(dpr, dpr);
  const was = stillPage();
  try {
    const s = {
      ...QUIET,
      circle: theme() === 'night' ? 0.56 : 0.04,
      progress: 0.1,
      at: 5,
      now: 5000,
      W,
      H,
      still: true,
    };
    const body = bodyAt(s, () => H * 0.8);
    drawSky(g, s, body, H);
    drawStars(g, s, H * 0.8, body.sky.stars);
  } finally {
    was();
  }
}
/** The land between the practices and the bells, and the sun or the moon over it: the one large thing on Home. */
export function ridge(): HTMLElement {
  const box = el('div', 'ridge');
  box.setAttribute('aria-hidden', 'true');
  box.innerHTML = `${theme() === 'day' ? '<svg class="sunup" viewBox="0 0 24 24"><circle cx="12" cy="12" r="12"/></svg>' : moonIcon(moonPhase(Date.now())).replace('<svg ', '<svg class="sunup" ')}<svg viewBox="0 0 390 150" preserveAspectRatio="none"><path class="h2" d="M0 84C70 60 130 92 210 88S330 56 390 74V150H0Z"/><path class="h3" d="M0 112C80 128 150 102 230 108S340 128 390 110V150H0Z"/></svg>`;
  return box;
}
/** Time's sign where the sun or the moon stands now. */
export function hourIcon(at: Date): string {
  const h = at.getHours() + at.getMinutes() / 60;
  const day = h >= 6 && h < 18;
  const k = day ? (h - 6) / 12 : ((h + 6) % 24) / 12;
  const [x, y] = onArc(k, 12, 17, 8.5, 10.5);
  return `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"><path d="M2.5 20.5h19"/><path d="M3.5 17A8.5 10.5 0 0 1 20.5 17" stroke-width="1.4"/><circle cx="${f(x)}" cy="${f(y)}" r="4" fill="${day ? 'var(--gilded)' : 'currentColor'}" stroke="none"/></svg>`;
}
