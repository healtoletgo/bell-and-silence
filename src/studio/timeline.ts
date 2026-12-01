// Time's line: time itself, proportional and without end (DESIGN.md, "Time"). A position on it is
// a moment, not an order: so it is its own renderer, beside the score's, drawn in the score's ink.
// Midnight is a tick with the day's name; Now is a mark, the line solid before it and faint after
// (the potential); a session is a dot where it began and a stroke as long as it played, solid (it
// happened), its name and time beside it.
import { el, timeEl } from '../dom.ts';
import * as K from '../score/index.ts';
import * as T from '../time/session.ts';
import { INK } from './notation.ts';

const SVG = 'http://www.w3.org/2000/svg';
const DAY_MS = 86_400_000;

export interface Line {
  box: HTMLElement;
  scroller: HTMLElement;
  sessions: readonly T.Session[];
  now: number;
  /** the session selected, by id */
  sel: string | null;
  /** across (landscape's way) or down */
  across: boolean;
  /** how long a day is along the line, in pixels: the scale (a day, a week... are other numbers) */
  dayPx: number;
  pick: (s: T.Session) => void;
}

/** Midnight before a moment, in this place's time. */
const midnight = (ms: number): number => {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};
/** A day as a person says it: Today, Yesterday, else its weekday and date. */
export function daySaid(ms: number, now: number): string {
  const m = midnight(ms);
  if (m === midnight(now)) return 'Today';
  if (m === midnight(midnight(now) - 1)) return 'Yesterday';
  const d = new Date(ms);
  return `${d.toLocaleDateString(undefined, { weekday: 'short' })} ${K.fmtDate(d, new Date(now).getFullYear())}`;
}

/** Draw the line; returns where Now is along it (pixels from its start). */
export function drawTimeline(v: Line): number {
  const { box, across, dayPx } = v;
  box.textContent = '';
  // from the day before the first session to the day after Now
  const first = Math.min(v.now, ...v.sessions.map(T.startedAt));
  const start = midnight(first) - DAY_MS;
  const end = midnight(v.now) + 2 * DAY_MS;
  const at = (ms: number): number => ((ms - start) / DAY_MS) * dayPx;
  const length = at(end);
  // across: the line through the middle; down: room on its left for the days' names
  const cross = across ? Math.max(120, v.scroller.clientHeight * 0.38) : Math.max(110, v.scroller.clientWidth * 0.32);
  const P = (m: number, c: number): { x: number; y: number } => (across ? { x: m, y: c } : { x: c, y: m });
  box.style.position = 'relative';
  box.style.width = `${across ? length : v.scroller.clientWidth}px`;
  box.style.height = `${across ? v.scroller.clientHeight : length}px`;
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('class', 'ink');
  svg.setAttribute('width', box.style.width);
  svg.setAttribute('height', box.style.height);
  svg.setAttribute('aria-hidden', 'true');
  box.appendChild(svg);
  const stroke = (m1: number, m2: number, c: number, width: number, colour: string, opacity = 1): void => {
    const a = P(m1, c);
    const b = P(m2, c);
    const l = document.createElementNS(SVG, 'line');
    l.setAttribute('x1', String(a.x));
    l.setAttribute('y1', String(a.y));
    l.setAttribute('x2', String(b.x));
    l.setAttribute('y2', String(b.y));
    l.setAttribute('stroke-width', String(width));
    l.setAttribute('stroke-linecap', 'round');
    l.style.stroke = colour;
    l.style.opacity = String(opacity);
    svg.appendChild(l);
  };
  /** A mark across the line at m, `len` long. */
  const tick = (m: number, len: number, colour: string, width = 1.5): void => {
    const a = P(m, cross - len / 2);
    const b = P(m, cross + len / 2);
    const l = document.createElementNS(SVG, 'line');
    l.setAttribute('x1', String(a.x));
    l.setAttribute('y1', String(a.y));
    l.setAttribute('x2', String(b.x));
    l.setAttribute('y2', String(b.y));
    l.setAttribute('stroke-width', String(width));
    l.style.stroke = colour;
    svg.appendChild(l);
  };
  const place = (n: HTMLElement, m: number, c: number, anchor: string): void => {
    const p = P(m, c);
    n.style.left = `${p.x}px`;
    n.style.top = `${p.y}px`;
    n.style.transform = anchor;
    box.appendChild(n);
  };
  const nowAt = at(v.now);
  // the line: what has been, in ink; what is still to come, faint (potential, never disabled)
  stroke(0, nowAt, cross, 2, INK);
  stroke(nowAt, length, cross, 2, INK, 0.35);
  // midnights: a tick, and the day that begins there named on the time side
  for (let d = start; d < end; d += DAY_MS) {
    const m = at(midnight(d + DAY_MS / 2));
    tick(m, 14, INK);
    place(
      el('div', 'tday', daySaid(d + DAY_MS / 2, v.now)),
      m,
      cross - (across ? 22 : 14),
      // across: above the line, just after its tick; down: left of the line, just under its tick
      across ? 'translate(6px, -100%)' : 'translate(-100%, 4px)',
    );
  }
  // Now: a mark of its own
  tick(nowAt, 26, 'var(--select)', 2.5);
  place(el('div', 'tnow', 'Now'), nowAt, cross - 26, across ? 'translate(-50%, -100%)' : 'translate(-100%, -50%)');
  // none yet: what the line is for, said beside Now, where the first will be
  if (!v.sessions.length)
    place(
      el('div', 'tempty', 'Each practice you play will be here.'),
      nowAt,
      cross + 18,
      across ? 'translate(-50%, 0)' : 'translate(0, -50%)',
    );
  // sessions, earliest first: each label in the first lane where it clears the one before it there
  const lanes: number[] = [];
  const LABEL = across ? 150 : 52;
  for (const s of [...v.sessions].sort((a, b) => T.startedAt(a) - T.startedAt(b))) {
    const m = at(T.startedAt(s));
    const len = Math.max(0, (T.timePlayed(s) * 1000 * dayPx) / DAY_MS);
    const sel = s.id === v.sel;
    // what played, along the line, and a dot where it began
    if (len > 1) stroke(m, m + len, cross, 7, sel ? 'var(--select)' : INK);
    const dot = document.createElementNS(SVG, 'circle');
    const c = P(m, cross);
    dot.setAttribute('cx', String(c.x));
    dot.setAttribute('cy', String(c.y));
    dot.setAttribute('r', sel ? '7' : '5.5');
    dot.setAttribute('class', `tdot solid${sel ? ' sel' : ''}`);
    svg.appendChild(dot);
    let lane = lanes.findIndex((free) => free <= m);
    if (lane < 0) lane = lanes.length;
    lanes[lane] = m + LABEL;
    const b = el('button', `tsession${sel ? ' sel' : ''}`) as HTMLButtonElement;
    b.type = 'button';
    b.append(el('span', 'tname', s.name), timeEl('span', 'ttime', K.fmtCivil(new Date(T.startedAt(s)))));
    b.setAttribute(
      'aria-label',
      `${s.name}, ${daySaid(T.startedAt(s), v.now)}, ${K.fmtCivil(new Date(T.startedAt(s)))}`,
    );
    b.addEventListener('click', () => v.pick(s));
    // on the descriptive side: below the line across, right of it down; each lane further out
    place(b, m, cross + 18 + lane * (across ? 46 : 0), across ? 'translate(-12px, 0)' : 'translate(0, -50%)');
    if (!across && lane) b.style.marginLeft = `${lane * 130}px`;
  }
  return nowAt;
}
