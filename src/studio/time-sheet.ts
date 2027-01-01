// The sheet over Time: a day's sessions, and a session's page (DESIGN.md, "Time").
import { builtins } from '../catalog.ts';
import { el, fail, timeEl } from '../dom.ts';
import { ICONS, iconButton } from '../icons.ts';
import type { Item, Layout, Store } from '../score/index.ts';
import * as K from '../score/index.ts';
import type { Sit } from '../time/days.ts';
import { isOther, type OtherSession, startedAt } from '../time/other.ts';
import * as T from '../time/session.ts';
import {
  clockSaid,
  countSaid,
  dayName,
  lengthSaid,
  listSaid,
  sitLabel,
  starsSaid,
  timeSaid,
  totalSaid,
  whenSaid,
} from '../time/words.ts';
import { row } from './catalog.ts';
import { open } from './edit.ts';
import { healthName } from './health.ts';
import { go } from './nav.ts';
import { glyphEl, renderNotation } from './notation.ts';
import { moreMenu, notesField } from './sheet.ts';
import { S } from './store.ts';
import { exportSession } from './transfer.ts';
import { zones } from './zones.ts';

const closeButton = (close: () => void): HTMLButtonElement => iconButton('close', 'Close', close);

/** A day's sessions, each with its time. Returns their buttons, in order. */
export function dayPage(
  sheet: HTMLElement,
  sits: readonly Sit[],
  today: number,
  secs: number,
  o: { open: (s: Sit) => void; close: () => void },
): HTMLButtonElement[] {
  const first = sits[0] as Sit;
  const head = el('div', 'shead');
  const h = el('h3', '', dayName(first.day, today, false));
  h.tabIndex = -1;
  head.append(h, el('span', 'spacer'), closeButton(o.close));
  const list = el('div', 'sits');
  const buttons = sits.map((s) => {
    const b = el('button', s.mine ? '' : 'o');
    b.type = 'button';
    b.setAttribute('aria-label', sitLabel(s));
    const words = el('span');
    const line = el('b');
    line.append(el('span', null, s.name), timeEl('em', '', lengthSaid(s.secs)));
    words.append(line);
    if (s.rating || s.notes) {
      const small = el('small');
      if (s.rating) {
        const stars = el('i', 'st');
        stars.innerHTML = ICONS.rating.repeat(s.rating);
        small.append(stars);
      }
      if (s.notes) small.append(s.notes);
      words.append(small);
    }
    b.append(timeEl('time', '', clockSaid(s.h)), words);
    b.addEventListener('click', () => o.open(s));
    list.append(b);
    return b;
  });
  sheet.append(head, timeEl('p', 'swhen', `${countSaid(sits.length)}, ${totalSaid(secs)}`), list);
  return buttons;
}

export interface Page {
  close: () => void;
  /** the way back to the day it was opened from */
  back?: { said: string; run: () => void } | undefined;
  /** what it writes of the session */
  say: (f: (k: T.Session) => T.Session, what: string, then?: () => void) => void;
  remove: (s: T.Session) => void;
}
const backButton = (o: Page): HTMLElement[] => (o.back ? [iconButton('back', o.back.said, o.back.run)] : []);

const layoutOf = (top: Item): Layout => ({
  item: top,
  events: [],
  length: top.len,
  fits: true,
  required: 0,
  elastic: false,
  closingAt: null,
});
/** A store of what drawing needs: the kinds, and each object named as it is shown (as built: nothing in it is a change). */
const BUILT = new Set(builtins.map((o) => o.id));
function storeOf(s: T.Session): Store {
  const names = T.objectsIn(s, (id) => BUILT.has(id));
  return K.createStore([...builtins.filter((o) => !names[o.id]), ...structuredClone(Object.values(names))]);
}
/**
 * What played, as it happened: each repeat unrolled into the runs that played, one after another;
 * each length that was chosen in playing (a fill, a length by chance) the exact silence it was.
 */
function asPlayed(it: Item, path: number[] = []): Item {
  const { runs, repeat: _r, iterations: _i, runRange: _rr, children, ...rest } = it;
  const out: Item = { ...rest, path };
  if (it.kind === 'fill' || it.kind === 'silence') {
    out.kind = 'silence';
    out.known = true;
    out.lenRange = { min: it.len, max: it.len };
  }
  const kids = runs ? runs.flatMap((r) => r.children ?? []) : children;
  // a fill that had no room, or a silence cut before it began, played nothing: it is not there
  if (kids)
    out.children = kids
      .filter((c) => !((c.kind === 'fill' || c.kind === 'silence') && c.len <= 0))
      .map((c, i) => asPlayed(c, [...path, i]));
  return out;
}
/** When a moment of what played happened, by the clock of where it was sat; nothing for what did not play. */
const clockAt = (s: T.Session, t: number): string => {
  const x = s.stretches.find((y) => t >= y.at - 1e-6 && t <= y.to + 1e-6);
  return x ? timeSaid(x.wall + (t - x.at) * 1000, zones(), s.tz) : '';
};
/** The practice a session was made from, once gone: its row as it was played (its name and glyph then), nothing to open. */
function goneRow(s: T.Session): HTMLElement {
  const st = storeOf(s);
  const b = el('button', 'citem');
  b.type = 'button';
  b.disabled = true;
  const text = el('span', 'ctext');
  text.appendChild(el('span', 'cname', K.displayName(st, s.of) || s.name));
  b.append(glyphEl(s.of, false, st), text);
  return b;
}
/** Where another app's session is from, and the way to what is connected. */
function fromSaid(apps: string): HTMLElement {
  const p = el('p', 'swhen', `From ${apps}, `);
  const through = el('button', 'through', `through ${healthName()}`);
  through.type = 'button';
  through.addEventListener('click', () => go({ view: 'sync', part: null }));
  p.append(through, '. Change or delete it there.');
  return p;
}
/** The names of the apps whose records these are, once each. */
export const appsOf = (all: readonly OtherSession[]): string[] => [...new Set(all.map((x) => x.source.name))];

/** Another app's session: whose it is, when and how long, and where it is changed. */
function otherPage(sheet: HTMLElement, sit: Sit, s: OtherSession, o: Page): void {
  const head = el('div', 'shead');
  const h = el('h3', '', s.source.name);
  h.tabIndex = -1;
  head.append(...backButton(o), h, el('span', 'spacer'), closeButton(o.close));
  const figure = el('div', 'sfigure');
  figure.appendChild(timeEl('span', 'played', lengthSaid(sit.secs)));
  sheet.append(
    head,
    timeEl('p', 'swhen', whenSaid(s, Date.now(), zones())),
    figure,
    fromSaid(listSaid(appsOf([s, ...sit.also]))),
  );
}
export function sessionPage(sheet: HTMLElement, sit: Sit, o: Page): void {
  const s = sit.s;
  if (isOther(s)) {
    otherPage(sheet, sit, s, o);
    return;
  }
  const head = el('div', 'shead');
  const name = el('input', 'sname');
  head.append(
    ...backButton(o),
    name,
    el('span', 'spacer'),
    moreMenu([
      {
        label: 'Export this session',
        title: 'This session, as a file to import anywhere',
        can: true,
        run: () => exportSession(s),
      },
      {
        label: 'Delete',
        title: `Delete this session of ${s.name}`,
        can: true,
        run: () => o.remove(s),
        danger: true,
      },
    ]),
    closeButton(o.close),
  );
  sheet.appendChild(head);
  sheet.appendChild(timeEl('p', 'swhen', whenSaid(s, Date.now(), zones())));
  // how long, as one figure; its ask and ending only when it did not end as asked
  const figure = el('div', 'sfigure');
  figure.appendChild(timeEl('span', 'played', lengthSaid(sit.secs)));
  if (s.how === 'stopped' || s.how === 'interrupted') {
    const asked = Number.isFinite(s.want.max)
      ? s.want.min === s.want.max
        ? K.fmtSeconds(s.want.min)
        : K.fmtRange(s.want)
      : null;
    figure.appendChild(timeEl('span', 'of', `${asked ? `of ${asked}, ` : ''}${s.how}`));
  }
  sheet.appendChild(figure);
  // what you would say about it: its rating and its notes, written here (Time's own: T.TIME_OWN)
  sheet.appendChild(
    ratingControl(s.rating ?? null, (r) => o.say((k) => T.withRating(k, r, Date.now()), 'keep this rating')),
  );
  const notes = notesField(s.notes ?? '', 'What you would say about it', (v) =>
    o.say((k) => T.withNotes(k, v, Date.now()), 'keep these notes'),
  );
  notes.classList.add('sessionnotes');
  notes.setAttribute('aria-label', 'Notes');
  sheet.appendChild(notes);
  // its name, written in place as its notes are
  name.type = 'text';
  name.value = s.name;
  name.setAttribute('aria-label', 'Name');
  name.title = 'Its name: type to rename it';
  name.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') name.blur();
  });
  name.addEventListener('change', () => {
    const v = name.value.trim();
    if (!v) name.value = s.name;
    else o.say((k) => T.withName(k, v, Date.now()), 'keep this name');
  });
  // what played, down the sheet, as it happened (repeats unrolled, lengths as they were), each
  // moment at its clock time: solid where it played, outlined where it did not
  const canvas = el('div', 'canvas played');
  const notation = el('div', 'notation');
  canvas.appendChild(notation);
  // the practice it was made from, as the catalog draws a row: tap to open it (while it is there)
  const made = K.get(S, s.of) ? row(s.of, { tap: open }) : goneRow(s);
  made.classList.add('sof');
  sheet.appendChild(made);
  sheet.appendChild(canvas);
  if (sit.also.length) sheet.appendChild(el('p', 'swhen also', `Also in ${listSaid(appsOf(sit.also))}.`));
  // one that cannot be drawn says so, and the rest of its page, and of Time, stays
  try {
    renderNotation({
      store: storeOf(s),
      layout: layoutOf(asPlayed(T.playedPart(s))),
      box: notation,
      scroller: canvas,
      sel: null,
      want: { min: Number.POSITIVE_INFINITY, max: Number.POSITIVE_INFINITY },
      stamp: (t) => clockAt(s, t),
      form: (it) => (it.t != null && T.playedAt(s, it.t) ? 'solid' : 'outlined'),
      // what it showed, where it played (a moment End skipped was chosen, not shown)
      choice: (it) => (it.t != null && T.playedAt(s, it.t) ? it.choice : undefined),
      across: false,
    });
  } catch (err) {
    canvas.remove();
    fail(`draw what the session of ${timeSaid(startedAt(s), zones(), s.tz)} played`, err);
  }
}
/**
 * A session's rating, one control: a star for each step, filled up to the rating in the selection's
 * colour, the rest outlined. A star taps its rating; the rated star again, none.
 */
function ratingControl(now: T.Rating | null, chose: (r: T.Rating | null) => void): HTMLElement {
  const group = el('div', 'srating');
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', 'Rating');
  let rating = now;
  const stars = T.RATINGS.map((r) =>
    iconButton('rating', starsSaid(r), () => {
      rating = rating === r ? null : r;
      show();
      chose(rating);
    }),
  );
  const show = (): void =>
    stars.forEach((b, i) => {
      b.classList.toggle('on', rating != null && i < rating);
      b.setAttribute('aria-pressed', String(rating === i + 1));
    });
  show();
  group.append(...stars);
  return group;
}
