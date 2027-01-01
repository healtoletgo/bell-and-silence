// The one row: every list in the app (Home, the + sheet, Sync, Add, Time's gone practice, About) is
// drawn here, and no other code makes a row. A list is a pale ground with its rows on it. A row is
// [act][open][tail][more]: its sound (Play, Strike) comes first, what a tap opens is one button or link
// (or nothing), then what it offers (Join, the pencil); what it has unfolded, or has to say more, stands
// under them. No button is inside a button.

import { el } from './dom.ts';
import { ICONS } from './icons.ts';

export interface RowSpec {
  name: string | Node;
  /** a sign before the name (a glyph, a device) */
  lead?: Node;
  /** the thing's own line, under its name */
  line?: Node;
  /** at the name's end: how long, when */
  word?: Node | string;
  /** under the name, quiet words */
  say?: readonly Node[];
  /** the act that sits before what opens (Play, Strike) */
  act?: HTMLElement;
  /** an act at the row's end, beside what opens (the pencil, Join, Connect) */
  tail?: HTMLElement;
  /** what a tap on the row does */
  tap?: () => void;
  /** where the row leads, when it is a link out */
  href?: string;
  /** a row that folds: whether it is unfolded (its sign turns) */
  expanded?: boolean;
  /** not to be opened: a button that does nothing now */
  disabled?: boolean;
  /** under the row: what it unfolded, or what there is to do */
  more?: readonly Node[];
}

const part = (cls: string, ...nodes: (Node | string)[]): HTMLSpanElement => {
  const s = el('span', cls);
  s.append(...nodes);
  return s;
};

/** What a tap on the row opens: a link out, a button, or words only. */
function opener(spec: RowSpec): HTMLElement {
  if (spec.href) {
    const a = el('a', 'ropen');
    a.href = spec.href;
    a.target = '_blank';
    a.rel = 'noopener';
    return a;
  }
  if (!spec.tap && !spec.disabled) return el('div', 'ropen');
  const b = el('button', 'ropen');
  b.type = 'button';
  b.disabled = !!spec.disabled;
  if (spec.tap) b.addEventListener('click', spec.tap);
  return b;
}

export function row(spec: RowSpec): HTMLLIElement {
  const li = el('li');
  const top = el('div', 'ritem');
  const open = opener(spec);
  const head = part('rtop', part('rname', spec.name));
  if (spec.word) head.append(part('rword', spec.word));
  const body = part('rbody', head);
  for (const s of spec.say ?? []) body.append(part('rsay', s));
  if (spec.line) body.append(part('rline', spec.line));
  if (spec.lead) open.append(part('rlead', spec.lead));
  open.append(body);
  if (spec.expanded !== undefined) {
    const chev = part('rchev');
    chev.innerHTML = ICONS.choose;
    open.append(chev);
    open.setAttribute('aria-expanded', String(spec.expanded));
  }
  if (spec.act) {
    spec.act.classList.add('ract');
    top.append(spec.act);
  }
  top.append(open);
  if (spec.tail) {
    spec.tail.classList.add('rtail');
    top.append(spec.tail);
  }
  if (spec.act || spec.lead) li.classList.add('led');
  li.append(top);
  if (spec.more?.length) {
    const more = el('div', 'rmore');
    more.append(...spec.more);
    li.append(more);
  }
  return li;
}

export function list(rows: readonly HTMLLIElement[]): HTMLUListElement {
  const ul = el('ul', 'rows');
  // a list stays a list to a screen reader where its marks are taken away
  ul.setAttribute('role', 'list');
  ul.append(...rows);
  return ul;
}
