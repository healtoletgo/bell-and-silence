// Three directions for the whole look, on trial (html[data-look]): what each draws of a practice or a
// bell in place of the one disc they all wore. Every mark here is read from the thing itself: when its
// bells ring, how long it lasts, its scene, whether it breathes; a bell's pitch and how long it rings.
import { el } from '../dom.ts';
import { measure } from '../engine/index.ts';
import type { Media } from '../score/index.ts';
import * as K from '../score/index.ts';
import { theme } from '../theme.ts';
import { drawScene, QUIET, type SceneSpec, sceneOf } from './scene.ts';
import { bodyAt, drawSky, drawStars, SKY } from './scenes/circle.ts';
import { page, rgb, type Sky } from './sky.ts';
import { durationOf, S } from './store.ts';

export type Look = 'today' | 'line' | 'sky' | 'page';
export const look = (): Look => (document.documentElement.dataset['look'] as Look | undefined) ?? 'today';

export interface Shape {
  /** seconds; Infinity when it has no end */
  len: number;
  /** when each bell rings, 0..1 */
  bells: number[];
  /** whether when they ring is left to chance */
  chance: boolean;
  breath: boolean;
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
    breath: L.events.some((e) => e.kind === 'breath' && !!K.breathOf(S, e.id)),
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

// ---------- sky: the arc the sun will cross, over the land it will cross ----------
/** The land of a scene, as a silhouette under an arc from x 6 to 66, its horizon at y. */
function land(sc: SceneSpec | null, y: number): string {
  const name = sc?.draw === 'drawn' ? sc.name : null;
  const fill = (d: string, o: number): string => `<path class="land" d="${d}" stroke="none" fill="currentColor" opacity="${o}"/>`;
  if (name === 'hills')
    return (
      fill(`M2 ${y + 2}C16 ${y - 6} 26 ${y - 3} 36 ${y + 1}S60 ${y - 6} 70 ${y - 1}V${y + 9}H2Z`, 0.3) +
      fill(`M2 ${y + 5}C18 ${y + 8} 34 ${y + 1} 46 ${y + 2}S64 ${y + 7} 70 ${y + 5}V${y + 9}H2Z`, 0.55)
    );
  if (name === 'ocean')
    return [1, 4.5, 8]
      .map(
        (dy, i) =>
          `<path class="land" d="M${4 + i * 5} ${y + dy}q4 -2 8 0t8 0t8 0t8 0t8 0t8 0${i < 1 ? 't8 0t8 0' : ''}" stroke-width="1.4" opacity="${0.75 - i * 0.18}"/>`,
      )
      .join('');
  if (name === 'mountains')
    return (
      fill(`M2 ${y + 3}L13 ${y - 6}L20 ${y}L33 ${y - 12}L43 ${y - 1}L53 ${y - 8}L70 ${y + 3}V${y + 9}H2Z`, 0.3) +
      fill(`M2 ${y + 9}L20 ${y + 2}L30 ${y + 6}L48 ${y}L62 ${y + 6}L70 ${y + 4}V${y + 9}Z`, 0.6)
    );
  if (name === 'space')
    return [
      [18, y - 6, 1.1],
      [27, y + 3, 0.8],
      [36, y - 12, 0.9],
      [45, y - 2, 1.3],
      [54, y + 4, 0.8],
      [12, y + 5, 0.9],
      [35, y + 7, 1],
      [60, y - 5, 0.7],
    ]
      .map(([x, yy, r]) => `<circle class="land" cx="${x}" cy="${yy}" r="${r}" fill="currentColor" stroke="none" opacity=".7"/>`)
      .join('');
  if (name === 'earth')
    return fill(`M9 ${y + 9}A 29 29 0 0 1 63 ${y + 9}Z`, 0.3) + fill(`M24 ${y + 9}q-3 -5 3 -8t9 1t5 7Z M48 ${y + 9}q-1 -5 6 -5l4 5Z`, 0.4);
  return `<path class="land" d="M4 ${y + 2}H68" stroke-width="1.4" opacity=".5"/>`;
}
/** A point of the arc, k 0..1 along the practice; a breathing one swells. */
const onArc = (k: number, cx: number, y: number, rx: number, ry: number, swell = 0): [number, number] => {
  const a = Math.PI * (1 - k);
  const w = swell ? 1 + swell * Math.sin(k * Math.PI * 12) : 1;
  return [cx + rx * w * Math.cos(a), y - ry * w * Math.sin(a)];
};
/** The arc and its bells, for any size. */
export function arcMarks(sh: Shape, cx: number, y: number, rx: number, ry: number, r: number): string {
  const steps = 96;
  const many = sh.bells.length > 9;
  const swell = 0;
  const path = Array.from({ length: steps + 1 }, (_, i) => onArc(i / steps, cx, y, rx, ry, swell).map(f).join(' ')).join('L');
  // breathing: the line itself swells and thins, breath after breath
  const swelling = (): string => {
    const w = r > 3 ? 2.8 : 1.7;
    const edge = (dir: 1 | -1): string[] =>
      Array.from({ length: steps * 2 + 1 }, (_, i) => {
        const k = i / (steps * 2);
        const h = dir * (0.35 + w * Math.sin(k * Math.PI * 7) ** 2);
        return onArc(k, cx, y, rx + h, ry + h).map(f).join(' ');
      });
    return `<path class="arc" d="M${edge(1).join('L')}L${edge(-1).reverse().join('L')}Z" fill="currentColor" stroke="none" opacity=".62"/>`;
  };
  const line = sh.breath ? swelling() : `<path class="arc" d="M${path}" stroke-width="${r > 3 ? 1.5 : 1.25}" opacity="${many || sh.chance ? 0.32 : 0.55}"${sh.chance ? ' stroke-dasharray="1 4"' : ''}/>`;
  const rr = many ? r * 0.78 : r;
  // three at the start would fall on one another at this size: each clears the last
  let last = -1;
  const min = (rr * 2.2) / (Math.PI * ((rx + ry) / 2));
  return (
    line +
    sh.bells
      .map((k) => {
        const at = last >= 0 && k - last < min && k < 0.5 ? last + min : k;
        last = at;
        const [x, yy] = onArc(at, cx, y, rx, ry, swell);
        return `<circle class="${sh.chance ? 'maybe' : 'bell'}" cx="${f(x)}" cy="${f(yy)}" r="${f(rr)}"/>`;
      })
      .join('')
  );
}
export function skyArc(id: string): HTMLElement {
  const sh = shapeOf(id);
  return svg('pic', 72, 48, land(sh.scene, 37) + arcMarks(sh, 36, 36, 28, 28, 2.1));
}
/** A bell as it is heard: from the strike, a ring for every eight seconds it sounds; the lower it is, the wider they spread. */
export function bellRing(id: string): HTMLElement {
  const { hz, ring } = soundOf(id);
  const n = Math.min(6, Math.max(1, Math.round(ring / 7)));
  const gap = Math.min(7.5, Math.max(3.4, 6 - 1.7 * Math.log2(hz / 220)), 29 / n);
  const rings = Array.from({ length: n }, (_, i) => {
    const r = 5 + (i + 1) * gap;
    return `<path d="M${f(36 - r)} 40A${f(r)} ${f(r)} 0 0 1 ${f(36 + r)} 40" stroke-width="1.6" opacity="${(0.95 - (0.72 * i) / Math.max(1, n)).toFixed(2)}"/>`;
  }).join('');
  return svg('pic ringing', 72, 48, `${rings}<circle class="bell" cx="36" cy="40" r="3.2"/>`);
}

// ---------- line: the rule under a name is its time ----------
/** Every practice at one scale: 20 minutes is this share of the row; longer runs off the page's edge. */
const ROW_MIN = 21;
export function practiceUnder(id: string): HTMLElement {
  const sh = shapeOf(id);
  const share = Number.isFinite(sh.len) ? sh.len / 60 / ROW_MIN : 9;
  const box = el('span', 'under');
  box.setAttribute('aria-hidden', 'true');
  const over = share > 1.02;
  box.classList.toggle('over', over);
  box.innerHTML = `<i style="width:${over ? 'calc(100% + 40px)' : `${f(share * 100)}%`}"></i>`;
  let last = -1;
  for (const k of sh.bells) {
    let at = k * (over ? share : share);
    if (last >= 0 && at - last < 0.036 && k < 0.5) at = last + 0.036;
    last = at;
    if (at > 1.08) break;
    const d = el('b', sh.chance ? 'maybe' : sh.bells.length > 9 ? 'small' : '');
    d.style.left = `${f(at * 100)}%`;
    box.appendChild(d);
  }
  return box;
}
export function bellUnder(id: string): HTMLElement {
  const { hz, ring } = soundOf(id);
  const box = el('span', 'under sounding');
  box.setAttribute('aria-hidden', 'true');
  const h = Math.min(11, Math.max(4, 8 - 2.6 * Math.log2(hz / 220)));
  box.innerHTML = `<i class="tail" style="width:${f(Math.min(100, (ring / 48) * 100))}%;height:${f(h)}px"></i>`;
  return box;
}

// ---------- page: one line down the page, each practice as long as it lasts ----------
const PX_MIN = 4.6;
const CUT = 150;
export function lengthLine(id: string, rowEl: HTMLElement): HTMLElement {
  const sh = shapeOf(id);
  const min = Number.isFinite(sh.len) ? sh.len / 60 : 999;
  const cut = min * PX_MIN > CUT;
  const h = Math.max(46, cut ? CUT : min * PX_MIN);
  rowEl.style.minHeight = `${h + 26}px`;
  const box = el('span', `vline${cut ? ' cut' : ''}${sh.breath ? ' breath' : ''}`);
  box.setAttribute('aria-hidden', 'true');
  box.style.height = `${h}px`;
  if (sh.breath) {
    const w = Array.from({ length: 41 }, (_, i) => `${f(8 + 3 * Math.sin((i / 40) * Math.PI * 10))} ${f((i / 40) * h)}`).join('L');
    box.innerHTML = `<svg width="16" height="${h}" viewBox="0 0 16 ${h}" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M${w}"/></svg>`;
  }
  let last = -1;
  for (const k of sh.bells) {
    let y = k * h;
    if (last >= 0 && sh.bells.length < 10 && y - last < 10 && k < 0.5) y = last + 10;
    last = y;
    // the cut: time left out
    if (cut && k > 0.3 && k < 0.66) continue;
    const d = el('b', sh.chance ? 'maybe' : sh.bells.length > 9 ? 'tick' : '');
    d.style.top = `${f(y)}px`;
    box.appendChild(d);
  }
  return box;
}
export function bellSpot(id: string): HTMLElement {
  const { hz, ring } = soundOf(id);
  const box = el('span', 'vspot');
  box.setAttribute('aria-hidden', 'true');
  const d = Math.min(26, Math.max(7, 15 - 7 * Math.log2(hz / 220)));
  box.innerHTML = `<i style="width:${f(d)}px;height:${f(d)}px"></i><u style="width:${f(Math.min(64, ring * 1.5))}px;height:${f(d * 0.5)}px"></u>`;
  return box;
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
  stars: 0.4,
  ink: rgb('#eef1f8'),
  muted: rgb('#a9b2cb'),
};
export const pageSky = (): Sky => (theme() === 'day' ? DAY : NIGHT);
/** Where a scene's land meets its sky, down the page: the arc stands on it. */
export const footOf = (sc: SceneSpec | null): number => (sc?.draw === 'drawn' && sc.name === 'ocean' ? 0.62 : 0.7);
/** Whether a scene is dark by day too. */
export const darkScene = (sc: SceneSpec | null): boolean =>
  !sc || sc.draw !== 'drawn' || sc.name === 'space' || sc.name === 'earth' || theme() === 'night';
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
  const low = sc.draw === 'drawn' && sc.name === 'earth' ? H * 0.11 : 0;
  if (low) {
    g.fillStyle = '#05070f';
    g.fillRect(0, 0, W, H);
    g.translate(0, low);
  }
  try {
    drawScene(g, sc, {
      ...QUIET,
      progress: 0.12,
      circle: theme() === 'night' ? 0.56 : 0.06,
      at: 5,
      seed: 11,
      now: 5000,
      W,
      H,
      still: true,
    });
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
    const s = { ...QUIET, circle: theme() === 'night' ? 0.56 : 0.04, progress: 0.1, at: 5, now: 5000, W, H, still: true };
    const body = bodyAt(s, () => H * 0.8);
    drawSky(g, s, body, H);
    drawStars(g, s, H * 0.8, body.sky.stars);
  } finally {
    page.light = null;
  }
}
/** The land between the practices and the bells: the hills the first of them plays over, the sun or moon about to rise. */
export function ridge(): HTMLElement {
  const box = el('div', 'ridge');
  box.setAttribute('aria-hidden', 'true');
  box.innerHTML = `<svg class="sunup" viewBox="0 0 100 50"><circle cx="50" cy="50" r="30"/></svg><svg viewBox="0 0 390 150" preserveAspectRatio="none"><path class="h1" d="M0 52C60 70 110 38 190 34S320 4 390 26V150H0Z"/><path class="h2" d="M0 84C70 60 130 92 210 88S330 56 390 74V150H0Z"/><path class="h3" d="M0 112C80 128 150 102 230 108S340 128 390 110V150H0Z"/></svg>`;
  return box;
}
/** By this look, the day's noon is deeper, so white words on it are read. */
export function installSky(): void {
  if (look() !== 'sky') return;
  Object.assign(SKY, { sky1: rgb('#245c9e'), sky2: rgb('#9cc6e6') });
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

// ---------- the marks ----------
const BRAND = {
  // a bowl, and the sun it rests under: today's two leaves closed into a bell
  sky: '<path d="M8 34H92A42 38 0 0 1 8 34Z" fill="var(--mark)"/><circle cx="50" cy="13" r="12" fill="var(--gilded)"/>',
  // one strike, and the silence after it
  page: '<path d="M50 22V72" stroke="var(--ink)" stroke-width="5"/><circle cx="50" cy="16" r="15" fill="var(--accent)"/>',
} as const;
export function installBrand(): void {
  const l = look();
  if (l !== 'sky' && l !== 'page') return;
  for (const s of document.querySelectorAll('.brand svg, .ahero svg')) s.innerHTML = BRAND[l];
  for (const w of document.querySelectorAll('.wm')) w.textContent = 'Bell & Silence';
}
/** Time's sign in the sky look: where the sun or the moon stands now. */
export function hourIcon(at: Date): string {
  const h = at.getHours() + at.getMinutes() / 60;
  const day = h >= 6 && h < 18;
  const k = day ? (h - 6) / 12 : ((h + 6) % 24) / 12;
  const [x, y] = onArc(k, 12, 17, 8.5, 10.5);
  return `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"><path d="M2.5 20.5h19"/><path d="M3.5 17A8.5 10.5 0 0 1 20.5 17" stroke-width="1.4"/><circle cx="${f(x)}" cy="${f(y)}" r="4" fill="${day ? 'var(--gilded)' : 'currentColor'}" stroke="none"/></svg>`;
}
