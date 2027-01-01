// The catalog, as a list: every prototype people start from, in sections, each row its glyph, its
// name, a line of its notes and its duration. Home and the + sheet are this one list; they differ
// in which sections they show and in what a tap does (open, or add).
import { el, timeEl } from '../dom.ts';
import { ICONS } from '../icons.ts';
import { list, row } from '../row.ts';
import * as K from '../score/index.ts';
import { nothingMatches } from '../time/words.ts';
import { bellLine, practiceLine } from './look.ts';
import { glyphEl } from './notation.ts';
import { soundButton } from './player.ts';
import { draftOf, durationOf, S } from './store.ts';

/** A section of the catalog: a kind, with scores split into practices and pieces. */
export type Section = 'practice' | 'piece' | 'bell' | 'silence' | 'text' | 'image' | 'sound' | 'breath' | 'heart';
const TITLE: Readonly<Record<Section, string>> = {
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
/** The section an object's kind lists it in, or null when it is in none. */
function sectionOf(id: string): Section | null {
  const k = K.kindOf(S, id);
  if (k === 'score') return K.isPiece(S, id) ? 'piece' : 'practice';
  return k;
}

/** How long a thing lasts played on its own, as its row says it; '' for things without a duration (a bell). */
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
  if (k === 'score') {
    // a practice for its duration; a piece as long as it is (alone, nothing bounds it: what stretches
    // in it grows, so one that stretches without end plays forever)
    if (!K.isPiece(S, id)) return K.fmtRange(K.isElastic(S, id) ? durationOf(id) : K.range(S, id));
    const r = K.range(S, id);
    return Number.isFinite(r.max) ? K.fmtRange(r) : '∞';
  }
  if (K.resolve(S, id, 'duration') === 'fill') return 'fills';
  const r = K.range(S, id);
  // a text or a picture takes no time of its own: nothing to say
  return r.max > 0 ? K.fmtRange(r) : '';
}

/** Every catalog object: yours first (what you made is what you come back to), then the built-ins, in their own order. */
function catalogObjects(): string[] {
  const listed = (objs: Record<string, K.Obj>): string[] =>
    Object.values(objs)
      .filter((o) => o.catalog)
      .map((o) => o.id);
  return listed(S.user).concat(listed(S.builtin));
}

/** The practices Home lists, in its order. */
export const practiceIds = (): string[] => catalogObjects().filter((id) => sectionOf(id) === 'practice');

/** A built-in's draft, when it has changes not saved: the row shows its length, with the dot. */
export function changedDraft(id: string): string | null {
  const d = draftOf(id);
  return d && K.isModified(S, d) ? d : null;
}

export interface ListOptions {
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
  /** no line of notes on the rows (Home, Time: a thing's own page says them) */
  brief?: boolean;
  /** each row carries its sound at its right: a practice's Play, a bell's Strike (of what it shows) */
  sound?: boolean;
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
  for (const sec of o.narrow?.to ? [o.narrow.to] : o.sections) {
    const rows = ids.filter((id) => {
      if (sectionOf(id) !== sec) return false;
      if (!q) return true;
      const text = `${K.displayName(S, id)} ${K.resolve(S, id, 'notes') ?? ''} ${TITLE[sec]}`.toLowerCase();
      return text.includes(q);
    });
    const plus = o.plus?.[sec];
    if (!rows.length && !(plus && !q)) continue;
    any = true;
    const into = box.appendChild(el('section', `cpart c-${sec}`));
    into.appendChild(heading(sec, o, plus));
    if (rows.length) into.appendChild(list(rows.map((id) => catalogRow(id, o))));
  }
  if (!any) box.appendChild(el('p', 'hint cnone', q ? nothingMatches(o.query ?? '') : 'Nothing here yet.'));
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

/** A catalog object's row: its name, its line (a practice, a bell) or its glyph, a line of its notes, its
 * length; with `sound`, its Play or Strike. `as`: the name it is shown by, where not its own. */
export function catalogRow(id: string, o: Omit<ListOptions, 'sections'>, as?: string): HTMLLIElement {
  const name = el('span', 'cname', as ?? K.displayName(S, id));
  const changed = o.changed?.(id) ?? null;
  if (changed) {
    const dot = el('span', 'dirty');
    dot.title = 'Changes not saved yet';
    name.appendChild(dot);
  }
  const kind = K.kindOf(S, id);
  const notes = K.firstLine(S, id);
  const len = lenText(changed ?? id);
  // a practice and a bell are each a line, under the name; the rest, a glyph beside it
  const line = kind === 'score' ? practiceLine(changed ?? id) : kind === 'bell' ? bellLine(id) : undefined;
  const li = row({
    name,
    ...(line ? { line } : { lead: glyphEl(id) }),
    ...(len ? { word: timeEl('span', 'clen', len) } : {}),
    ...(notes && !o.brief ? { say: [el('span', 'cnotes', notes)] } : {}),
    // the row and its sound side by side: two buttons, neither inside the other
    ...(o.sound ? { act: soundButton(changed ?? id) } : {}),
    tap: () => o.tap(id),
  });
  const open = li.querySelector<HTMLElement>('.ropen');
  if (!open) throw new Error(`the row of ${id} has nothing to open`);
  if (o.draggable) {
    open.dataset['proto'] = id;
    open.title = `Add ${K.displayName(S, id)}: tap to put it after the selection, or drag it into place`;
  } else if (notes && o.brief) open.title = notes;
  return li;
}
