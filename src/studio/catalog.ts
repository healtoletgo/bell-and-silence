// The catalog, as a list: every prototype people start from, in sections, each row its glyph, its
// name, a line of its notes and its duration. Home and the + sheet are this one list; they differ
// in which sections they show and in what a tap does (open, or add).
import { el, timeEl } from '../dom.ts';
import { ICONS } from '../icons.ts';
import * as K from '../score/index.ts';
import { glyphEl } from './notation.ts';
import { durationOf, S } from './store.ts';

/**
 * A section of the catalog: a kind, with scores split into practices and pieces; and, where a
 * list asks for it (Home), yours: the scores you saved, first.
 */
export type Section =
  | 'yours'
  | 'practice'
  | 'piece'
  | 'bell'
  | 'silence'
  | 'text'
  | 'image'
  | 'sound'
  | 'breath'
  | 'heart';
const TITLE: Readonly<Record<Section, string>> = {
  yours: 'Yours',
  practice: 'Practices',
  piece: 'Pieces',
  bell: K.KIND.bell.plural,
  silence: K.KIND.silence.plural,
  text: K.KIND.text.plural,
  image: K.KIND.image.plural,
  sound: K.KIND.sound.plural,
  breath: K.KIND.breath.plural,
  heart: K.KIND.heart.plural,
};
/** What a section is for, said under its title, where that is not plain from its name. */
const CAPTION: Partial<Record<Section, string>> = {
  yours: 'The practices and pieces you saved.',
  practice: 'Sessions to sit with: open one, choose how long, press Play.',
  piece: 'Parts to build your own practices from.',
};
/** The section an object's kind lists it in, or null when it is in none. */
function sectionOf(id: string): Section | null {
  const k = K.kindOf(S, id);
  if (k === 'score') return K.isPiece(S, id) ? 'piece' : 'practice';
  return k;
}

/** How long a thing lasts, as its row says it; '' for things without a duration (a bell). */
export function lenText(id: string): string {
  const k = K.kindOf(S, id);
  if (k === 'bell' || k === 'sound') return '';
  if (k === 'breath') {
    const p = K.breathOf(S, id);
    return p ? [p.inhale, p.holdIn, p.exhale, p.holdOut].join('·') : 'off';
  }
  if (k === 'heart') {
    const h = K.heartOf(S, id);
    return h ? `${h.rate}/min` : 'off';
  }
  if (k === 'score')
    return K.isElastic(S, id) && !K.isPiece(S, id) ? K.fmtRange(durationOf(id)) : K.fmtRange(K.range(S, id));
  if (K.resolve(S, id, 'duration') === 'fill') return 'fills';
  const r = K.range(S, id);
  // a text or a picture takes no time of its own: nothing to say
  return r.max > 0 ? K.fmtRange(r) : '';
}

/** Every catalog object, built-ins first (in their own order), then kept ones. */
function catalogObjects(): string[] {
  const listed = (objs: Record<string, K.Obj>): string[] =>
    Object.values(objs)
      .filter((o) => o.catalog)
      .map((o) => o.id);
  return listed(S.builtin).concat(listed(S.user));
}

interface ListOptions {
  /** the sections to show, in order */
  sections: readonly Section[];
  /** what a tap on a row does */
  tap: (id: string) => void;
  /** only rows whose name or notes contain this (any case) */
  query?: string;
  /** ids never listed here (in the + sheet: the open score and what it is based on) */
  exclude?: ReadonlySet<string>;
  /** rows carry data-proto, so they can be dragged into a score */
  draggable?: boolean;
  /** a row with changes not saved (Home: a built-in with a draft): the changed copy's id, whose length it shows, with the dot; else null */
  changed?: (id: string) => string | null;
  /** the + on a section's title: a new one from nothing (its hover says what) */
  plus?: Partial<Record<Section, { title: string; tap: () => void }>>;
  /** the one section shown, and what a tap on a section's title does (narrow to it) */
  narrow?: { to: Section | null; tap: (s: Section) => void };
}
export const sectionTitle = (s: Section): string => TITLE[s];

/** Fill `box` with the catalog's sections and rows. */
export function renderList(box: HTMLElement, o: ListOptions): void {
  box.textContent = '';
  const q = (o.query ?? '').trim().toLowerCase();
  const ids = catalogObjects().filter((id) => !o.exclude?.has(id));
  let any = false;
  // a list with a Yours section lists your practices and pieces there, not under their kind
  const yours = o.sections.includes('yours');
  const listedIn = (id: string): Section | null => {
    const sec = sectionOf(id);
    return yours && S.user[id] && (sec === 'practice' || sec === 'piece') ? 'yours' : sec;
  };
  for (const sec of o.narrow?.to ? [o.narrow.to] : o.sections) {
    const rows = ids.filter((id) => {
      if (listedIn(id) !== sec) return false;
      if (!q) return true;
      const text = `${K.displayName(S, id)} ${K.resolve(S, id, 'notes') ?? ''} ${TITLE[sec]}`.toLowerCase();
      return text.includes(q);
    });
    const plus = o.plus?.[sec];
    if (!rows.length && !(plus && !q)) continue;
    any = true;
    box.appendChild(heading(sec, o, plus));
    const caption = CAPTION[sec];
    if (caption && !q) box.appendChild(el('p', 'ccaption', caption));
    for (const id of rows) box.appendChild(row(id, o));
  }
  if (!any)
    box.appendChild(el('p', 'hint cnone', q ? `Nothing matches ‘${o.query?.trim() ?? ''}’.` : 'Nothing here yet.'));
}

/** A section's sticky title: tap it to show only it; its + makes a new one from nothing. */
function heading(sec: Section, o: ListOptions, plus: { title: string; tap: () => void } | undefined): HTMLElement {
  const h = el('h4', 'csec');
  if (o.narrow && o.narrow.to !== sec) {
    const t = el('button', 'csectitle', TITLE[sec]);
    t.type = 'button';
    t.title = `Only ${TITLE[sec].toLowerCase()}`;
    t.addEventListener('click', () => o.narrow?.tap(sec));
    h.appendChild(t);
  } else h.appendChild(el('span', 'csectitle', TITLE[sec]));
  if (plus) {
    const b = el('button', 'csecplus');
    b.type = 'button';
    b.innerHTML = ICONS.plus;
    b.title = plus.title;
    b.setAttribute('aria-label', plus.title);
    b.addEventListener('click', plus.tap);
    h.appendChild(b);
  }
  return h;
}

function row(id: string, o: ListOptions): HTMLButtonElement {
  const b = el('button', 'citem');
  b.type = 'button';
  if (o.draggable) {
    b.dataset['proto'] = id;
    b.title = `Add ${K.displayName(S, id)}: tap to put it after the selection, or drag it into place`;
  }
  const text = el('span', 'ctext');
  const name = el('span', 'cname', K.displayName(S, id));
  const changed = o.changed?.(id) ?? null;
  if (changed) {
    const dot = el('span', 'dirty');
    dot.title = 'Changes not saved yet';
    name.appendChild(dot);
  }
  text.appendChild(name);
  const notes = K.resolve(S, id, 'notes');
  if (notes) text.appendChild(el('span', 'cnotes', notes));
  b.append(glyphEl(id), text);
  const len = lenText(changed ?? id);
  if (len) b.appendChild(timeEl('span', 'clen', len));
  b.addEventListener('click', () => o.tap(id));
  return b;
}
