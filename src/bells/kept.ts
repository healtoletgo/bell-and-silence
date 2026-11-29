// The Workshop's bells: the row of catalog bells to load, and the kept ones with Keep and Remove.
// The catalog itself is the studio's; this is the instrument's view of it.

import { $, el } from '../dom.ts';
import type { Patch } from '../engine/index.ts';
import { iconButton } from '../icons.ts';
import { BUILT_IN } from '../presets.ts';
import { onChange, origin, patch, type Slot, setPatch, state } from './state.ts';

/** A catalog bell: its object id, the bell, and what it is based on. `kept` means made by Keep (so it can be removed). */
export interface CatalogEntry {
  id: string;
  patch: Patch;
  base: Patch;
  kept: boolean;
}
/** The catalog of bells, as the instrument sees it. */
export interface BellCatalog {
  list(): CatalogEntry[];
  /** a new kept bell from a patch and a name; its id, or null when it could not be kept */
  keep(p: Patch, name: string): string | null;
  /** the first name no bell has, from this one */
  freeName(name: string): string;
  remove(id: string): void;
}
// without a studio: the built-in bells, nothing kept
let catalog: BellCatalog = {
  list: () => BUILT_IN.map((p) => ({ id: p.bell.id, patch: p, base: p, kept: false })),
  keep: () => null,
  freeName: (name) => name,
  remove: () => {},
};
export function setCatalog(c: BellCatalog): void {
  catalog = c;
  syncKept();
}
const load = (e: CatalogEntry, slot: Slot = state.active): void => setPatch(e.patch, slot, { id: e.id, base: e.base });

export function syncKept(): void {
  const cur = origin().id;
  const row = $('bells');
  row.textContent = '';
  const entries = catalog.list();
  for (const e of entries) {
    const btn = el('button', e.kept ? 'kept' : null, e.patch.bell.name);
    btn.type = 'button';
    btn.title = (e.patch.bell.metadata.family || '') + (e.kept ? ' · kept' : '');
    btn.setAttribute('aria-pressed', String(cur === e.id));
    btn.addEventListener('click', () => load(e));
    row.appendChild(btn);
  }
  // where the list scrolls sideways, the current bell is the one in view
  // (a frame later: the list is often drawn just before its screen shows)
  requestAnimationFrame(() => {
    const on = row.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!on || row.scrollWidth <= row.clientWidth) return;
    const r = row.getBoundingClientRect();
    const o = on.getBoundingClientRect();
    row.scrollLeft += o.left - r.left - (r.width - o.width) / 2;
  });
  const kept = entries.filter((e) => e.kept);
  const sl = $('savedList');
  sl.textContent = '';
  if (!kept.length)
    sl.appendChild(el('li', 'empty', 'None yet. Save this bell keeps it, with its shape, as your own.'));
  for (const e of kept) {
    const li = el('li');
    const open = el('button', 'open', e.patch.bell.name);
    open.type = 'button';
    open.addEventListener('click', () => load(e));
    const del = iconButton(
      'close',
      `Delete ${e.patch.bell.name}`,
      () => {
        catalog.remove(e.id);
        syncKept();
      },
      'iconbtn del',
    );
    li.append(open, del);
    sl.appendChild(li);
  }
}
/** Save: asks for a name (the first free one offered), then a new bell of yours; the slot becomes it. */
function keep(): void {
  const btn = $('keep');
  if (btn.parentElement?.querySelector('.keepform')) return;
  const f = el('form', 'keepform');
  const inp = el('input');
  inp.value = catalog.freeName(patch().bell.name);
  inp.setAttribute('aria-label', 'Name to save it as');
  const ok = el('button', 'quiet', 'Save');
  f.append(inp, ok);
  f.addEventListener('submit', (e) => {
    e.preventDefault();
    const p = structuredClone(patch());
    // a taken name is refused (it says why) and the form stays
    const id = catalog.keep(p, inp.value);
    if (!id) return;
    f.remove();
    state.origins[state.active] = { id, base: p };
    syncKept();
  });
  btn.parentElement?.after(f);
  inp.focus();
  inp.select();
}

export function installKept(): void {
  onChange(() => syncKept());
  $('keep').addEventListener('click', keep);
}
