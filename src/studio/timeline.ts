// Time's line: time itself, proportional and without end (DESIGN.md, "Time"). A position on it is
// a moment, not an order: so it is its own renderer, beside the score's, drawn in the score's ink.
// The line is a ruler: hours, every few named, midnight a longer tick with the date; Now a mark of
// its own, the line solid before it and faint after (the potential). A session is what it played:
// each stretch a thicker stroke along the line from when it began, as long as it played (never
// shorter than a few pixels). Sessions overlapping in time go on tracks beside the line; sessions
// too close to label apart share one label, which names them together.
import { el, timeEl } from '../dom.ts';
import { ICONS } from '../icons.ts';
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
  /** the label selected, by one of its sessions' ids: its group is taken from this drawing */
  selHead: string | null;
  /** across (landscape's way) or down */
  across: boolean;
  /** how long a day is along the line, in pixels: the scale (a day, a week... are other numbers) */
  dayPx: number;
  /** only this stretch of time (a group's, zoomed in its sheet); else from the day before the first
   * session to the day after Now */
  window?: { from: number; to: number };
  /** each session's start said on the time side, at its mark (zoomed in, where it can be read) */
  times?: boolean;
  /** a label picked, by its first session's id */
  pick: (head: string) => void;
}

/** Midnight before a moment, in this place's time. */
const midnight = (ms: number): number => {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};
/** A date as the line says it: its weekday and date (Mon Nov 30). */
export function dateSaid(ms: number, now: number): string {
  const d = new Date(ms);
  return `${d.toLocaleDateString(undefined, { weekday: 'short' })} ${K.fmtDate(d, new Date(now).getFullYear())}`;
}
/** A day as a person says it: Today, Yesterday, else its date. */
export function daySaid(ms: number, now: number): string {
  const m = midnight(ms);
  if (m === midnight(now)) return 'Today';
  if (m === midnight(midnight(now) - 1)) return 'Yesterday';
  return dateSaid(ms, now);
}
/** What a session played, on the wall: each stretch from its wall instant, as long as it played. */
export const spans = (s: T.Session): { from: number; to: number }[] =>
  s.stretches.map((x) => ({ from: x.wall, to: x.wall + Math.max(0, x.to - x.at) * 1000 }));
/** Sessions said together: the name they share, if they do; how many; and how long they played. */
export function groupSaid(g: readonly T.Session[]): { name: string; count: string; played: string } {
  const name = g.every((s) => s.name === g[0]?.name) ? (g[0]?.name ?? '') : '';
  return {
    name,
    count: g.length > 1 ? `${g.length} sessions` : '',
    played: K.fmtSeconds(g.reduce((a, s) => a + T.timePlayed(s), 0)),
  };
}

/** When sessions were, as a person says it: Today, 11:38am; a group, from its first to its last end. */
export function whenSaid(g: readonly T.Session[], now: number): string {
  const from = Math.min(...g.map(T.startedAt));
  const day = `${daySaid(from, now)}, ${K.fmtCivil(new Date(from))}`;
  if (g.length < 2) return day;
  const to = Math.max(...g.flatMap((x) => spans(x).map((y) => y.to)));
  const toDay = daySaid(to, now);
  return `${day} to ${toDay === daySaid(from, now) ? '' : `${toDay}, `}${K.fmtCivil(new Date(to))}`;
}

/** How far Now's word stands from the line, on the time side. */
export const NOW_GAP = 26;
/** Draw the line; returns where Now is along it (pixels from its start), and its labels' groups. */
export function drawTimeline(v: Line): { nowAt: number; groups: T.Session[][] } {
  const { box, across, dayPx } = v;
  box.textContent = '';
  // from the day before the first session to the day after Now
  const first = Math.min(v.now, ...v.sessions.map(T.startedAt));
  const start = v.window?.from ?? midnight(first) - DAY_MS;
  const end = v.window?.to ?? midnight(v.now) + 2 * DAY_MS;
  const at = (ms: number): number => ((ms - start) / DAY_MS) * dayPx;
  const length = at(end);
  // across: the line through the middle; down: room on its left for the ruler's words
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
  const segment = (a: { x: number; y: number }, b: { x: number; y: number }, width: number, colour: string) => {
    const l = document.createElementNS(SVG, 'line');
    l.setAttribute('x1', String(a.x));
    l.setAttribute('y1', String(a.y));
    l.setAttribute('x2', String(b.x));
    l.setAttribute('y2', String(b.y));
    l.setAttribute('stroke-width', String(width));
    l.style.stroke = colour;
    svg.appendChild(l);
    return l;
  };
  /** Along the line, at `c` across it. */
  const stroke = (m1: number, m2: number, c: number, width: number, colour: string, opacity = 1): void => {
    const l = segment(P(m1, c), P(m2, c), width, colour);
    l.setAttribute('stroke-linecap', 'round');
    l.style.opacity = String(opacity);
  };
  /** A mark across the line at m, `len` long, all on the time side but for its crossing. */
  const tick = (m: number, len: number, colour: string, width = 1.5): void => {
    segment(P(m, cross - len + 3), P(m, cross + 3), width, colour);
  };
  const place = (n: HTMLElement, m: number, c: number, anchor: string): void => {
    const p = P(m, c);
    n.style.left = `${p.x}px`;
    n.style.top = `${p.y}px`;
    n.style.transform = anchor;
    box.appendChild(n);
  };
  const nowAt = at(v.now);
  const nowOn = Math.min(Math.max(nowAt, 0), length);
  // the line: what has been, in ink; what is still to come, faint (potential, never disabled)
  stroke(0, nowOn, cross, 2, INK);
  if (nowOn < length) stroke(nowOn, length, cross, 2, INK, 0.35);

  // the ruler, on the time side: midnight longest, named by its date; then the finest step of the
  // clock that leaves room for its words at this scale, named (6am, 11:40am); between them the
  // finest step that leaves room for a tick. One rule at every scale: zoomed in, minutes are named
  const startsAt = v.times ? v.sessions.map((x) => at(T.startedAt(x))) : [];
  const minPx = dayPx / 1440;
  const STEPS = [1, 5, 10, 15, 30, 60, 180, 360, 720];
  const named = STEPS.find((n) => n * minPx >= (across ? 110 : 70)) ?? 1440;
  const minor = [...STEPS].reverse().find((n) => n < named && named % n === 0 && n * minPx >= 8) ?? named;
  // Now's own word has the place beside it: a ruler word that close gives way (down: its height; across: its width)
  const nearNow = (m: number): boolean => nowAt >= 0 && Math.abs(m - nowAt) < (across ? 56 : 20);
  const timeWord = (x: T.Session): void => {
    const n = timeEl('div', 'tstart', K.fmtCivil(new Date(T.startedAt(x))));
    place(
      n,
      at(T.startedAt(x)),
      cross - (across ? 20 : 12),
      across ? 'translate(-50%, -100%)' : 'translate(-100%, -50%)',
    );
  };
  const word = (text: string, m: number, cls: string): void =>
    place(
      el('div', cls, text),
      m,
      cross - (across ? 20 : 12),
      // across: above the line, centred on its tick (a date starts at it); down: left of the line
      across ? (cls === 'tday' ? 'translate(4px, -100%)' : 'translate(-50%, -100%)') : 'translate(-100%, -50%)',
    );
  // a stretch of the line that begins after a midnight names its date where it begins, so the
  // date is on the line however far it is zoomed
  if (v.window && at(midnight(start) + DAY_MS) > 40)
    place(
      el('div', 'tday', dateSaid(start, v.now)),
      0,
      cross - (across ? 20 : 12),
      across ? 'translate(4px, -100%)' : 'translate(-100%, 0)',
    );
  for (let day = midnight(start); day < end; day = midnight(day + DAY_MS + DAY_MS / 2)) {
    if (day >= start) {
      tick(at(day), 16, INK);
      word(dateSaid(day, v.now), at(day), 'tday');
    }
    // by the clock, so a day of 23 or 25 hours is drawn as it was
    for (let mm = minor; mm < 1440; mm += minor) {
      const t = new Date(day);
      t.setHours(0, mm);
      const ms = t.getTime();
      if (midnight(ms) !== day || ms < start) continue;
      if (ms > end) break;
      const m = at(ms);
      if (mm % named === 0) {
        tick(m, 9, INK, 1.25);
        // a session's own time there says more: the ruler's gives way to it
        if (!startsAt.some((x) => Math.abs(x - m) < (across ? 70 : 34)) && !nearNow(m)) word(K.fmtCivil(t), m, 'thour');
      } else tick(m, 5, INK, 1);
    }
  }
  // the sessions' own times, where they began, in the ruler's place
  for (const x of v.times ? v.sessions : []) timeWord(x);
  // Now: a mark of its own, where it is on this stretch of the line
  if (nowAt >= 0 && nowAt <= length) {
    segment(P(nowAt, cross - 13), P(nowAt, cross + 13), 2.5, 'var(--select)');
    place(
      el('div', 'tnow', 'Now'),
      nowAt,
      cross - NOW_GAP,
      across ? 'translate(-50%, -100%)' : 'translate(-100%, -50%)',
    );
  }

  // tracks, by overlap in time only: longest first, each on the nearest track where it overlaps
  // nothing; the line is track 0, the others beside it on the descriptive side
  const look = document.documentElement.dataset['look'] ?? 'today';
  const BAR = look === 'today' ? 7 : look === 'line' ? 9 : 14;
  const TRACK = look === 'today' ? 11 : BAR + 4;
  const tracks: { from: number; to: number }[][] = [];
  const trackOf = new Map<string, number>();
  for (const s of [...v.sessions].sort((a, b) => T.timePlayed(b) - T.timePlayed(a))) {
    const mine = spans(s);
    let k = tracks.findIndex((tr) => !tr.some((x) => mine.some((y) => y.from < x.to && x.from < y.to)));
    if (k < 0) k = tracks.push([]) - 1;
    tracks[k]?.push(...mine);
    trackOf.set(s.id, k);
  }
  // labels, by distance only (across every track): a session begins a new label when it begins
  // clear of the last label's room, else it joins it
  const ROOM = across ? 120 : look === 'today' ? 46 : 60;
  const groups: T.Session[][] = [];
  let groupAt = Number.NEGATIVE_INFINITY;
  for (const s of [...v.sessions].sort((a, b) => T.startedAt(a) - T.startedAt(b))) {
    const m = at(T.startedAt(s));
    const g = groups.at(-1);
    if (g && m < groupAt + ROOM) g.push(s);
    else {
      groups.push([s]);
      groupAt = m;
    }
  }
  const selGroup = groups.find((g) => g.some((x) => x.id === v.selHead));
  // the label stays selected while one of its sessions is open in the sheet: that is inside it
  const selected = new Set((selGroup ?? []).map((x) => x.id));
  // the marks: each stretch a thicker stroke, as long as it played, never too short to see
  for (const s of v.sessions) {
    const c = cross + (trackOf.get(s.id) ?? 0) * TRACK;
    const colour = selected.has(s.id) ? 'var(--select)' : INK;
    for (const x of spans(s)) {
      const m = at(x.from);
      stroke(m, Math.max(m + 3, at(x.to)), c, BAR, look === 'today' || selected.has(s.id) ? colour : 'var(--played)');
    }
  }
  const out = cross + 18 + (tracks.length - 1) * TRACK;
  for (const g of groups) {
    const head = g[0];
    if (!head) continue;
    const m = at(T.startedAt(head));
    const said = groupSaid(g);
    const isSel = g === selGroup;
    const b = el('button', `tsession${isSel ? ' sel' : ''}`) as HTMLButtonElement;
    b.type = 'button';
    // the name in name type when they share one; the count and the time played in time type
    // (Sit / 20s; Sit / 12 sessions 6m; 5 sessions / 14m)
    const second = el('span', 'ttime');
    if (said.name && said.count) second.append(`${said.count} `);
    second.appendChild(timeEl('span', 'tplayed', said.played));
    // a session's rating, as that many stars, filled (a group has none: a rating is one session's)
    const rating = g.length === 1 ? head.rating : undefined;
    if (rating) {
      const stars = el('span', 'trating');
      stars.innerHTML = ICONS.rating.repeat(rating);
      second.appendChild(stars);
    }
    b.append(el('span', 'tname', said.name || said.count), second);
    b.setAttribute(
      'aria-label',
      `${said.count ? `${said.count}${said.name ? ` of ${said.name}` : ''}` : said.name}, ${said.played}${rating ? `, ${rating} of ${T.RATING_MAX}` : ''}, ${whenSaid(g, v.now)}`,
    );
    b.dataset['head'] = head.id;
    b.addEventListener('click', () => v.pick(head.id));
    // on the descriptive side, past the tracks: below the line across, right of it down
    place(b, m, out, across ? 'translate(-12px, 0)' : 'translate(0, -50%)');
    // its marks are it too: the stretch of line they cover (across every track, a finger wide at
    // least) is pressed and hovered as its label is, and hovering either shows both
    const m1 = Math.min(...g.flatMap((x) => spans(x).map((y) => at(y.from))));
    const m2 = Math.max(...g.flatMap((x) => spans(x).map((y) => at(y.to))), m1 + 3);
    const grow = Math.max(0, (28 - (m2 - m1)) / 2);
    const lo = P(m1 - grow - 4, cross - 14);
    const hi = P(m2 + grow + 4, cross + 14 + (tracks.length - 1) * TRACK);
    const hit = el('div', `thit${isSel ? ' sel' : ''}`);
    hit.setAttribute('aria-hidden', 'true');
    Object.assign(hit.style, {
      left: `${lo.x}px`,
      top: `${lo.y}px`,
      width: `${hi.x - lo.x}px`,
      height: `${hi.y - lo.y}px`,
    });
    hit.addEventListener('click', () => v.pick(head.id));
    for (const n of [hit, b]) {
      n.addEventListener('pointerenter', () => {
        hit.classList.add('hover');
        b.classList.add('hover');
      });
      n.addEventListener('pointerleave', () => {
        hit.classList.remove('hover');
        b.classList.remove('hover');
      });
    }
    box.appendChild(hit);
  }
  return { nowAt, groups };
}
