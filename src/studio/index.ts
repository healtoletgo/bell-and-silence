// Bell & Silence: home, the score editor, the catalog, the property sheet and the player.
// The model is src/score; the bells are src/bells. DESIGN.md, v5.
import * as B from '../bells/index.ts';
import { $, blurTarget, closest, el, KEY_OWNERS, reason, toast } from '../dom.ts';
import * as K from '../score/index.ts';
import { bindPointer } from './drag.ts';
import { addFromCatalog, deleteAt, openEditor } from './edit.ts';
import { landscape, pathOf, renderHeader, renderNotation } from './notation.ts';
import { closePlayer, installPlayer, playerOpen, playObject } from './player.ts';
import { renderCatalog, renderSheet } from './sheet.ts';
import { bellCatalog, doc, doUndo, lengthOf, mutate, root, S, wasDamaged } from './store.ts';
import { setRender, ui } from './ui.ts';

// ---------- home ----------
function scoreLenText(id: string): string {
  return K.isElastic(S, id) ? K.fmtLen(lengthOf(id)) : K.fmtRange(K.range(S, id));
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
  const cont = doc.root;
  if (cont && K.get(S, cont) && !K.isCatalog(S, cont) && K.isModified(S, cont))
    row(cont, 'cont', () => openEditor(cont));
  const scores = (objs: Record<string, K.Obj>): string[] =>
    Object.values(objs)
      .filter((o) => o.catalog && K.kindOf(S, o.id) === 'score')
      .map((o) => o.id);
  // built-in pieces (scores with no length of their own) are building blocks in the catalog, not practices
  const practice = (id: string): boolean => !!S.user[id] || K.obj(S, id).own.length !== undefined;
  for (const id of scores(S.user).concat(scores(S.builtin)).filter(practice))
    row(id, S.user[id] ? 'kept' : null, () => openEditor(K.instantiate(S, id)));
}

// ---------- the editor ----------
function render(): void {
  $('home').hidden = ui.view !== 'home';
  $('editor').hidden = ui.view !== 'editor';
  if (ui.view === 'home') {
    renderHome();
    return;
  }
  if (!doc.root || !K.get(S, doc.root)) {
    ui.view = 'home';
    render();
    return;
  }
  try {
    renderHeader();
    ui.geometry = renderNotation();
  } catch (err) {
    // a score kept before a limit existed: say so, and leave the way back open
    $('notation').textContent = '';
    toast(`Could not lay out this score: ${reason(err)}.`, {
      label: 'Undo',
      run: doUndo,
    });
  }
  renderCatalog();
  renderSheet();
  $('plus').setAttribute('aria-expanded', String(ui.panel === 'catalog'));
}
function select(path: number[]): void {
  ui.sel = path;
  ui.panel = 'sheet';
  ui.keeping = false;
  render();
}
function clearSel(): void {
  ui.sel = null;
  ui.panel = ui.panel === 'sheet' ? 'none' : ui.panel;
  ui.keeping = false;
  render();
}

export function installStudio(): void {
  setRender(render);
  B.setCatalog(bellCatalog);
  installPlayer();
  $('openBells').addEventListener('click', B.openInstrument);
  $('back').addEventListener('click', () => {
    ui.view = 'home';
    ui.sel = null;
    ui.panel = 'none';
    render();
  });
  $('scoreName').addEventListener('click', () => select([]));
  // minutes, any amount above zero (1.5 is a minute and a half)
  $('lengthIn').addEventListener('change', () => {
    const v = Math.round(Number($('lengthIn').value) * 60);
    if (!Number.isFinite(v) || v <= 0) {
      render();
      return;
    }
    mutate(() => K.set(S, root(), 'length', { min: v, max: v }));
  });
  $('play').addEventListener('click', () => playObject(root()));
  $('plus').addEventListener('click', () => {
    ui.panel = ui.panel === 'catalog' ? 'none' : 'catalog';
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
    if (!closest(e.target, '[data-path]') && ui.sel) clearSel();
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
    if (ui.view !== 'editor' || B.instrumentOpen() || playerOpen()) return;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !closest(e.target, 'input,select,textarea')) {
      e.preventDefault();
      doUndo();
      return;
    }
    if (e.key === 'Escape' && closest(e.target, 'input,select,textarea')) return blurTarget(e);
    if (e.key === 'Escape') {
      // Esc undoes one level: the open sheet, then the selection, then the editor itself (Back)
      if (ui.panel !== 'none') ui.panel = 'none';
      else if (ui.sel) ui.sel = null;
      else ui.view = 'home';
      render();
    }
    if (closest(e.target, KEY_OWNERS)) return;
    if ((e.key === 'Backspace' || e.key === 'Delete') && ui.sel?.length) deleteAt(ui.sel);
  });
  landscape.addEventListener('change', render);
  render();
  if (wasDamaged()) toast('Some kept scores could not be read. A copy of everything was kept in this browser.');
}
