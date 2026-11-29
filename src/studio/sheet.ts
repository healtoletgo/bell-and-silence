// The catalog strip and the property sheet: Based on, Name, the kind's properties, and the actions
// Play, Shape in the Workshop, Duplicate, Delete and Keep.

import { dynamic, fmtS, MALLET_LIST, malletName, noteName } from '../bells/format.ts';
import * as B from '../bells/index.ts';
import { $, el, toast } from '../dom.ts';
import { measure } from '../engine/index.ts';
import type { Asset, Kind, PropKey, SilenceLength, SoundAsset } from '../score/index.ts';
import * as K from '../score/index.ts';
import { assetUrl, imageEntry, soundEntry } from './media.ts';
import { glyphEl } from './notation.ts';
import { playObject } from './player.ts';
import { applyPatch, mutate, openEditor, patchOf, render, root, S, st } from './store.ts';

// ---------- the catalog ----------
const ORDER: readonly Kind[] = ['bell', 'silence', 'score', 'text', 'image', 'sound'];
/** Catalog prototypes by kind, built-ins before kept ones. */
export function catalogIds(): string[][] {
  const all = Object.values(S.builtin)
    .concat(Object.values(S.user))
    .filter((o) => o.catalog);
  const out: string[][] = [];
  for (const k of ORDER) {
    const ids = all.filter((o) => K.kindOf(S, o.id) === k).map((o) => o.id);
    ids.sort((a, b) => (S.user[a] ? 1 : 0) - (S.user[b] ? 1 : 0));
    if (ids.length) out.push(ids);
  }
  return out;
}
export function renderCatalog(): void {
  const cat = $('catalog');
  cat.hidden = !(st.catalog && !st.sheet);
  if (cat.hidden) return;
  const strip = $('strip');
  strip.textContent = '';
  catalogIds().forEach((group, gi) => {
    if (gi) strip.appendChild(el('span', 'sep'));
    for (const id of group) {
      const c = el('button', `card${S.user[id] ? ' kept' : ''}`);
      c.type = 'button';
      c.dataset['proto'] = id;
      c.append(glyphEl(id), el('span', null, K.displayName(S, id)));
      c.title = 'Tap to add; drag to place';
      strip.appendChild(c);
    }
  });
}
const selId = (): string | null => (st.sel && st.root ? K.at(S, st.root, st.sel) : null);
/** Where a tap adds: into the selected score, else the whole score; before its last bell, else at its end. */
function defaultInsert(): { scorePath: number[]; index: number } {
  const sid = selId();
  const scorePath = st.sel?.length && sid && K.kindOf(S, sid) === 'score' ? st.sel : [];
  const list = K.contents(S, K.at(S, root(), scorePath) ?? root());
  const last = list[list.length - 1];
  return { scorePath, index: last && K.kindOf(S, last) === 'bell' ? list.length - 1 : list.length };
}
export function addFromCatalog(protoId: string, scorePath?: number[], index?: number): void {
  const where = scorePath && index !== undefined ? { scorePath, index } : defaultInsert();
  mutate(() => K.insert(S, root(), where.scorePath, where.index, protoId));
}

// ---------- the sheet ----------
type Edit = (fn: (id: string) => void, label?: string) => void;
type Prop = (
  label: string,
  keys: PropKey | readonly PropKey[] | null,
  body: HTMLElement | null,
  value?: string,
) => HTMLDivElement;
interface Ctx {
  id: string;
  prop: Prop;
  edit: Edit;
  sheet: HTMLElement;
}

export function renderSheet(): void {
  const sh = $('sheet');
  sh.hidden = !st.sheet || !st.sel;
  if (sh.hidden || !st.sel) return;
  const id = selId();
  if (!id || !K.get(S, id)) {
    st.sel = null;
    st.sheet = false;
    sh.hidden = true;
    return;
  }
  const path = st.sel;
  const kind = K.kindOf(S, id);
  const isRoot = path.length === 0;
  const scroll = sh.scrollTop;
  sh.textContent = '';
  const head = el('div', 'shead');
  const x = el('button', 'iconbtn', '×');
  x.type = 'button';
  x.setAttribute('aria-label', 'Close');
  x.addEventListener('click', () => {
    st.sheet = false;
    render();
  });
  head.append(glyphEl(id), el('h3', null, K.displayName(S, id)), x);
  sh.appendChild(head);
  // every edit reaches the object through its path, so shared objects are never written
  const edit: Edit = (fn, label) => {
    mutate(() => fn(K.reach(S, root(), path)), label);
  };
  const own = () => K.obj(S, id).own;
  const prop: Prop = (label, key, body, value) => {
    const d = el('div', 'prop');
    const h = el('div', 'ph');
    h.appendChild(el('span', 'pl', label));
    const keys: readonly PropKey[] = key == null ? [] : typeof key === 'string' ? [key] : key;
    if (keys.some((k) => Object.hasOwn(own(), k))) {
      h.appendChild(el('span', 'mark', '•'));
      if (value != null) h.appendChild(el('span', 'val', value));
      const r = el('button', 'quiet restore', 'Restore');
      r.type = 'button';
      r.title = 'Use the value it is based on';
      r.addEventListener('click', () =>
        edit((oid) => {
          for (const k of keys) K.restore(S, oid, k);
        }),
      );
      h.appendChild(r);
    } else if (value != null) h.appendChild(el('span', 'val', value));
    d.appendChild(h);
    if (body) d.appendChild(body);
    sh.appendChild(d);
    return d;
  };
  const c: Ctx = { id, prop, edit, sheet: sh };
  basedOnProp(c, kind);
  nameProp(c);
  if (kind === 'bell') bellProps(c);
  if (kind === 'silence') silenceProps(c);
  if (kind === 'text') {
    textProps(c);
    lengthProp(c);
  }
  if (kind === 'image') {
    imageProps(c);
    lengthProp(c);
  }
  if (kind === 'sound') soundProps(c);
  if (kind === 'score') scoreProps(c, isRoot);
  actions(c, kind, path, isRoot);
  sh.scrollTop = scroll;
}

function basedOnProp({ id, prop, edit }: Ctx, kind: Kind | null): void {
  const sel = el('select');
  const base = K.basedOn(S, id);
  if (!base) {
    const o = el('option', null, '—');
    o.value = '';
    o.selected = true;
    sel.appendChild(o);
  }
  for (const c of catalogIds().flat()) {
    if (K.kindOf(S, c) !== kind || c === id) continue;
    const o = el('option', null, K.displayName(S, c));
    o.value = c;
    o.selected = c === base;
    sel.appendChild(o);
  }
  sel.addEventListener('change', () => {
    const v = sel.value;
    if (v) edit((oid) => K.rebase(S, oid, v), `Now based on ${K.displayName(S, v)}.`);
  });
  const d = prop('Based on', null, sel);
  if (base && S.user[base]) {
    const links = el('div', 'links');
    const open = el('button', 'quiet', `Open ${K.displayName(S, base)}`);
    open.type = 'button';
    open.title = 'Change the kept one itself; everything based on it changes too';
    open.addEventListener('click', () => openEditor(base, true));
    open.hidden = kind !== 'score';
    const rm = el('button', 'quiet', 'Remove from catalog');
    rm.type = 'button';
    rm.addEventListener('click', () =>
      mutate(() => K.removeFromCatalog(S, base), `Removed ${K.displayName(S, base)} from the catalog.`),
    );
    links.append(open, rm);
    d.appendChild(links);
  }
}
function nameProp({ id, prop, edit }: Ctx): void {
  const inp = el('input');
  inp.type = 'text';
  const o = K.obj(S, id);
  inp.value = o.own.name ?? '';
  // the name it would have without its own
  const { name, ...rest } = o.own;
  o.own = rest;
  inp.placeholder = K.displayName(S, id);
  if (name !== undefined) o.own = { ...rest, name };
  inp.addEventListener('change', () =>
    edit((oid) => {
      const v = inp.value.trim();
      if (v) K.set(S, oid, 'name', v);
      else K.restore(S, oid, 'name');
    }),
  );
  prop('Name', 'name', inp);
}

function actions({ id, sheet }: Ctx, kind: Kind | null, path: number[], isRoot: boolean): void {
  const acts = el('div', 'actions2');
  const act = (label: string, fn: () => void, cls?: string): void => {
    const b = el('button', `quiet${cls ? ` ${cls}` : ''}`, label);
    b.type = 'button';
    b.addEventListener('click', fn);
    acts.appendChild(b);
  };
  act('Play', () => playObject(id, path));
  if (kind === 'bell')
    act('Shape in the Workshop', () => {
      const at = path.slice();
      B.workshop(patchOf(id), (p) => mutate(() => applyPatch(K.reach(S, root(), at), p)));
    });
  if (!isRoot) {
    act('Duplicate', () =>
      mutate(() => {
        const pid = K.reach(S, root(), path.slice(0, -1));
        const i = path[path.length - 1] ?? 0;
        const list = K.localize(S, pid).slice();
        const src = list[i];
        if (src) list.splice(i + 1, 0, K.duplicate(S, src));
        K.set(S, pid, 'contents', list);
      }, 'Duplicated.'),
    );
    act(
      'Delete',
      () => {
        st.sel = null;
        st.sheet = false;
        mutate(() => K.remove(S, root(), path), 'Deleted.');
      },
      'danger',
    );
  }
  act('Keep', () => {
    st.keeping = !st.keeping;
    render();
  });
  sheet.appendChild(acts);
  if (st.keeping) {
    const f = el('form', 'keepform');
    const inp = el('input');
    const ok = el('button', 'quiet', 'Keep');
    inp.value = K.displayName(S, id);
    inp.setAttribute('aria-label', 'Name to keep it as');
    f.append(inp, ok);
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      keepSelected(path, inp.value.trim() || K.displayName(S, id));
    });
    sheet.appendChild(f);
    setTimeout(() => {
      inp.focus();
      inp.select();
    }, 0);
  }
}
/** Keep: the object becomes a catalog prototype; its place in the score gets a fresh instance of it. */
function keepSelected(path: number[], name: string): void {
  mutate(() => {
    const id = K.reach(S, root(), path);
    K.set(S, id, 'name', name);
    K.obj(S, id).catalog = true;
    if (!path.length) {
      st.root = K.instantiate(S, id);
      st.direct = false;
      return;
    }
    const pid = K.reach(S, root(), path.slice(0, -1));
    const list = K.localize(S, pid).slice();
    list[path[path.length - 1] ?? 0] = K.instantiate(S, id);
    K.set(S, pid, 'contents', list);
  });
  st.keeping = false;
  toast(`Kept ${name}. It is in the catalog now.`);
  render();
}

// ---------- property editors ----------
function seg<T extends string>(
  options: readonly (readonly [string, T])[],
  current: T,
  onPick: (v: T) => void,
): HTMLDivElement {
  const d = el('div', 'seg');
  for (const [label, value] of options) {
    const b = el('button', null, label);
    b.type = 'button';
    b.setAttribute('aria-pressed', String(value === current));
    b.addEventListener('click', () => onPick(value));
    d.appendChild(b);
  }
  return d;
}
/** "5 min", "30 s", "2:30", "1 h" in seconds; null when it is none of those. */
export function parseLen(text: string): number | null {
  const s = text.trim().toLowerCase();
  let m = s.match(/^(\d+):(\d{1,2})$/);
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  m = s.match(/^([\d.]+)\s*(s|sec|secs|seconds?)$/);
  if (m) return Number(m[1]);
  m = s.match(/^([\d.]+)\s*(m|min|mins|minutes?)?$/);
  if (m) return Number(m[1]) * 60;
  m = s.match(/^([\d.]+)\s*(h|hours?)$/);
  if (m) return Number(m[1]) * 3600;
  return null;
}
function timeInput(seconds: number, onSet: (v: number) => void, label = 'Length'): HTMLInputElement {
  const i = el('input');
  i.type = 'text';
  i.value = K.fmtLen(seconds);
  i.setAttribute('aria-label', label);
  i.addEventListener('change', () => {
    const v = parseLen(i.value);
    if (v == null || !Number.isFinite(v) || v < 0) {
      i.value = K.fmtLen(seconds);
      toast('Try "5 min", "30 s" or "2:30".');
      return;
    }
    onSet(v);
  });
  return i;
}
function slider(
  min: number,
  max: number,
  step: number,
  value: number,
  onInput: (v: number) => void,
  onChange: (v: number) => void,
): HTMLInputElement {
  const r = el('input');
  r.type = 'range';
  r.min = String(min);
  r.max = String(max);
  r.step = String(step);
  r.value = String(value);
  r.addEventListener('input', () => onInput(Number(r.value)));
  r.addEventListener('change', () => onChange(Number(r.value)));
  return r;
}
const valOf = (row: HTMLElement): HTMLElement | null => row.querySelector('.val');

function bellProps({ id, prop, edit, sheet }: Ctx): void {
  const m = K.resolve(S, id, 'mallet');
  if (m) {
    const f = K.resolve(S, id, 'force') ?? 0;
    const row = prop('Force', 'force', null, dynamic(f));
    const val = valOf(row);
    row.appendChild(
      slider(
        -30,
        6,
        0.5,
        f,
        (v) => {
          if (val) val.textContent = dynamic(v);
        },
        (v) => edit((oid) => K.set(S, oid, 'force', v)),
      ),
    );
    const names = MALLET_LIST.map((x) => [x.label.toLowerCase(), x.label.toLowerCase()] as const);
    prop(
      'Mallet',
      'mallet',
      seg(names, malletName(m.contactDurationSeconds), (v) => {
        const x = MALLET_LIST.find((y) => y.label.toLowerCase() === v);
        if (x)
          edit((oid) =>
            K.set(S, oid, 'mallet', {
              contactDurationSeconds: x.contactDurationSeconds,
              shapeExponent: x.shapeExponent,
            }),
          );
      }),
    );
  }
  const bell = K.resolve(S, id, 'bell');
  if (bell) {
    const meas = measure(bell);
    const pitch = K.resolve(S, id, 'pitch') || meas.anchor;
    const row = prop('Pitch', 'pitch', null, noteName(pitch));
    const val = valOf(row);
    row.appendChild(
      slider(
        -12,
        12,
        0.1,
        12 * Math.log2(pitch / meas.anchor),
        (v) => {
          if (val) val.textContent = noteName(meas.anchor * 2 ** (v / 12));
        },
        (v) => edit((oid) => K.set(S, oid, 'pitch', meas.anchor * 2 ** (v / 12))),
      ),
    );
    const ring = K.resolve(S, id, 'ring') || meas.ring;
    const toX = (s: number): number => (1000 * Math.log(s)) / Math.log(180);
    const fromX = (x: number): number => 180 ** (x / 1000);
    const rr = prop('Ring', 'ring', null, `rings ${fmtS(ring)}`);
    const rv = valOf(rr);
    rr.appendChild(
      slider(
        0,
        1000,
        1,
        toX(ring),
        (x) => {
          if (rv) rv.textContent = `rings ${fmtS(fromX(x))}`;
        },
        (x) => edit((oid) => K.set(S, oid, 'ring', fromX(x))),
      ),
    );
  }
  const note = el('p', 'hint', 'Brightness, shimmer, the room and the bell’s partials are in the Workshop.');
  note.style.margin = '10px 0 0';
  sheet.appendChild(note);
}
function silenceProps({ id, prop, edit }: Ctx): void {
  const L = K.resolve(S, id, 'length');
  const len: SilenceLength = L === 'fill' || (typeof L === 'object' && L) ? L : { min: 60, max: 60 };
  const mode = len === 'fill' ? 'fill' : len.min === len.max ? 'exact' : 'between';
  const body = el('div');
  body.appendChild(
    seg(
      [
        ['Exactly', 'exact'],
        ['Between', 'between'],
        ['Fill the time', 'fill'],
      ],
      mode,
      (v) => {
        if (v === mode) return;
        const cur = len === 'fill' ? { min: 300, max: 300 } : len;
        const next: SilenceLength =
          v === 'fill'
            ? 'fill'
            : v === 'exact'
              ? { min: cur.min, max: cur.min }
              : { min: cur.min, max: Math.max(cur.max, cur.min * 2.5) };
        edit((oid) => K.set(S, oid, 'length', next));
      },
    ),
  );
  const row = el('div', 'inline');
  if (len === 'fill') row.appendChild(el('span', 'hint', 'takes whatever time is left'));
  else if (mode === 'exact')
    row.appendChild(timeInput(len.min, (v) => edit((oid) => K.set(S, oid, 'length', { min: v, max: v }))));
  else {
    row.appendChild(
      timeInput(
        len.min,
        (v) => edit((oid) => K.set(S, oid, 'length', { min: v, max: Math.max(v, len.max) })),
        'Shortest',
      ),
    );
    row.appendChild(el('span', null, 'to'));
    row.appendChild(
      timeInput(
        len.max,
        (v) => edit((oid) => K.set(S, oid, 'length', { min: Math.min(v, len.min), max: v })),
        'Longest',
      ),
    );
    row.appendChild(el('span', 'hint', 'chosen by chance each time'));
  }
  body.appendChild(row);
  prop('Length', 'length', body);
}
function lengthProp({ id, prop, edit }: Ctx): void {
  const row = el('div', 'inline');
  row.appendChild(timeInput(K.secondsOf(S, id), (v) => edit((oid) => K.set(S, oid, 'length', v))));
  prop('Length', 'length', row);
}
function textProps({ id, prop, edit }: Ctx): void {
  const texts = K.resolve(S, id, 'texts') ?? [];
  const t = el('textarea');
  t.value = texts.join('\n');
  t.setAttribute('aria-label', 'Texts, one per line');
  t.addEventListener('change', () =>
    edit((oid) =>
      K.set(
        S,
        oid,
        'texts',
        t.value
          .split('\n')
          .map((x) => x.trim())
          .filter(Boolean),
      ),
    ),
  );
  const d = prop('Texts', 'texts', t);
  const n = texts.length;
  d.appendChild(
    el(
      'p',
      'hint',
      n > 1
        ? `One of these ${n} is chosen each time. One per line.`
        : 'One per line. With several, one is chosen each time.',
    ),
  );
}
function fileButton(label: string, accept: string, onFiles: (files: File[]) => void): HTMLLabelElement {
  const lab = el('label', 'quiet', label);
  lab.style.display = 'inline-block';
  lab.style.marginTop = '8px';
  const inp = el('input');
  inp.type = 'file';
  inp.accept = accept;
  inp.multiple = true;
  inp.hidden = true;
  inp.addEventListener('change', () => {
    const f = [...(inp.files ?? [])];
    inp.value = '';
    if (f.length) onFiles(f);
  });
  lab.appendChild(inp);
  return lab;
}
function imageProps({ id, prop, edit }: Ctx): void {
  const list = K.resolve(S, id, 'images') ?? [];
  const body = el('div');
  const th = el('div', 'thumbs');
  list.forEach((entry, i) => {
    const f = el('figure');
    const img = el('img');
    img.alt = '';
    void assetUrl(entry).then((u) => {
      img.src = u;
    });
    const x = el('button', null, '×');
    x.type = 'button';
    x.setAttribute('aria-label', 'Remove this image');
    x.addEventListener('click', () =>
      edit((oid) =>
        K.set(
          S,
          oid,
          'images',
          list.filter((_, j) => j !== i),
        ),
      ),
    );
    f.append(img, x);
    th.appendChild(f);
  });
  body.appendChild(th);
  body.appendChild(
    fileButton('Add images', 'image/*', async (files) => {
      const entries: Asset[] = [];
      for (const file of files) {
        try {
          entries.push(await imageEntry(file));
        } catch {
          toast(`Could not read ${file.name}.`);
        }
      }
      if (entries.length) edit((oid) => K.set(S, oid, 'images', list.concat(entries)));
    }),
  );
  const d = prop('Images', 'images', body);
  if (list.length > 1) d.appendChild(el('p', 'hint', `One of these ${list.length} is chosen each time.`));
}
function soundProps({ id, prop, edit }: Ctx): void {
  const list = K.resolve(S, id, 'sounds') ?? [];
  const body = el('div');
  const ul = el('ul', 'files');
  list.forEach((s, i) => {
    const li = el('li');
    const x = el('button', null, '×');
    x.type = 'button';
    x.setAttribute('aria-label', `Remove ${s.name}`);
    x.addEventListener('click', () =>
      edit((oid) =>
        K.set(
          S,
          oid,
          'sounds',
          list.filter((_, j) => j !== i),
        ),
      ),
    );
    li.append(el('span', null, s.name), el('span', 'hint', K.fmtLen(s.length)), x);
    ul.appendChild(li);
  });
  if (!list.length) ul.appendChild(el('li', 'hint', 'No sounds yet. Add a recording from this device.'));
  body.appendChild(ul);
  body.appendChild(
    fileButton('Add sounds', 'audio/*', async (files) => {
      const entries: SoundAsset[] = [];
      for (const file of files) {
        try {
          entries.push(await soundEntry(file));
        } catch {
          toast(`Could not read ${file.name}.`);
        }
      }
      if (entries.length) edit((oid) => K.set(S, oid, 'sounds', list.concat(entries)));
    }),
  );
  prop('Sounds', 'sounds', body);
}
function scoreProps({ id, prop, edit, sheet }: Ctx, isRoot: boolean): void {
  const rep = K.repeatOf(S, id);
  const body = el('div');
  const mode = rep == null ? 'once' : rep === 'all' ? 'all' : 'upto';
  body.appendChild(
    seg(
      [
        ['Once', 'once'],
        ['Up to…', 'upto'],
        ['As many as fit', 'all'],
      ],
      mode,
      (v) =>
        edit((oid) =>
          K.set(S, oid, 'repeat', v === 'once' ? null : v === 'all' ? 'all' : typeof rep === 'number' ? rep : 4),
        ),
    ),
  );
  if (typeof rep === 'number') {
    const row = el('div', 'inline');
    const n = el('input');
    n.type = 'number';
    n.min = '1';
    n.max = '999';
    n.value = String(rep);
    n.addEventListener('change', () => {
      const v = Math.max(1, Math.round(Number(n.value) || 1));
      edit((oid) => K.set(S, oid, 'repeat', v));
    });
    row.append(el('span', null, 'up to'), n, el('span', null, 'times, as time allows'));
    body.appendChild(row);
  }
  if (rep === 'all') body.appendChild(el('p', 'hint', 'As many whole times as the time allows.'));
  prop('Repeat', 'repeat', body);
  if (!isRoot && K.isElastic(S, id)) {
    const row = el('div', 'inline');
    row.appendChild(timeInput(K.secondsOf(S, id), (v) => edit((oid) => K.set(S, oid, 'length', v))));
    row.appendChild(el('span', 'hint', 'when played on its own'));
    prop('Length', 'length', row);
  }
  const n = K.contents(S, id).length;
  sheet.appendChild(
    el(
      'p',
      'hint',
      n ? `${n} inside. Tap one to change it; drag to move.` : 'Empty. Close this, then tap + to add inside.',
    ),
  );
}
