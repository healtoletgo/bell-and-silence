// The catalog, as a list: every prototype people start from, in sections, each row its glyph, its
// name, a line of its notes and its length. Home and the + sheet are this one list; they differ
// in which sections they show and in what a tap does (open, or add).
import { el } from '../dom.ts';
import * as K from '../score/index.ts';
import { glyphEl } from './notation.ts';
import { lengthOf, S } from './store.ts';

/** A section of the catalog: a kind, with scores split into practices and pieces. */
export type Section = 'practice' | 'piece' | 'bell' | 'silence' | 'text' | 'image' | 'sound';
const TITLE: Readonly<Record<Section, string>> = {
  practice: 'Practices',
  piece: 'Pieces',
  bell: K.KIND.bell.plural,
  silence: K.KIND.silence.plural,
  text: K.KIND.text.plural,
  image: K.KIND.image.plural,
  sound: K.KIND.sound.plural,
};
/** The section an object is listed in, or null when it is in none. */
export function sectionOf(id: string): Section | null {
  const k = K.kindOf(S, id);
  if (k === 'score') return K.isPiece(S, id) ? 'piece' : 'practice';
  return k;
}

/** How long a thing lasts, as its row says it; '' for things without a length (a bell). */
export function lenText(id: string): string {
  const k = K.kindOf(S, id);
  if (k === 'bell' || k === 'sound') return '';
  if (k === 'score')
    return K.isElastic(S, id) && !K.isPiece(S, id) ? K.fmtLen(lengthOf(id)) : K.fmtRange(K.range(S, id));
  if (K.resolve(S, id, 'length') === 'fill') return 'fills';
  return K.fmtRange(K.range(S, id));
}

/** Every catalog object, built-ins first (in their own order), then kept ones. */
export function catalogObjects(): string[] {
  const listed = (objs: Record<string, K.Obj>): string[] =>
    Object.values(objs)
      .filter((o) => o.catalog)
      .map((o) => o.id);
  return listed(S.builtin).concat(listed(S.user));
}

export interface ListOptions {
  /** the sections to show, in order */
  sections: readonly Section[];
  /** what a tap on a row does */
  tap: (id: string) => void;
  /** only rows whose name or notes contain this (any case) */
  query?: string;
  /** ids never listed here (a score and what it is made from, in its own catalog) */
  exclude?: ReadonlySet<string>;
  /** rows carry data-proto, so they can be dragged into a score */
  draggable?: boolean;
}

/** Fill `box` with the catalog's sections and rows. */
export function renderList(box: HTMLElement, o: ListOptions): void {
  box.textContent = '';
  const q = (o.query ?? '').trim().toLowerCase();
  const ids = catalogObjects().filter((id) => !o.exclude?.has(id));
  let any = false;
  for (const sec of o.sections) {
    const rows = ids.filter((id) => {
      if (sectionOf(id) !== sec) return false;
      if (!q) return true;
      const text = `${K.displayName(S, id)} ${K.resolve(S, id, 'notes') ?? ''}`.toLowerCase();
      return text.includes(q);
    });
    if (!rows.length) continue;
    any = true;
    box.appendChild(el('h4', 'csec', TITLE[sec]));
    for (const id of rows) box.appendChild(row(id, o));
  }
  if (!any) box.appendChild(el('p', 'hint cnone', q ? 'Nothing here by that name.' : 'Nothing here yet.'));
}

function row(id: string, o: ListOptions): HTMLButtonElement {
  const b = el('button', `citem${S.user[id] ? ' kept' : ''}`);
  b.type = 'button';
  if (o.draggable) {
    b.dataset['proto'] = id;
    b.title = 'Tap to add; drag to place';
  }
  const text = el('span', 'ctext');
  text.appendChild(el('span', 'cname', K.displayName(S, id)));
  const notes = K.resolve(S, id, 'notes');
  if (notes) text.appendChild(el('span', 'cnotes', notes));
  b.append(glyphEl(id), text);
  const len = lenText(id);
  if (len) b.appendChild(el('span', 'clen', len));
  if (!o.draggable) b.addEventListener('click', () => o.tap(id));
  return b;
}
