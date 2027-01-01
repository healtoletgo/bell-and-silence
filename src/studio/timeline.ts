// Time's line: time itself, proportional and without end (DESIGN.md, "Time"). A position on it is
// a moment, not an order: so it is its own renderer, beside the score's, drawn in the score's ink.
// The line is a ruler: hours, every few named, midnight a longer tick with the date; Now a mark of
// its own, the line solid before it and faint after (the potential). A session is what it played:
// each stretch a thicker stroke along the line from when it began, as long as it played (never
// shorter than a few pixels). Yours overlapping in time go on tracks beside the line; another app's is a
// thin, quiet stroke always beside it, so yours are told from theirs without a tap. Sessions too close to label apart share one label, which names them together.
import { el, timeEl } from '../dom.ts';
import { ICONS } from '../icons.ts';
import * as K from '../score/index.ts';
import { firstFrom, type Mark, planOf, THEIRS, YOURS } from '../time/line.ts';
import { covered, isOther, nameOf, type OnLine, spans, startedAt } from '../time/other.ts';
import * as T from '../time/session.ts';
import { INK } from './notation.ts';

const SVG = 'http://www.w3.org/2000/svg';
const DAY_MS = 86_400_000;

export interface Line {
  box: HTMLElement;
  scroller: HTMLElement;
  sessions: readonly OnLine[];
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
  /** zoomed in (down): each session has its own label, one below another where they began together, and its start
   * said on the time side, at its mark */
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
/** Sessions said together: the name they share, if they do; how many; and how long they played. */
export function groupSaid(g: readonly OnLine[]): { name: string; count: string; played: string } {
  const first = g[0] ? nameOf(g[0]) : '';
  const name = g.every((s) => nameOf(s) === first) ? first : '';
  return {
    name,
    count: g.length > 1 ? `${g.length} sessions` : '',
    // the time covered: what overlaps (theirs beside ours) counts once
    played: K.fmtSeconds(covered(g.flatMap(spans))),
  };
}

/** When sessions were, as a person says it: Today, 11:38am; a group, from its first to its last end. */
export function whenSaid(g: readonly OnLine[], now: number): string {
  const from = Math.min(...g.map(startedAt));
  const day = `${daySaid(from, now)}, ${K.fmtCivil(new Date(from))}`;
  if (g.length < 2) return day;
  const to = Math.max(...g.flatMap((x) => spans(x).map((y) => y.to)));
  const toDay = daySaid(to, now);
  return `${day} to ${toDay === daySaid(from, now) ? '' : `${toDay}, `}${K.fmtCivil(new Date(to))}`;
}

/** How far Now's word stands from the line, on the time side. */
export const NOW_GAP = 26;
/** A label's own room down the line, where labels stand one below another. */
export const LABEL = 56;

export interface Drawn {
  /** where Now is along the line (pixels from its start) */
  nowAt: number;
  /** the label of a session, by its id: its sessions, as grouped here (null: it is not on the line) */
  groupOf(id: string): OnLine[] | null;
  /** where a session begins along the line, drawn yet or not */
  placeOf(id: string): number | null;
  /** how far along the line its last label stands (zoomed in, they may run past the line) */
  reach: number;
  /** Draw the days near what the scroller shows now, and take away those far from it: after each
   * scroll. Years of days drawn at once are more than a phone can hold. */
  show(): void;
}
/** Draw the line, as much of it as shows (Drawn.show draws the rest as it is reached; a `window` is drawn whole). */
export function drawTimeline(v: Line): Drawn {
  const { box, across, dayPx } = v;
  box.textContent = '';
  const ROOM = across ? 120 : 60;
  const plan = planOf(v.sessions, v.times ? 0 : (ROOM / dayPx) * DAY_MS);
  // from the day before the first session to the day after Now
  const start = v.window?.from ?? midnight(Math.min(v.now, plan.marks[0]?.from ?? v.now)) - DAY_MS;
  const end = v.window?.to ?? midnight(v.now) + 2 * DAY_MS;
  const at = (ms: number): number => ((ms - start) / DAY_MS) * dayPx;
  const length = at(end);
  // across: the line through the middle; down: room on its left for the ruler's words
  const cross = across ? Math.max(120, v.scroller.clientHeight * 0.38) : Math.max(110, v.scroller.clientWidth * 0.32);
  const P = (m: number, c: number): { x: number; y: number } => (across ? { x: m, y: c } : { x: c, y: m });
  box.style.position = 'relative';
  box.style.width = `${across ? length : v.scroller.clientWidth}px`;
  box.style.height = `${across ? v.scroller.clientHeight : length}px`;
  const put = (into: HTMLElement, n: HTMLElement, m: number, c: number, anchor: string): void => {
    const p = P(m, c);
    n.style.left = `${p.x}px`;
    n.style.top = `${p.y}px`;
    n.style.transform = anchor;
    into.appendChild(n);
  };
  /** A plain bar: from m1 to m2 along the line, from c1 to c2 across it. */
  const bar = (m1: number, m2: number, c1: number, c2: number, colour: string, opacity = 1): void => {
    const n = el('div', 'tbar');
    const a = P(m1, c1);
    const b = P(m2, c2);
    Object.assign(n.style, {
      left: `${a.x}px`,
      top: `${a.y}px`,
      width: `${b.x - a.x}px`,
      height: `${b.y - a.y}px`,
      background: colour,
      opacity: String(opacity),
    });
    n.setAttribute('aria-hidden', 'true');
    box.appendChild(n);
  };
  const nowAt = at(v.now);
  const nowOn = Math.min(Math.max(nowAt, 0), length);
  // the line: what has been, in ink; what is still to come, faint (potential, never disabled)
  bar(0, nowOn, cross - 1, cross + 1, INK);
  if (nowOn < length) bar(nowOn, length, cross - 1, cross + 1, INK, 0.35);
  // Now: a mark of its own, where it is on this stretch of the line
  if (nowAt >= 0 && nowAt <= length) {
    bar(nowAt - 1.25, nowAt + 1.25, cross - 13, cross + 13, 'var(--select)');
    put(
      box,
      el('div', 'tnow', 'Now'),
      nowAt,
      cross - NOW_GAP,
      across ? 'translate(-50%, -100%)' : 'translate(-100%, -50%)',
    );
  }

  // the ruler, on the time side: midnight longest, named by its date; then the finest step of the
  // clock that leaves room for its words at this scale, named (6am, 11:40am); between them the
  // finest step that leaves room for a tick. One rule at every scale: zoomed in, minutes are named
  const startsAt = v.times ? plan.marks.map((x) => at(x.from)) : [];
  const minPx = dayPx / 1440;
  const STEPS = [1, 5, 10, 15, 30, 60, 180, 360, 720];
  const named = STEPS.find((n) => n * minPx >= (across ? 110 : 70)) ?? 1440;
  const minor = [...STEPS].reverse().find((n) => n < named && named % n === 0 && n * minPx >= 8) ?? named;
  // Now's own word has the place beside it: a ruler word that close gives way (down: its height; across: its width)
  const nearNow = (m: number): boolean => nowAt >= 0 && Math.abs(m - nowAt) < (across ? 56 : 20);

  const selected = new Set((plan.groups.find((g) => g.some((x) => x.s.id === v.selHead)) ?? []).map((x) => x.s.id));
  const out = cross + 18 + plan.widest;

  // each label where its first session began; zoomed in, clear of the one before it, and the start of a
  // session too near the last said is said with its name
  let reach = Number.NEGATIVE_INFINITY;
  let saidAt = Number.NEGATIVE_INFINITY;
  const heads = plan.groups.map((g) => {
    const from = g[0]?.from ?? 0;
    const m = at(from);
    reach = v.times ? Math.max(m, reach + LABEL) : m;
    const beside = m - saidAt >= 20;
    if (beside) saidAt = m;
    return { from, g, m: reach, beside };
  });

  /** One day of the line: its ruler, and the sessions and labels that begin in it. */
  const drawDay = (day: number): HTMLElement => {
    const into = el('div', 'tdaypart');
    const next = midnight(day + DAY_MS + DAY_MS / 2);
    const from = Math.max(day, start);
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('class', 'ink');
    svg.setAttribute('aria-hidden', 'true');
    // its own small drawing, where its day begins: one as long as the line is too large to paint
    const origin = at(from);
    const corner = P(origin, 0);
    const size = P(Math.max(1, at(Math.min(next, end)) - origin), cross + 1);
    svg.setAttribute('width', String(size.x));
    svg.setAttribute('height', String(size.y));
    Object.assign(svg.style, { inset: 'auto', left: `${corner.x}px`, top: `${corner.y}px` });
    into.appendChild(svg);
    const segment = (m1: number, c1: number, m2: number, c2: number, width: number, colour: string, round = false) => {
      const a = P(m1 - origin, c1);
      const b = P(m2 - origin, c2);
      const l = document.createElementNS(SVG, 'line');
      l.setAttribute('x1', String(a.x));
      l.setAttribute('y1', String(a.y));
      l.setAttribute('x2', String(b.x));
      l.setAttribute('y2', String(b.y));
      l.setAttribute('stroke-width', String(width));
      if (round) l.setAttribute('stroke-linecap', 'round');
      l.style.stroke = colour;
      svg.appendChild(l);
    };
    /** A mark across the line at m, `len` long, all on the time side but for its crossing. */
    const tick = (m: number, len: number, width: number): void => segment(m, cross - len + 3, m, cross + 3, width, INK);
    const side = cross - (across ? 20 : 12);
    const word = (text: string, m: number, cls: string): void =>
      put(
        into,
        el('div', cls, text),
        m,
        side,
        // across: above the line, centred on its tick (a date starts at it); down: left of the line
        across ? (cls === 'tday' ? 'translate(4px, -100%)' : 'translate(-50%, -100%)') : 'translate(-100%, -50%)',
      );
    // a stretch of the line that begins after a midnight names its date where it begins, so the
    // date is on the line however far it is zoomed
    if (v.window && day < start && at(next) > 40)
      put(
        into,
        el('div', 'tday', dateSaid(start, v.now)),
        0,
        side,
        across ? 'translate(4px, -100%)' : 'translate(-100%, 0)',
      );
    if (day >= start) {
      tick(at(day), 16, 1.5);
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
        tick(m, 9, 1.25);
        // a session's own time there says more: the ruler's gives way to it
        if (!startsAt.some((x) => Math.abs(x - m) < (across ? 70 : 34)) && !nearNow(m)) word(K.fmtCivil(t), m, 'thour');
      } else tick(m, 5, 1);
    }
    // the marks: each stretch a thicker stroke, as long as it played, never too short to see
    for (let i = firstFrom(plan.marks, from); i < plan.marks.length; i++) {
      const k = plan.marks[i];
      if (!k || k.from >= next) break;
      const c = cross + k.off;
      for (const x of k.spans) {
        const m = at(x.from);
        segment(
          m,
          c,
          Math.max(m + 3, at(x.to)),
          c,
          isOther(k.s) ? THEIRS : YOURS,
          selected.has(k.s.id) ? 'var(--select)' : isOther(k.s) ? 'var(--muted)' : 'var(--played)',
          true,
        );
      }
    }
    for (let i = firstFrom(heads, from); i < heads.length; i++) {
      const h = heads[i];
      if (!h || h.from >= next) break;
      // zoomed in, each its own time, where it began, in the ruler's place
      if (v.times && h.beside)
        put(
          into,
          timeEl('div', 'tstart', K.fmtCivil(new Date(h.from))),
          at(h.from),
          side,
          across ? 'translate(-50%, -100%)' : 'translate(-100%, -50%)',
        );
      drawLabel(into, h.g, h.m, v.times === true && !h.beside);
    }
    return into;
  };
  const drawLabel = (into: HTMLElement, marks: readonly Mark[], m: number, sayStart: boolean): void => {
    const g = marks.map((x) => x.s);
    const head = g[0];
    if (!head) return;
    const said = groupSaid(g);
    const isSel = selected.has(head.id);
    const b = el('button', `tsession${isSel ? ' sel' : ''}`) as HTMLButtonElement;
    b.type = 'button';
    // the name in name type when they share one; the count and the time played in time type
    // (Sit / 20s; Sit / 12 sessions 6m; 5 sessions / 14m)
    const second = el('span', 'ttime');
    if (sayStart) second.append(`${K.fmtCivil(new Date(startedAt(head)))}, `);
    if (said.name && said.count) second.append(`${said.count} `);
    second.appendChild(timeEl('span', 'tplayed', said.played));
    // a session's rating, as that many stars, filled (a group has none: a rating is one session's)
    const rating = g.length === 1 && !isOther(head) ? head.rating : undefined;
    if (rating) {
      const stars = el('span', 'trating');
      stars.innerHTML = ICONS.rating.repeat(rating);
      second.appendChild(stars);
    }
    b.append(el('span', 'tname', said.name || said.count), second);
    // what the marks show by their place: whose it is
    const theirs = g.filter(isOther).length;
    const from = theirs === 1 ? 'from another app' : 'from other apps';
    const whose = !theirs ? '' : theirs === g.length ? `, ${from}` : `, ${theirs} ${from}`;
    b.setAttribute(
      'aria-label',
      `${said.count ? `${said.count}${said.name ? ` of ${said.name}` : ''}` : said.name}, ${said.played}${rating ? `, ${rating} of ${T.RATING_MAX}` : ''}, ${whenSaid(g, v.now)}${whose}`,
    );
    b.dataset['head'] = head.id;
    b.addEventListener('click', () => v.pick(head.id));
    // on the descriptive side, past the tracks: below the line across, right of it down
    put(into, b, m, out, across ? 'translate(-12px, 0)' : 'translate(0, -50%)');
    // its marks are it too: the stretch of line they cover (across its own tracks, a finger wide at
    // least) is pressed and hovered as its label is, and hovering either shows both
    const m1 = Math.min(...marks.flatMap((x) => x.spans.map((y) => at(y.from))));
    const m2 = Math.max(...marks.flatMap((x) => x.spans.map((y) => at(y.to))), m1 + 3);
    const grow = Math.max(0, (28 - (m2 - m1)) / 2);
    const lo = P(m1 - grow - 4, cross - 14);
    const hi = P(m2 + grow + 4, cross + 14 + Math.max(...marks.map((x) => x.off)));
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
    into.appendChild(hit);
  };

  /** The days drawn now, by their midnight. */
  const drawn = new Map<number, HTMLElement>();
  const show = (): void => {
    let from = start;
    let to = end;
    if (!v.window) {
      const c = v.scroller;
      const pos = across ? c.scrollLeft : c.scrollTop;
      // two screens either way: a flick's next frames are drawn before they come
      const view = Math.max(across ? c.clientWidth : c.clientHeight, 400);
      from = Math.max(start, start + ((pos - 2 * view) / dayPx) * DAY_MS);
      to = Math.min(end, start + ((pos + 3 * view) / dayPx) * DAY_MS);
    }
    const want = new Set<number>();
    for (let day = midnight(from); day < to; day = midnight(day + DAY_MS + DAY_MS / 2)) want.add(day);
    // and the day of any session begun before and still going on here: its mark is drawn from its start
    for (let i = firstFrom(plan.marks, from - plan.longest); i < plan.marks.length; i++) {
      const k = plan.marks[i];
      if (!k || k.from >= from) break;
      if (k.to > from) want.add(midnight(k.from));
    }
    for (const [day, part] of drawn)
      if (!want.has(day)) {
        part.remove();
        drawn.delete(day);
      }
    for (const day of want)
      if (!drawn.has(day)) {
        const part = drawDay(day);
        drawn.set(day, part);
        // in the order of time, so a keyboard and a screen reader go along the line
        const after = [...drawn.keys()].filter((d) => d > day).sort((a, b) => a - b)[0];
        box.insertBefore(part, after === undefined ? null : (drawn.get(after) ?? null));
      }
  };
  show();
  return {
    nowAt,
    reach,
    groupOf: (id) => plan.groups.find((g) => g.some((x) => x.s.id === id))?.map((x) => x.s) ?? null,
    placeOf: (id) => {
      const k = plan.marks.find((x) => x.s.id === id);
      return k ? at(k.from) : null;
    },
    show,
  };
}
