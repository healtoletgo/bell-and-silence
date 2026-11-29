// Bell & Silence: home, the score editor, the catalog, the property sheet and the player.
// The model is src/score; the bells are src/bells. DESIGN.md, v4.
import * as B from '../bells/index.ts';
import { $, closest, el, toast } from '../dom.ts';
import * as K from '../score/index.ts';
import { bindPointer } from './drag.ts';
import { landscape, pathOf, renderHeader, renderNotation } from './notation.ts';
import { closePlayer, installPlayer, playerOpen, playObject } from './player.ts';
import { addFromCatalog, renderCatalog, renderSheet } from './sheet.ts';
import { doUndo, library, mutate, openEditor, root, S, setRender, st, wasDamaged } from './store.ts';

// ---------- home ----------
function scoreLenText(id: string): string {
  return K.isElastic(S, id) ? K.fmtLen(K.secondsOf(S, id)) : K.fmtRange(K.range(S, id));
}
function renderHome(): void {
  const ol = $('practices');
  ol.textContent = '';
  const row = (id: string, cls: string | null, open: () => void): void => {
    const li = el('li', cls);
    const b = el('button');
    b.type = 'button';
    b.append(el('span', 'pname', K.displayName(S, id)), el('span', 'plen', scoreLenText(id)));
    b.addEventListener('click', open);
    li.appendChild(b);
    ol.appendChild(li);
  };
  const cont = st.root;
  if (cont && K.get(S, cont) && !K.isCatalog(S, cont) && K.isModified(S, cont))
    row(cont, 'cont', () => openEditor(cont));
  const scores = (objs: Record<string, K.Obj>): string[] =>
    Object.values(objs)
      .filter((o) => o.catalog && K.kindOf(S, o.id) === 'score')
      .map((o) => o.id);
  for (const id of scores(S.user).concat(scores(S.builtin)))
    row(id, S.user[id] ? 'kept' : null, () => openEditor(K.instantiate(S, id)));
}

// ---------- the editor ----------
function render(): void {
  $('home').hidden = st.view !== 'home';
  $('editor').hidden = st.view !== 'editor';
  if (st.view === 'home') {
    renderHome();
    return;
  }
  if (!st.root || !K.get(S, st.root)) {
    st.view = 'home';
    render();
    return;
  }
  try {
    renderHeader();
    renderNotation();
  } catch (err) {
    // a score kept before a limit existed: say so, and leave the way back open
    $('notation').textContent = '';
    toast(`This score cannot be laid out: ${err instanceof Error ? err.message : String(err)}`, {
      label: 'Undo',
      run: doUndo,
    });
  }
  renderCatalog();
  renderSheet();
  const open = st.catalog && !st.sheet;
  $('plus').classList.toggle('open', open);
  $('plus').setAttribute('aria-expanded', String(open));
}
function select(path: number[]): void {
  st.sel = path;
  st.sheet = true;
  st.keeping = false;
  render();
}
function clearSel(): void {
  st.sel = null;
  st.sheet = false;
  st.keeping = false;
  render();
}
function deleteSelected(): void {
  const p = st.sel;
  if (!p?.length) return;
  st.sel = null;
  st.sheet = false;
  mutate(() => K.remove(S, root(), p), 'Deleted.');
}

export function installStudio(): void {
  setRender(render);
  B.setLibrary(library);
  installPlayer();
  $('openBells').addEventListener('click', B.openInstrument);
  $('back').addEventListener('click', () => {
    st.view = 'home';
    st.sel = null;
    st.sheet = false;
    st.catalog = false;
    render();
  });
  $('scoreName').addEventListener('click', () => select([]));
  // minutes, any amount above zero (1.5 is a minute and a half)
  $('lengthIn').addEventListener('change', () => {
    const v = Number($('lengthIn').value) * 60;
    if (!Number.isFinite(v) || v <= 0) {
      render();
      return;
    }
    mutate(() => K.set(S, root(), 'length', Math.round(v)));
  });
  $('play').addEventListener('click', () => playObject(root(), []));
  $('plus').addEventListener('click', () => {
    if (st.sheet) {
      st.sheet = false;
      st.catalog = true;
    } else st.catalog = !st.catalog;
    render();
  });
  bindPointer(
    $('notation'),
    (t) => {
      const n = closest(t, '[data-path]');
      return n ? { node: n, source: { path: pathOf(n) } } : null;
    },
    (src) => {
      if ('path' in src) select(src.path);
    },
  );
  $('canvas').addEventListener('click', (e) => {
    if (!closest(e.target, '[data-path]') && st.sel) clearSel();
  });
  bindPointer(
    $('strip'),
    (t) => {
      const n = closest(t, '[data-proto]');
      const proto = n?.dataset['proto'];
      return n && proto ? { node: n, source: { proto } } : null;
    },
    (src) => {
      if ('proto' in src) addFromCatalog(src.proto);
    },
  );
  document.addEventListener('keydown', (e) => {
    if (playerOpen() && e.key === 'Escape') {
      closePlayer();
      return;
    }
    if (st.view !== 'editor' || B.instrumentOpen() || playerOpen()) return;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !closest(e.target, 'input,textarea')) {
      e.preventDefault();
      doUndo();
      return;
    }
    if (closest(e.target, 'input,select,textarea')) return;
    if (e.key === 'Escape') {
      if (st.sheet) st.sheet = false;
      else if (st.catalog) st.catalog = false;
      else if (st.sel) st.sel = null;
      render();
    }
    if (e.key === 'Backspace' || e.key === 'Delete') deleteSelected();
  });
  landscape.addEventListener('change', render);
  render();
  if (wasDamaged()) toast('Some kept scores could not be read. A copy of everything was kept in this browser.');
}
