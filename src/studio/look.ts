// Sky's own drawings: what a practice and a bell are shown as, the skies the pages stand in, and the
// hour's light on Time. Every mark here is read from the thing itself: when its
// bells ring, how long it lasts, its scene, whether it breathes; a bell's pitch and how long it rings.
import { el } from '../dom.ts';
import { measure } from '../engine/index.ts';
import { moonIcon } from '../icons.ts';
import type { Media } from '../score/index.ts';
import * as K from '../score/index.ts';
import { theme } from '../theme.ts';
import { moonPhase } from './moon.ts';
import { drawScene, QUIET, type SceneSpec, sceneOf } from './scene.ts';
import { bodyAt, drawSky, drawStars } from './scenes/circle.ts';
import { page, rgb, type Sky } from './sky.ts';
import { durationOf, S } from './store.ts';

type Breath = NonNullable<ReturnType<typeof K.breathOf>>;
export interface Shape {
  /** seconds; Infinity when it has no end */
  len: number;
  /** when each bell rings, 0..1 */
  bells: number[];
  /** whether when they ring is left to chance */
  chance: boolean;
  /** the breath it leads, if any */
  breath: Breath | null;
  scene: SceneSpec | null;
}
const uncertain = (it: K.Item): boolean =>
  (it.kind === 'silence' && !!it.lenRange && it.lenRange.max - it.lenRange.min > 1) ||
  [...(it.children ?? []), ...(it.runs ?? [])].some(uncertain);
/** What a practice is in time. */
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
  const end = Number.isFinite(len) && len > 0 ? len : Math.max(1, ...L.events.map((e) => e.t)) * 1.2;
  const pic = L.events.find((e) => e.kind === 'image')?.choice as Media | undefined;
  return {
    len,
    bells: L.events.filter((e) => e.kind === 'bell' && e.t <= end).map((e) => e.t / end),
    chance: uncertain(K.layout(S, id, durationOf(id)).item),
    breath: L.events.map((e) => (e.kind === 'breath' ? K.breathOf(S, e.id) : null)).find((b) => b) ?? null,
    scene: pic && typeof pic === 'object' ? sceneOf(pic) : null,
  };
}
/** A bell's pitch (Hz) and how long it rings (s). */
function soundOf(id: string): { hz: number; ring: number } {
  const bell = K.resolve(S, id, 'bell');
  if (!bell) return { hz: 220, ring: 10 };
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
/** The arc of a practice's page: the way the sun will go, its bells on it. */
export function arcMarks(sh: Shape, cx: number, y: number, rx: number, ry: number, r: number): string {
  const steps = 96;
  const path = Array.from({ length: steps + 1 }, (_, i) =>
    onArc(i / steps, cx, y, rx, ry)
      .map(f)
      .join(' '),
  ).join('L');
  const many = sh.bells.length > 9;
  const rr = many ? r * 0.78 : r;
  // three at the start would fall on one another at this size: each clears the last
  let last = -1;
  const min = (rr * 2.2) / (Math.PI * ((rx + ry) / 2));
  const dots = sh.bells.map((k) => {
    const at = last >= 0 && k - last < min && k < 0.5 ? last + min : k;
    last = at;
    const [x, yy] = onArc(at, cx, y, rx, ry);
    return `<circle class="${sh.chance ? 'maybe' : 'bell'}" cx="${f(x)}" cy="${f(yy)}" r="${f(rr)}"/>`;
  });
  return `<path d="M${path}" stroke-width="1.5" opacity="${many || sh.chance ? 0.4 : 0.6}"/>${dots.join('')}`;
}
// ---------- a line for each practice and each bell, in every list ----------
/** How far along the row a minute goes: every practice at one scale, everywhere it is listed. */
const PX_MIN = 12;
/** No line is drawn longer than this: the widest row there is. */
const LONGEST = 640;
/** One breath as a height, 0..1, at `u` through it: up as it comes in, held, down as it goes out, held. */
const breathAt = (b: Breath, u: number): number => {
  const whole = b.inhale + b.holdIn + b.exhale + b.holdOut || 1;
  const t = u * whole;
  const ease = (k: number): number => 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, k)));
  return t < b.inhale + b.holdIn ? ease(t / (b.inhale || 1)) : 1 - ease((t - b.inhale - b.holdIn) / (b.exhale || 1));
};
const PEAKS = [2, 13, 6, 9, 1, 8, 4, 15, 3, 10, 5, 7, 0, 12, 4] as const;
/** The line a practice is drawn as: its scene's own horizon, `x` along it, or its breath; how high it stands. */
function horizonOf(sh: Shape, w: number): (x: number) => number {
  const b = sh.breath;
  if (b) {
    // a slower breath, a longer wave
    const wave = Math.max(14, (b.inhale + b.holdIn + b.exhale + b.holdOut) * 2.6);
    return (x) => 10 * breathAt(b, (x % wave) / wave);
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
/** A practice as a line: as long as it lasts, its bells where they ring, over the horizon it is sat before. */
export function practiceLine(id: string): HTMLElement {
  const sh = shapeOf(id);
  const w = Number.isFinite(sh.len) ? Math.max(8, (sh.len / 60) * PX_MIN) : LONGEST;
  const seen = Math.min(w, LONGEST);
  const high = horizonOf(sh, w);
  const y = (x: number): number => 18 - high(x);
  // in space there is no horizon: its bells are stars
  const space = sh.scene?.draw === 'drawn' && sh.scene.name === 'space';
  const r = sh.bells.length > 9 ? 2.1 : 3.2;
  let last = Number.NEGATIVE_INFINITY;
  const dots = sh.bells.map((at, i) => {
    // bells that would fall on one another each clear the last
    const x = Math.min(w, Math.max(at * w, last + r * 2.4));
    last = x;
    if (x > seen) return '';
    const cy = space ? 16 - ([0, 9, 4, 12, 2, 7, 11, 1, 6][i % 9] ?? 0) : y(x);
    return `<circle class="${sh.chance ? 'maybe' : 'bell'}" cx="${f(x)}" cy="${f(cy)}" r="${r}"/>`;
  });
  const s = svg('hline', Math.ceil(seen), 22, `${space ? '' : `<path d="M${lineOf(y, seen)}"/>`}${dots.join('')}`);
  // the row is narrower than this: it goes on, off its edge
  s.classList.toggle('past', w > 24 * PX_MIN);
  return s;
}
/** A bell as a line: its strike, then its sound dying away; lower, longer waves; the longer it rings, the longer the line. */
export function bellLine(id: string): HTMLElement {
  const { hz, ring } = soundOf(id);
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
export function paintStill(cv: HTMLCanvasElement, sc: SceneSpec, W: number, H: number): void {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.width = Math.round(W * dpr);
  cv.height = Math.round(H * dpr);
  const g = cv.getContext('2d');
  if (!g) return;
  g.scale(dpr, dpr);
  page.light = pageSky();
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
    page.light = null;
    page.sun = true;
  }
}
/** The sky alone (by night, with the stars that are up), once: Home's ground. */
export function paintSky(cv: HTMLCanvasElement, W: number, H: number): void {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.width = Math.round(W * dpr);
  cv.height = Math.round(H * dpr);
  const g = cv.getContext('2d');
  if (!g) return;
  g.scale(dpr, dpr);
  page.light = pageSky();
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
    page.light = null;
  }
}
/** The land between the practices and the bells, and the sun or the moon over it: the one large thing on Home. */
export function ridge(): HTMLElement {
  const box = el('div', 'ridge');
  box.setAttribute('aria-hidden', 'true');
  box.innerHTML = `${theme() === 'day' ? '<svg class="sunup" viewBox="0 0 24 24"><circle cx="12" cy="12" r="12"/></svg>' : moonIcon(moonPhase(Date.now())).replace('<svg ', '<svg class="sunup" ')}<svg viewBox="0 0 390 150" preserveAspectRatio="none"><path class="h2" d="M0 84C70 60 130 92 210 88S330 56 390 74V150H0Z"/><path class="h3" d="M0 112C80 128 150 102 230 108S340 128 390 110V150H0Z"/></svg>`;
  return box;
}
/** The hour's own light down Time's line: midnight, dawn, noon, dusk. */
export function hoursLight(dayPx: number, midnightAt: number, across: boolean): Partial<CSSStyleDeclaration> {
  const c =
    theme() === 'day'
      ? ['#c5cfe6', '#cfd6ea', '#fbe0c8', '#eaf2f8', '#eef6fb', '#e6eff7', '#fbd9c2', '#d5d4e8', '#c5cfe6']
      : ['#070b19', '#0a1022', '#40303f', '#1b3350', '#1f3d60', '#1a3454', '#432f3d', '#11162c', '#070b19'];
  const at = [0, 18, 26, 36, 50, 66, 76, 86, 100];
  return {
    backgroundImage: `linear-gradient(${across ? 'to right' : 'to bottom'}, ${c.map((x, i) => `${x} ${at[i]}%`).join(', ')})`,
    backgroundSize: across ? `${dayPx}px 100%` : `100% ${dayPx}px`,
    backgroundPosition: across ? `${midnightAt}px 0` : `0 ${midnightAt}px`,
  };
}

/** Time's sign where the sun or the moon stands now. */
export function hourIcon(at: Date): string {
  const h = at.getHours() + at.getMinutes() / 60;
  const day = h >= 6 && h < 18;
  const k = day ? (h - 6) / 12 : ((h + 6) % 24) / 12;
  const [x, y] = onArc(k, 12, 17, 8.5, 10.5);
  return `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"><path d="M2.5 20.5h19"/><path d="M3.5 17A8.5 10.5 0 0 1 20.5 17" stroke-width="1.4"/><circle cx="${f(x)}" cy="${f(y)}" r="4" fill="${day ? 'var(--gilded)' : 'currentColor'}" stroke="none"/></svg>`;
}
