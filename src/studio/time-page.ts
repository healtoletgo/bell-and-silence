// A session at Time's nearest distance (DESIGN.md, "Time"): what is written of it, beside its line.
import { builtins } from '../catalog.ts';
import { el, fail, timeEl } from '../dom.ts';
import { iconButton } from '../icons.ts';
import type { Item, Layout, Store } from '../score/index.ts';
import * as K from '../score/index.ts';
import type { Sit } from '../time/days.ts';
import { isOther, type OtherSession, startedAt } from '../time/other.ts';
import * as T from '../time/session.ts';
import { clockSaid, dayName, lengthSaid, listSaid, starsSaid, timeSaid } from '../time/words.ts';
import { row } from './catalog.ts';
import { open } from './edit.ts';
import { healthName } from './health.ts';
import { go } from './nav.ts';
import { glyphEl, renderNotation } from './notation.ts';
import { moreMenu, notesField } from './sheet.ts';
import { S } from './store.ts';
import { zones } from './zones.ts';

export interface Page {
  /** what it writes of the session */
  say: (sit: Sit, f: (k: T.Session) => T.Session, what: string) => void;
  remove: (s: T.Session) => void;
  exportIt: (s: T.Session) => void;
}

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
/** Whether anything but bells and silence played: the line shows those, so only the rest is drawn whole. */
export const moreThanBells = (it: Item): boolean =>
  !['bell', 'silence', 'fill', 'score'].includes(it.kind) || (it.runs ?? it.children ?? []).some(moreThanBells);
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
/** Another app's session: where it is from, and the way to what is connected. */
function fromSaid(apps: string): HTMLElement {
  const p = el('p', 'tfrom', `From ${apps}, `);
  const through = el('button', 'through', `through ${healthName()}`);
  through.type = 'button';
  through.addEventListener('click', () => go({ view: 'sync', part: null }));
  p.append(through, '. Change or delete it there.');
  return p;
}
/** The names of the apps whose records these are, once each. */
export const appsOf = (all: readonly OtherSession[]): string[] => [...new Set(all.map((x) => x.source.name))];

/**
 * A session's rating, one control: a star for each step, filled up to the rating, the rest outlined.
 * A star taps its rating; the rated star again, none.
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

/** Its name, changed where it stands; left empty, it stays as it was. */
function nameField(h: HTMLElement, name: string, keep: (v: string) => void): void {
  h.setAttribute('contenteditable', 'plaintext-only');
  // a browser that has no plaintext-only takes plain "true"; what is kept is its text alone either way
  if (!h.isContentEditable) h.setAttribute('contenteditable', 'true');
  h.spellcheck = false;
  h.setAttribute('role', 'textbox');
  h.setAttribute('aria-label', 'Name');
  h.setAttribute('enterkeyhint', 'done');
  h.title = 'Its name: type to rename it';
  let was = name;
  h.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      h.blur();
    }
    if (e.key === 'Escape') {
      e.stopPropagation();
      h.textContent = was;
      h.blur();
    }
  });
  h.addEventListener('blur', () => {
    const now = (h.textContent ?? '').replace(/\s+/g, ' ').trim();
    if (now && now !== was) {
      was = now;
      keep(now);
    }
    h.textContent = was;
    h.scrollLeft = 0;
  });
}

export function sessionPage(sit: Sit, today: number, o: Page): HTMLElement {
  const s = sit.s;
  const box = el('section', 'tpage');
  box.tabIndex = -1;
  box.dataset['id'] = sit.id;
  const clock = clockSaid(sit.h);
  box.setAttribute('aria-label', `${dayName(sit.day, today, false)}, ${clock}`);
  const name = el('h3', isOther(s) ? 'o' : '', sit.name);
  box.append(name, timeEl('p', 'tlen', lengthSaid(sit.secs)));
  if (isOther(s)) {
    box.append(fromSaid(listSaid(appsOf([s, ...sit.also]))));
    return box;
  }
  nameField(name, s.name, (v) => o.say(sit, (k) => T.withName(k, v, Date.now()), 'keep this name'));
  // its ask and ending only when it did not end as asked
  if (s.how === 'stopped' || s.how === 'interrupted') {
    const asked = Number.isFinite(s.want.max)
      ? s.want.min === s.want.max
        ? K.fmtSeconds(s.want.min)
        : K.fmtRange(s.want)
      : null;
    box.lastElementChild?.append(el('span', 'of', ` ${s.how}${asked ? ` of ${asked}` : ''}`));
  }
  box.append(
    ratingControl(s.rating ?? null, (r) => o.say(sit, (k) => T.withRating(k, r, Date.now()), 'keep this rating')),
  );
  const notes = notesField(s.notes ?? '', 'What you would say about it', (v) =>
    o.say(sit, (k) => T.withNotes(k, v, Date.now()), 'keep these notes'),
  );
  box.append(notes);
  if (sit.also.length) box.append(el('p', 'tfrom', `Also in ${listSaid(appsOf(sit.also))}.`));
  // the practice it was made from, as the catalog draws a row: tap to open it (while it is there)
  const made = K.get(S, s.of) ? row(s.of, { tap: open }) : goneRow(s);
  made.classList.add('sof');
  box.append(made);
  // more than bells and silence played: the whole of it, down the page, as it happened
  if (moreThanBells(s.played)) {
    const canvas = el('div', 'canvas played');
    const notation = el('div', 'notation');
    canvas.append(notation);
    box.append(canvas);
    const drawIt = (): void => {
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
    };
    // it measures what it draws: once the page is in the document
    queueMicrotask(() => {
      if (box.isConnected) drawIt();
    });
  }
  // export and delete, at the end of its own name line
  const more = moreMenu(
    [
      {
        label: 'Export',
        title: `Export ${s.name}, ${clock}, as a file to import anywhere`,
        can: true,
        run: () => o.exportIt(s),
      },
      { label: 'Delete', title: `Delete ${s.name}, ${clock}`, can: true, run: () => o.remove(s), danger: true },
    ],
    'more',
    `More for ${s.name}, ${clock}`,
  );
  for (const b of more.querySelectorAll<HTMLElement>('[role="menuitem"]')) b.setAttribute('aria-label', b.title);
  box.append(more);
  return box;
}
