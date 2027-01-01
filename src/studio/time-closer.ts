// Time nearer than Month (DESIGN.md, "Time"): Day and Session, and the two ways between. One picture,
// drawn from the one number: from Month to Day each day's hours swing a quarter turn about its midnight,
// light and marks with them; from Day to Session each mark is drawn out to a line, its bells left on it.
// Marks and light are the canvas's; words are the page's. Only what is near the screen is made.
import { el, fail, timeEl } from '../dom.ts';
import { ICONS } from '../icons.ts';
import { MONTHS } from '../score/names.ts';
import type { Days, Month, Sit } from '../time/days.ts';
import {
  type Block,
  downAt,
  HEAD,
  type Laid,
  type Line,
  lineOf,
  type Ribbon,
  ROWS,
  type Slot,
} from '../time/layout.ts';
import { clockSaid, countSaid, dayName, lengthSaid, sitLabel, timeSaid, totalSaid } from '../time/words.ts';
import { zones } from './zones.ts';

const DAY = 86_400_000;
const clamp = (x: number, a: number, b: number): number => Math.max(a, Math.min(b, x));
const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
const ease = (u: number): number => (u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2);
const part = (u: number, a: number, b: number): number => clamp((u - a) / (b - a), 0, 1);
/** The light of a day, by how far through it: the stylesheet's colours. */
const LIGHT = [
  [0, '--c0'],
  [0.17, '--c1'],
  [0.26, '--c2'],
  [0.38, '--c3'],
  [0.5, '--c4'],
  [0.66, '--c3'],
  [0.76, '--c5'],
  [0.86, '--c6'],
  [1, '--c0'],
] as const;
const HOURS = [3, 4.08, 6, 6.24, 9, 9.12, 12, 15, 15.84, 18, 18.24, 20.64, 21];
const rgb = (hex: string): number[] => [1, 3, 5].map((i) => Number.parseInt(hex.trim().slice(i, i + 2), 16));

let ruler: CanvasRenderingContext2D | null = null;
const widths = new Map<string, number>();
/** How wide some words are, without asking the page to lay itself out. */
function wide(words: string, font: string): number {
  const key = `${font}|${words}`;
  let w = widths.get(key);
  if (w === undefined) {
    ruler ??= document.createElement('canvas').getContext('2d');
    if (!ruler) return words.length * 8;
    ruler.font = font;
    w = ruler.measureText(words).width;
    if (widths.size > 4000) widths.clear();
    widths.set(key, w);
  }
  return w;
}

/** The screen and the distance one picture is drawn for. */
export interface Shot {
  days: Days;
  ribbon: Ribbon;
  /** Month's list, which the swing starts from */
  list: Laid;
  t: number;
  /** at rest: the page's own scroll shows it, so a screen either side is drawn too */
  still: boolean;
  /** the scroll Month, Day and Session come to rest at for what is held */
  R2: number;
  R3: number;
  R4: number;
  /** the scroll now (at rest) */
  sc: number;
  /** the day held, a row */
  D: number;
  W: number;
  H: number;
  /** where Month's hours begin and the room after them */
  G: number;
  R: number;
  k: number;
  nowH: number;
  dpr: number;
}
/** What the picture is made in, and asks of the page. */
export interface Stage {
  canvas: HTMLCanvasElement;
  words: HTMLElement;
  hits: HTMLElement;
  pages: HTMLElement;
  /** a session's page, made anew */
  page: (s: Sit) => HTMLElement;
  /** a session pressed at Day */
  open: (s: Sit) => void;
  /** what fingers are on stays in the page while they are */
  held: () => EventTarget[];
}

interface Made {
  el: HTMLElement;
  turn: number;
  off: boolean;
  /** what it was made of: other words, made again */
  sig: string;
}
/** What of a session's month marks and its day's, for the swing. */
interface Seg {
  a0: number;
  b0: number;
  a: number;
  b: number;
}
interface Near {
  slot: Slot;
  s: Sit;
  th: number;
  segs: Seg[];
  /** the whole of it: where its middle is, how long and how it lies */
  len: number;
  x: number;
  y: number;
  ya: number;
  yb: number;
  two: boolean;
  cap: number;
  line: Line | null;
}

export class Closer {
  #s: Stage;
  #made = new Map<string, Made>();
  #turn = 0;
  #base = 0;
  #parts = new WeakMap<HTMLElement, { x: number; y: number; h: number }[]>();
  constructor(stage: Stage) {
    this.#s = stage;
  }
  /** The page of a session, where there is one. */
  pageOf(id: string): HTMLElement | undefined {
    return this.#made.get(`P${id}`)?.el;
  }
  hitOf(id: string): HTMLElement | undefined {
    return this.#made.get(`B${id}`)?.el.querySelector('button') ?? undefined;
  }
  /** Measure its pages again: their text size or width changed. */
  remeasure(): void {
    this.#parts = new WeakMap();
  }
  /** Put everything away; `keep`: what a keyboard is in stays. */
  clear(keep = true): void {
    const held = this.#s.held();
    for (const [key, m] of this.#made) {
      if (keep && m.el.contains(document.activeElement)) continue;
      // under fingers: out of sight until they lift
      if (held.some((x) => x instanceof Node && m.el.contains(x))) {
        m.el.style.visibility = 'hidden';
        m.off = true;
        continue;
      }
      m.el.remove();
      this.#made.delete(key);
    }
    this.#s.canvas.width = 0;
    this.#s.canvas.height = 0;
  }

  #word(key: string, cls: string, sig: string, make: (into: HTMLElement) => void): HTMLElement {
    let m = this.#made.get(key);
    if (m && m.sig !== sig && !m.el.contains(document.activeElement)) {
      m.el.remove();
      m = undefined;
    }
    if (!m) {
      const e = el('div', cls);
      make(e);
      m = { el: e, turn: 0, off: false, sig };
      this.#made.set(key, m);
      this.#s.words.append(e);
    }
    m.turn = this.#turn;
    if (m.off) {
      m.off = false;
      m.el.style.visibility = '';
    }
    return m.el;
  }
  #put(e: HTMLElement, x: number, y: number, q: number, how: 'mid' | 'right' | 'free' = 'mid'): HTMLElement {
    const own = how === 'free' ? '' : `translate(${how === 'right' ? '-100%' : '0'},-50%) `;
    e.style.transform = `translate(${x}px,${y + this.#base}px) ${own}scale(${q})`;
    return e;
  }
  #text(
    key: string,
    cls: string,
    said: string,
    x: number,
    y: number,
    q: number,
    how: 'mid' | 'right' = 'mid',
  ): HTMLElement {
    const e = this.#word(key, cls, said, (d) => {
      d.textContent = said;
    });
    return this.#put(e, x, y, q, how);
  }
  #sorted(box: HTMLElement, node: HTMLElement, i: number): void {
    node.dataset['i'] = String(i);
    let at = box.lastElementChild as HTMLElement | null;
    while (at && Number(at.dataset['i']) > i) at = at.previousElementSibling as HTMLElement | null;
    if (at) at.after(node);
    else box.prepend(node);
  }

  /** Draw the picture. */
  draw(p: Shot): void {
    const { days, ribbon: N, list, t, k, H, D, dpr, W, G } = p;
    const u = clamp(t - 2, 0, 1);
    const w = clamp(t - 3, 0, 1);
    const th = (u * Math.PI) / 2;
    const c = u === 1 ? 0 : Math.cos(th);
    const n = Math.sin(th);
    const grow = (1 - c) ** 1.5;
    const sc = p.still ? p.sc : 0;
    const lo = p.still ? -H : 0;
    const hi = p.still ? 2 * H : H;
    const R3 = p.still && t === 3 ? sc : p.R3;
    const R4 = p.still && t === 4 ? sc : p.R4;
    // Day and Session are a column on a wide screen; Month swings to it
    const col = Math.min(W, 560);
    const cx = (W - col) / 2;
    const X = cx + G + 14 * k;
    const px = lerp(G, X, u);
    const nx = lerp(16, cx + 16, u);
    const edge = lerp(W - 14, cx + col - 14, u);
    const along = (a: number, b: number): number => lerp(a, b, grow);
    const dayHours = (W - G - p.R) / 24;
    const xAt = (h: number): number => G + dayHours * h;
    const formOf = (d: number): number => days.form[d] ?? 0;
    const row = (d: number): number =>
      (ROWS[d === days.today && !days.found ? Math.max(1, formOf(d)) : formOf(d)] ?? 0) * k;
    const mid = (d: number): number => (formOf(d) > 1 ? 14 : 23) * k;
    const sitsOf = (d: number): Sit[] => days.sits.slice(days.from[d], days.from[d + 1]);

    // the blocks that can be seen, and where each one's midnight is
    const seen: { L: Block; y: number; e: number; hinge: number }[] = [];
    const heads: { m: Month; y: number; h: number }[] = [];
    const blockOf = N.days[D];
    if (u === 1) {
      const top = (x: Block): number => lerp(x.top - R3, x.top4 - R4, w);
      const all = N.blocks;
      let i = blockOf ? all.indexOf(blockOf) : 0;
      const end = (j: number): number => {
        const next = all[j + 1];
        return next ? top(next) : 1e9;
      };
      while (i > 0 && top(all[i] as Block) > lo) i--;
      while (i < all.length - 1 && end(i) < lo) i++;
      for (; i < all.length && top(all[i] as Block) < hi; i++) {
        const L = all[i] as Block;
        seen.push({ L, y: top(L), e: end(i), hinge: 0 });
      }
    } else {
      const tall = (d: number): number => {
        const L = N.days[d];
        if (!L) return 0;
        if (L.run) return lerp(list.z + (d === days.today ? row(d) : 0), L.h / (L.until - L.d + 1), u);
        return (
          lerp(mid(d), N.head, u) +
          along(24 * dayHours, L.total) * n +
          lerp(row(d) + list.z - mid(d), N.tail, u) +
          (formOf(d) === 2 ? 32 * k * Math.sin(Math.PI * u) : 0)
        );
      };
      const months = new Map(days.months.filter((m) => !days.found || m.n).map((m) => [m.d, m]));
      const headH = HEAD * k;
      const head = (d: number): number => (d && months.has(d) ? headH * (1 - u) : 0);
      let at = D;
      let y = lerp((list.tops[D] ?? 0) - p.R2, (blockOf?.top ?? 0) - R3, 1 - (1 - u) ** 1.6);
      while (at > 0 && y > lo - 20) {
        if (head(at)) {
          y -= head(at);
          heads.push({ m: months.get(at) as Month, y, h: head(at) });
        }
        at--;
        y -= tall(at);
      }
      if (head(at) && !heads.some((x) => x.m.d === at))
        heads.push({ m: months.get(at) as Month, y: y - head(at), h: head(at) });
      for (; at < days.N && y < hi; at++) {
        if (at > D && head(at)) {
          heads.push({ m: months.get(at) as Month, y, h: head(at) });
          y += head(at);
        }
        const h = tall(at);
        const L = N.days[at];
        const was = seen.at(-1);
        if (L) {
          if (L.run && was?.L === L) was.e = y + h;
          else seen.push({ L, y, e: y + h, hinge: 0 });
        }
        y += h;
        if (at < D && head(at + 1)) y += head(at + 1);
      }
    }
    for (const x of seen) if (!x.L.run) x.hinge = x.y + lerp(mid(x.L.d), N.head, u);

    // the canvas: at rest three screens of it, moving one
    const cv = this.#s.canvas;
    const high = p.still ? 3 * H : H;
    const room = Math.min(dpr, Math.sqrt(16e6 / Math.max(1, W * H * 3)));
    const wPx = Math.round(W * room);
    const hPx = Math.round(H * 3 * room);
    if (cv.width !== wPx || cv.height !== hPx) {
      cv.width = wPx;
      cv.height = hPx;
      cv.style.width = `${W}px`;
      cv.style.height = `${H * 3}px`;
    }
    const g = cv.getContext('2d');
    if (!g) {
      fail('draw Time', new Error(`no 2d canvas at ${cv.width}×${cv.height}`));
      return;
    }
    const oy = p.still ? Math.max(0, sc - H) : 0;
    cv.style.transform = `translateY(${oy}px)`;
    g.setTransform(room, 0, 0, room, 0, 0);
    g.clearRect(0, 0, W, H * 3);
    // what is at y on the screen is at y + base on the canvas
    const base = p.still ? sc - oy : 0;

    // the light goes with the hours: one light along the day held, and the others come up to its midnights
    const cs = getComputedStyle(cv);
    const ink = (v: string): string => cs.getPropertyValue(v);
    const light = LIGHT.map(([at, v]) => [at * 24, rgb(ink(v))] as const);
    const tone = (h: number): string => {
      let i = 1;
      while (i < light.length - 1 && (light[i]?.[0] ?? 0) < h) i++;
      const [h0, c0] = light[i - 1] ?? [0, [0, 0, 0]];
      const [h1, c1] = light[i] ?? [24, c0];
      const f = clamp((h - h0) / (h1 - h0 || 1), 0, 1);
      return `rgb(${c1.map((v, j) => Math.round(lerp(c0[j] ?? 0, v, f))).join()})`;
    };
    const stops: [number, number][] = [];
    if (w || p.still) {
      for (const x of seen) {
        if (x.L.run) {
          stops.push([x.y, 0], [Math.min(x.e, x.y + 44 * k), 0]);
          continue;
        }
        for (const s of x.L.segs) {
          const a = lerp(x.L.hinge - R3 + s.p0, s.q0 - R4, w);
          const b = lerp(x.L.hinge - R3 + s.p1, s.q1 - R4, w);
          stops.push([a, s.h0]);
          if (s.h1 > s.h0)
            for (const h of HOURS) if (h > s.h0 && h < s.h1) stops.push([lerp(a, b, (h - s.h0) / (s.h1 - s.h0)), h]);
          stops.push([b, s.h1]);
        }
      }
    } else if (blockOf && !blockOf.run) {
      for (const x of seen) {
        const L = x.L;
        if (L.run) continue;
        const off = L === blockOf ? 0 : L.hinge - blockOf.hinge + Math.sign(L.d - D) * (1 - u) * 5000;
        const at = (h: number): number => off + along(h * dayHours, downAt(L, h));
        const inside = L.slots.flatMap((m) => {
          const s = days.sits[m.i] as Sit;
          return [s.h, Math.min(24, s.h + (m.b - m.a) / (44 * k))];
        });
        const hours = [...HOURS, ...inside].filter((h) => h < 24).sort((a, b) => a - b);
        for (const h of [0, ...hours, 24]) stops.push([at(h), h]);
      }
    }
    const held = seen.find((x) => x.L.d === D && !x.L.run);
    if (stops.length > 1) {
      let prev = -1e9;
      for (const s of stops) {
        s[0] = Math.max(prev, s[0]);
        prev = s[0];
      }
      const a = stops[0]?.[0] ?? 0;
      const z = Math.max(a + 1, stops.at(-1)?.[0] ?? 0);
      const lg =
        w || p.still || !held
          ? g.createLinearGradient(0, a + base, 0, z + base)
          : g.createLinearGradient(px + a * c, held.hinge + a * n, px + z * c, held.hinge + z * n);
      for (const [y, h] of stops) lg.addColorStop(clamp((y - a) / (z - a), 0, 1), tone(h % 24));
      g.fillStyle = lg;
    } else g.fillStyle = tone(0);
    g.fillRect(0, 0, W, high);

    /* the marks and the words of each */
    this.#turn++;
    this.#base = sc;
    const X1 = X + 20 * k;
    const span: [number, number] = [lo - 60 * k, hi + 60 * k];
    const mine = new Path2D();
    const theirs = new Path2D();
    const hollow: { x: number; y: number; r: number }[] = [];
    const r7 = 7 * k;
    const select = ink('--select');
    const nows: (() => void)[] = [];
    const now = (x: number, y: number): void => {
      if (w > 0.95 || days.found) return;
      nows.push(() => {
        g.save();
        g.translate(x, y);
        g.rotate(th);
        g.fillStyle = select;
        g.fillRect(-1, -14 * k * (1 - w), 2, 28 * k * (1 - w));
        g.restore();
      });
    };
    const family = cs.fontFamily;
    const f = (size: number, weight = 400): string => `${weight} ${size}px ${family}`;

    for (const { m, y, h } of heads) {
      const q = 1 - u * 2.2;
      if (q <= 0.3) continue;
      const headH = HEAD * k;
      const e = this.#word(`M${m.d}`, 'mh', `${m.n}/${m.secs}`, (d) => {
        d.append(
          el('h3', null, `${MONTHS[m.m]} ${m.y}`),
          timeEl('span', '', m.n ? `${countSaid(m.n)}, ${totalSaid(m.secs)}` : ''),
        );
      });
      this.#put(e, 0, y + headH - (headH - h) - h / 2, q);
    }

    const today = days.first + days.today;
    for (const x of seen) {
      const L = x.L;
      if (L.run) {
        // days with nothing in them close up to one line, as the empty hours do
        const isToday = L.d === days.today && L.until === L.d;
        const s = isToday ? 1 : part(u, 0.55, 1);
        if (s > 0.3) {
          const name = runName(days.first + L.d, days.first + L.until, today);
          const y = isToday ? lerp(x.y + 23 * k, x.y + 22 * k, u) : x.y + (u === 1 ? 22 * k : (x.e - x.y) / 2);
          this.#text(`R${L.d}`, isToday ? 'run today' : 'run', name, nx, y, s);
        }
        if (isToday && !days.found) now(lerp(xAt(p.nowH), X, u), x.y + lerp(23, 22, u) * k + base);
        continue;
      }
      const d = L.d;
      const form = formOf(d);
      const day = this.#text(
        `D${d}`,
        'day',
        dayName(days.first + d, today, true),
        nx,
        x.y + lerp(mid(d), 22 * k, u),
        1,
      );
      day.classList.toggle('here', d === D && u < 0.5);
      day.classList.toggle('today', d === days.today);
      const all = sitsOf(d);
      if (form === 3 && u < 0.4) {
        const notes = all.filter((s) => s.notes).length;
        const total = totalSaid(days.secs[d] ?? 0);
        const e = this.#word(`S${d}`, 'sum', `${all.length}/${total}/${notes}`, (into) => {
          into.append(el('b', all.every((s) => !s.mine) ? 'o' : '', countSaid(all.length)), timeEl('em', '', total));
          if (notes) into.append(el('small', null, `${notes} with notes`));
        });
        const y = x.e - lerp(row(d) + list.z, N.tail, u) + 35.2 * k * (1 - u);
        this.#put(e, lerp(G, cx + G, u), y, 1 - part(u, 0.05, 0.45));
      }
      // where each of the day's sessions is
      const near: Near[] = L.slots.map((slot) => {
        const s = days.sits[slot.i] as Sit;
        const hours = Math.max(1e-6, ...s.marks.map((m) => m.h + m.len - s.h));
        const segs: Seg[] = s.marks.map((m, j) => {
          // as Month paints it (time-draw.ts)
          const small = s.mine ? 4 : 4 * 0.86;
          const mx = Math.min(xAt(m.h), xAt(24) - small);
          let mw = Math.max(small, m.len * dayHours);
          const following = s.marks[j + 1]?.h ?? days.sits[slot.i + 1]?.h;
          const sameDay = !!s.marks[j + 1] || days.sits[slot.i + 1]?.day === s.day;
          if (sameDay && following !== undefined && following >= m.h + m.len - 0.01)
            mw = Math.min(mw, Math.max(2, xAt(following) - mx - 1.5));
          mw = Math.min(mw, xAt(24) - mx);
          const at = (h: number): number => slot.a + ((h - s.h) / hours) * (slot.b - slot.a);
          return { a0: mx - G, b0: mx - G + mw, a: at(m.h), b: at(m.h + m.len) };
        });
        return {
          slot,
          s,
          th: (s.mine ? 16 : 8) * k,
          segs,
          len: 0,
          x: 0,
          y: 0,
          ya: 0,
          yb: 0,
          two: !!(s.rating ?? s.notes),
          cap: 0,
          line: w > 0 ? lineOf(s) : null,
        };
      });
      for (const m of near) {
        if (u < 1) {
          const a = Math.min(...m.segs.map((q) => along(q.a0, q.a)));
          const b = Math.max(...m.segs.map((q) => along(q.b0, q.b)));
          const s = (a + b) / 2;
          m.len = b - a;
          m.x = px + s * c;
          m.y = x.hinge + s * n;
        } else {
          m.ya = lerp(L.hinge + m.slot.a - R3, m.slot.A - R4, w);
          m.yb = lerp(L.hinge + m.slot.b - R3, m.slot.B - R4, w);
          m.len = m.yb - m.ya;
          m.x = X;
          m.y = (m.ya + m.yb) / 2;
        }
      }
      // one size for all of a day's words, the largest at which no line meets another or a neighbour's mark
      let even = 1;
      if (form === 3 && u < 1) {
        near.forEach((m, i) => {
          const o = near[i + 1];
          if (!o) return;
          const gap = o.y - m.y;
          const tall = (q: Near): number => (q.two ? 41 : 21) * k;
          const reach = (q: Near): number => (q.len / 2) * n + (q.th / 2) * c;
          even = Math.min(
            even,
            gap / ((tall(m) + tall(o)) / 2),
            (2 * (gap - reach(o))) / tall(m),
            (2 * (gap - reach(m))) / tall(o),
          );
        });
        even = Math.max(0, even) * part(u, 0.3, 0.9);
      }
      const lift = 34 * k * Math.sin(Math.PI * u) ** 0.35;
      near.forEach((m, i) => {
        const { s, slot } = m;
        const top = m.y - m.len / 2;
        const bot = m.y + m.len / 2;
        if ((bot < span[0] || top > span[1]) && (w === 0 || slot.end4 - R4 < span[0] || slot.top4 - R4 > span[1]))
          return;
        const P = s.mine ? mine : theirs;
        if (w > 0 && m.line) {
          const wd = s.mine ? lerp(m.th, 2.5, ease(part(w, 0.1, 0.9))) : m.th;
          const r = Math.min(r7, lerp(Math.min(m.len / 2, r7), r7, part(w, 0, 0.5)));
          // what played: each stretch, its pauses empty
          const hours = Math.max(1e-6, ...s.marks.map((x2) => x2.h + x2.len - s.h));
          m.line.parts.forEach((piece, j) => {
            const mark = s.marks[j];
            const d0 = mark ? (mark.h - s.h) / hours : piece.a;
            const d1 = mark ? (mark.h + mark.len - s.h) / hours : piece.b;
            const y0 = lerp(L.hinge + lerp(slot.a, slot.b, d0) - R3, lerp(slot.A, slot.B, piece.a) - R4, w);
            const y1 = lerp(L.hinge + lerp(slot.a, slot.b, d1) - R3, lerp(slot.A, slot.B, piece.b) - R4, w);
            P.roundRect(X - wd / 2, y0 + base, wd, Math.max(1, y1 - y0), Math.min(wd / 2, 4));
          });
          for (const bell of m.line.bells) {
            const y = lerp(m.ya + r * (1 - w), m.yb - r * (1 - w), bell.f) + base;
            if (bell.played) {
              P.moveTo(X + r, y);
              P.arc(X, y, r, 0, 7);
            } else hollow.push({ x: X, y, r: r - 1 });
          }
        } else {
          // each stretch, turned about midnight
          for (const q of m.segs) {
            const a = u < 1 ? along(q.a0, q.a) : 0;
            const b = u < 1 ? along(q.b0, q.b) : 0;
            const len = u < 1 ? b - a : q.b - q.a;
            const at = u < 1 ? (a + b) / 2 : 0;
            const cxm = u < 1 ? px + at * c : X;
            const cym = u < 1 ? x.hinge + at * n : L.hinge + (q.a + q.b) / 2 - R3;
            const path = new Path2D();
            path.roundRect(-len / 2, -m.th / 2, len, m.th, Math.max(0, Math.min(len / 2, m.th / 2, 4)));
            P.addPath(path, new DOMMatrix([c, n, -n, c, cxm, cym + base]));
          }
        }
        // its words: beside the mark, and with as much room as there is
        const name = s.name;
        const length = lengthSaid(s.secs);
        const ex = (m.len / 2) * c + (m.th / 2) * n;
        const bold = wide(name, f(19 * k, s.mine ? 500 : 400));
        const Aw = bold + 5 + wide(length, f(17 * k));
        let X0 = m.x + ex + 12 * k * n + 12 * (1 - n);
        let y = m.y;
        let q = 1;
        let clk = part(u, 0.55, 1);
        const A: [number, number, number] = [0, m.two ? -8.6 * k : 0, 1];
        const B: [number, number] = [0, 10.9 * k];
        const end = Math.min(24, s.h + (slot.b - slot.a) / (44 * k));
        if (form === 3 && u < 1) {
          q = Math.min(even, Math.max(0.1, (edge - X0) / Aw));
          if (q < 0.36) q = 0;
          clk = q;
        } else if (form === 1 && (s.h + end) / 2 > 12 && u < 1) {
          const Bw = m.two ? (s.rating ? s.rating * 12 * k + 6 : 0) + wide(s.notes ?? '', f(15 * k)) : 0;
          const left = m.x - ex - 12 - G;
          const bw = Math.min(left, Math.max(Aw, Bw));
          X0 = lerp(m.x - ex - 12 - bw, X0, u);
          y = m.y - lift * part(u, 0, 0.1);
          A[0] = (bw - Math.min(bw, Aw)) * (1 - u);
          B[0] = (bw - Math.min(bw, Bw)) * (1 - u);
          m.cap = lerp(bw, edge - X0, u);
        } else if (form === 2 && u < 1) {
          X0 = lerp(G, X0, u);
          y = m.y + (i ? 40.3 : 20.8) * k * (1 - u) + lift * part(u, 0, 0.1);
          A[1] = m.two ? -8.6 * k * part(u, 0, 0.35) : 0;
          A[2] = lerp(0.9, 1, u);
          B[0] = (Aw * lerp(0.9, 1, u) + 8) * (1 - ease(part(u, 0.3, 0.9)));
          B[1] = 10.9 * k * part(u, 0, 0.35);
        }
        if (w < 0.02 && q > 0) {
          const sig = [name, length, s.rating ?? '', s.notes ?? ''].join('\u0000');
          const lab = this.#word(`L${s.id}`, `lab${s.mine ? '' : ' o'}`, sig, (into) => {
            const b = el('b');
            b.append(el('span', null, name), timeEl('em', '', length));
            into.append(b);
            if (m.two) {
              const small = el('small');
              if (s.rating) {
                const st = el('i', 'st');
                st.innerHTML = ICONS.rating.repeat(s.rating);
                small.append(st);
              }
              small.append(el('span', null, s.notes ?? ''));
              into.append(small);
            }
          });
          this.#put(lab, X0, y, q, 'free');
          const most = form === 1 && m.cap && u < 1 ? m.cap : edge - X0;
          const [p1, p2] = lab.children as unknown as HTMLElement[];
          if (p1) {
            p1.style.transform = `translate(${A[0]}px,${A[1]}px) translateY(-50%) scale(${A[2]})`;
            p1.style.maxWidth = form === 3 && u < 1 ? '' : `${Math.max(40, (most - A[0]) / A[2])}px`;
          }
          if (p2) {
            p2.style.transform = `translate(${B[0]}px,${B[1]}px) translateY(-50%)`;
            p2.style.maxWidth = `${Math.max(0, (most - B[0]) / (form === 3 && u < 1 ? q : 1))}px`;
          }
        }
        const clockY = w ? m.ya + ((slot.b - slot.a) / 2) * (1 - w) : m.y;
        if (clk > 0.36) this.#text(`C${s.id}`, 'clk', clockSaid(s.h), m.x - ex - 8 * k, clockY, clk, 'right');
        if (w > 0) {
          const qe = part(w, 0.4, 1);
          if (qe > 0.36 && m.line) {
            const last = s.h + m.line.span / 3_600_000;
            this.#text(`E${s.id}`, 'clk', clockSaid(last % 24), X - 16 * k, m.yb, qe, 'right');
            // each bell between, stamped where there is room
            let was = m.ya;
            m.line.bells.forEach((bell, j) => {
              const at = lerp(m.ya, m.yb, bell.f);
              if (at - was < 26 * k || m.yb - at < 26 * k) return;
              was = at;
              const said = timeSaid(bell.wall, zones(), s.tz);
              this.#text(`T${s.id}.${j}`, bell.played ? 'clk' : 'clk quiet', said, X - 16 * k, at, qe, 'right');
            });
          }
          const prior = i ? L.slots[i - 1] : undefined;
          if (prior && qe > 0.36) {
            const a = days.sits[prior.i] as Sit;
            const until = Math.max(...a.marks.map((r) => r.h + r.len));
            const gap = Math.round((s.h - until) * 60);
            const said = gap < 0 ? 'Overlapping' : gap ? `${lengthSaid(gap * 60)} later` : 'Straight after';
            this.#text(`G${s.id}`, 'gap', said, X - 2 + 22 * k, m.ya - 27 * k, qe);
          }
          if (w >= 0.02) this.#sheet(p, m, w, X1, Math.min(col - (X1 - cx) - 16, 560), bold);
        } else if (p.still) {
          const b = this.#hit(m, i === 0 ? `${dayName(s.day, today, false)}. ` : '', cx, col);
          b.style.top = `${sc + m.y - slot.row / 2}px`;
          b.style.height = `${slot.row}px`;
        }
      });
      const qh = part(u, 0.82, 1) * (1 - w * 2.5);
      if (qh > 0.36)
        for (const h of [6, 12, 18]) {
          const y = downAt(L, h);
          if (!L.slots.every((m) => Math.abs(m.mid - y) > 26 * k)) continue;
          const s = along(h * dayHours, y);
          const yy = w ? lerp(L.hinge + y - p.R3, downAt(L, h, 'q') - p.R4, w) : x.hinge + s * n;
          this.#text(`H${d}|${h}`, 'hr', clockSaid(h), X - 16 * k + s * c, yy, qh, 'right');
        }
      if (d === days.today && !days.found) {
        const s = along(p.nowH * dayHours, downAt(L, p.nowH));
        const y = w
          ? lerp(L.hinge + downAt(L, p.nowH) - R3, downAt(L, p.nowH, 'q') - R4, w) + base
          : x.hinge + s * n + base;
        now(px + s * c, y);
      }
    }
    g.fillStyle = ink('--theirs');
    g.fill(theirs);
    g.fillStyle = ink('--mine');
    g.fill(mine);
    g.strokeStyle = ink('--mine');
    g.lineWidth = 2;
    for (const b of hollow) {
      g.beginPath();
      g.arc(b.x, b.y, Math.max(1, b.r), 0, 7);
      g.fillStyle = ink('--surface');
      g.fill();
      g.stroke();
    }
    for (const draw of nows) draw();
    this.#tidy(p.still, t);
  }

  #hit(m: Near, prefix: string, left: number, width: number): HTMLElement {
    const key = `B${m.s.id}`;
    const said = prefix + sitLabel(m.s);
    let made = this.#made.get(key);
    if (!made) {
      const li = el('li');
      const b = el('button', 'go');
      b.type = 'button';
      const id = m.s;
      b.addEventListener('click', () => this.#s.open(id));
      li.append(b);
      made = { el: li, turn: 0, off: false, sig: '' };
      this.#made.set(key, made);
      this.#sorted(this.#s.hits, li, m.slot.i);
    }
    const b = made.el.firstElementChild as HTMLButtonElement;
    if (made.sig !== said) {
      b.setAttribute('aria-label', said);
      made.sig = said;
    }
    made.turn = this.#turn;
    if (made.off) {
      made.off = false;
      made.el.style.visibility = '';
    }
    b.style.left = `${left}px`;
    b.style.width = `${width}px`;
    return b;
  }

  /** What is written of a session, beside its line. On the way its words are the row's own, moved and made
   * larger: they ride with the name; the note goes first, then the stars, and the length slips into the room. */
  #sheet(p: Shot, m: Near, w: number, X1: number, width: number, nameW: number): void {
    const { s, slot } = m;
    const key = `P${s.id}`;
    const { k } = p;
    const sig = JSON.stringify([s.s, s.also, s.secs]);
    let made = this.#made.get(key);
    // never made again under the typing
    if (made && made.sig !== sig && !made.el.contains(document.activeElement)) {
      made.el.remove();
      made = undefined;
    }
    if (!made) {
      const node = this.#s.page(s);
      made = { el: node, turn: 0, off: false, sig };
      this.#made.set(key, made);
      this.#sorted(this.#s.pages, node, slot.i);
    }
    const node = made.el;
    node.dataset['i'] = String(slot.i);
    made.turn = this.#turn;
    if (made.off) {
      made.off = false;
      node.style.visibility = '';
    }
    if (node.style.width !== `${width}px`) {
      node.style.width = `${width}px`;
      this.#parts.delete(node);
    }
    const kids = [...node.children] as HTMLElement[];
    let at = this.#parts.get(node);
    if (!at || at.length !== kids.length) {
      for (const c of kids) c.style.transform = c.style.clipPath = c.style.color = '';
      at = kids.map((c) => ({ x: c.offsetLeft, y: c.offsetTop, h: c.offsetHeight }));
      this.#parts.set(node, at);
    }
    const e = ease(w);
    const a = m.y + (m.two ? -8.6 * k : 0);
    const b = m.y + 10.9 * k;
    const end = (at[0]?.h ?? 0) / 2;
    const name = lerp(a, m.ya + 2 * k, w);
    const top = name - end;
    node.style.transform = `translate(${X1}px,${top + this.#base}px)`;
    const r = s.rating ?? 0;
    const late = part(w, 0.45, 1);
    const pop = late < 0.36 ? 0 : late;
    kids.forEach((c, i) => {
      const kid = at?.[i];
      if (!kid) return;
      if (w === 1) {
        c.style.transform = c.style.clipPath = c.style.color = '';
        return;
      }
      const rel = (from: number, v: number): number => end + lerp(from - a, kid.y - end, v);
      const put = (x: number, cy: number, q: number, vx: number, v: number): void => {
        c.style.transform = `translate(${lerp(x, kid.x, vx) - kid.x}px,${rel(cy, v) - kid.y}px) scale(${lerp(q, 1, e)})`;
      };
      if (!i) {
        const q = lerp(19 / 27, 1, e);
        c.style.transform = `translate(0,${end - (kid.h * q) / 2}px) scale(${q})`;
      } else if (c.classList.contains('tlen'))
        put(
          nameW * lerp(1, 27 / 19, e) + 5,
          a + 0.6 * k - (kid.h * 17) / 72,
          17 / 36,
          ease(part(e, 0.72, 1)),
          part(e, 0.45, 0.95),
        );
      else if (c.classList.contains('srating')) put(0, b - kid.h / 2, 1, e, part(e, 0.18, 0.65));
      else if (c.tagName === 'TEXTAREA' && s.notes) {
        const q = 15 / 17;
        const lh = 23 * k;
        put(r ? r * 12 * k + 6 : 0, b - (9 + lh / 2) * q, q, part(e, 0.12, 1), part(e, 0, 0.5));
        c.style.color = `color-mix(in srgb,var(--ink) ${e * 100}%,var(--muted))`;
        c.style.clipPath = `inset(${9 * (1 - e)}px 0 ${Math.max(0, kid.h - 9 - lh) * (1 - e)}px 0)`;
      } else c.style.transform = `translate(0,${(end - kid.y) * (1 - e)}px) scale(${pop})`;
    });
    node.querySelectorAll<HTMLElement>('.srating button').forEach((star, i) => {
      const has = i < r;
      star.style.transform =
        w === 1
          ? ''
          : `translateX(${has ? (i * 12 * k + 6 * k - 22 - i * 44) * (1 - e) : 0}px) scale(${has ? lerp((12 * k) / 26, 1, e) : pop})`;
    });
  }

  /** What was not drawn this time: at rest taken away, moving only hidden (it is soon wanted again). */
  #tidy(rest: boolean, t: number): void {
    this.#s.hits.style.visibility = rest && t === 3 ? '' : 'hidden';
    this.#s.pages.inert = !(rest && t === 4);
    const held = this.#s.held();
    for (const [key, m] of this.#made) {
      if (m.turn === this.#turn) continue;
      const kept = m.el.contains(document.activeElement) || held.some((x) => x instanceof Node && m.el.contains(x));
      if (rest && !kept) {
        m.el.remove();
        this.#made.delete(key);
      } else if (!m.off) {
        m.off = true;
        m.el.style.visibility = 'hidden';
      }
    }
  }
}

/** Days with nothing in them, named as one line. */
function runName(a: number, b: number, today: number): string {
  if (a === b) return dayName(a, today, true);
  const [x, y] = [new Date(a * DAY), new Date(b * DAY)];
  const year = x.getUTCFullYear() !== y.getUTCFullYear();
  const at = (d: Date): string =>
    `${(MONTHS[d.getUTCMonth()] ?? '').slice(0, 3)} ${d.getUTCDate()}${year ? ` ${d.getUTCFullYear()}` : ''}`;
  return x.getUTCMonth() === y.getUTCMonth() && !year
    ? `${dayName(a, today, true)} to ${dayName(b, today, true)}`
    : `${at(x)} to ${at(y)}`;
}
