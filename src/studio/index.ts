// Bell & Silence: home, the score editor, the catalog, the property sheet and the player.
// The model is src/score; the bells are src/bells. DESIGN.md, v5.
import * as B from '../bells/index.ts';
import { $, blurTarget, closest, el, KEY_OWNERS, reason, timeEl, toast } from '../dom.ts';
import { ICONS, moonIcon, paintIcons, SUN_ICON } from '../icons.ts';
import * as K from '../score/index.ts';
import { onTheme, setTheme, theme } from '../theme.ts';
import { lenText, renderList } from './catalog.ts';
import { bindPointer } from './drag.ts';
import { deleteAt, openEditor, openScore, restoreAll, saveAt } from './edit.ts';
import { landscape, pathOf, renderHeader, renderNotation } from './notation.ts';
import { closePlayer, installPlayer, playerOpen, playObject } from './player.ts';
import { narrowTo, renderCatalog, renderCatalogList, renderSheet } from './sheet.ts';
import { baseOf, doc, doUndo, draftOf, isDraft, root, S, wasDamaged } from './store.ts';
import { setRender, sheetOpen, ui } from './ui.ts';

// ---------- home ----------
/** Home is the catalog's practices, pieces and bells: a tap opens one (a bell on the bell screen). */
function renderHome(): void {
  const cont = doc.root;
  const c = $('continue');
  // the draft last open, called what it is a draft of, with the dot of changes not saved
  c.hidden = !(cont && K.get(S, cont) && isDraft(cont) && K.isModified(S, cont));
  if (cont && !c.hidden) {
    c.textContent = '';
    const name = el('span', 'cname', `Continue ${K.resolve(S, baseOf(cont), 'name') || K.displayName(S, cont)}`);
    name.appendChild(el('span', 'dirty'));
    c.append(name, timeEl('span', 'clen', lenText(cont)));
    c.onclick = () => openEditor(cont);
  }
  renderList($('homeList'), {
    sections: ['practice', 'piece'],
    tap: (id) => openScore(id),
    changed: (id) => {
      const d = draftOf(id);
      return !!d && K.isModified(S, d);
    },
    plus: {
      practice: {
        title: 'A new practice: a bell, a silence that fills, a bell',
        tap: () => openScore('score:new-practice'),
      },
      piece: { title: 'A new piece, to put inside practices', tap: () => openScore('score:new-piece') },
    },
  });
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
  // the panel's room first, so the score is laid out in the room it has
  const paneled = ui.panel === 'catalog' || sheetOpen();
  $('editor').classList.toggle('paneled', paneled);
  try {
    renderHeader();
    ui.geometry = renderNotation();
    edgeCue();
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
  fitPanel();
  $('plus').setAttribute('aria-expanded', String(ui.panel === 'catalog'));
}
/** Upright, the open panel's height is the room it takes from the bottom of the score. */
function fitPanel(): void {
  const open = [$('sheet'), $('catalog')].find((p) => p.classList.contains('open'));
  $('editor').style.setProperty('--panel-h', `${open?.offsetHeight ?? 0}px`);
}
function select(path: number[]): void {
  ui.sel = path;
  ui.panel = 'sheet';
  // the panel takes its room as it slides up (or in); the score is scrolled once it has it
  const had = $('editor').classList.contains('paneled');
  render();
  reveal(path, had ? 0 : CALM_MS);
}
/** How long the panel takes to come in (the stylesheet's --calm), and a frame more. */
const CALM_MS = 600;
/** Scroll the selection into what shows of the score, now that the panel has taken its room. */
function reveal(path: number[], after = 0): void {
  if (!path.length) return;
  window.setTimeout(() => {
    if (ui.sel?.join('.') !== path.join('.')) return;
    const node = document.querySelector(`#canvas [data-path="${path.join('.')}"]`);
    node?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
  }, after);
}
function clearSel(): void {
  ui.sel = null;
  ui.panel = ui.panel === 'sheet' ? 'none' : ui.panel;
  render();
}

/** The switch on Home: the sun by day, a thin crescent moon by night (read at once as the moon); a tap fades to the other. */
function renderThemeSwitch(): void {
  const b = $('theme');
  const t = theme();
  b.innerHTML = t === 'day' ? SUN_ICON : moonIcon(0.15);
  const said = t === 'day' ? 'Day. Switch to night.' : 'Night. Switch to day.';
  b.title = said;
  b.setAttribute('aria-label', said);
}
/** Where the score runs on past what is shown (under a panel, or off the screen), that edge fades. */
function edgeCue(): void {
  const c = $('canvas');
  const across = landscape.matches;
  const at = across ? c.scrollLeft : c.scrollTop;
  const room = across ? c.scrollWidth - c.clientWidth : c.scrollHeight - c.clientHeight;
  c.classList.toggle('morebefore', at > 2);
  c.classList.toggle('moreafter', at < room - 2);
}
export function installStudio(): void {
  $('canvas').addEventListener('scroll', edgeCue, { passive: true });
  window.addEventListener('resize', edgeCue);
  paintIcons();
  renderThemeSwitch();
  $('theme').addEventListener('click', () => setTheme(theme() === 'day' ? 'night' : 'day'));
  // what is drawn in the theme follows it: the switch, and scene pictures in a sheet
  onTheme(() => {
    renderThemeSwitch();
    render();
  });
  setRender(render);
  installPlayer();
  $('back').addEventListener('click', () => {
    ui.view = 'home';
    ui.sel = null;
    ui.panel = 'none';
    render();
  });
  $('scoreName').addEventListener('click', () => select([]));
  $('play').addEventListener('click', () => playObject(root()));
  // More (…): a menu of what else can be done to the whole score
  const menu = $('moreMenu');
  const items = (): HTMLButtonElement[] => [...menu.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
  const openMenu = (open: boolean): void => {
    menu.hidden = !open;
    $('more').setAttribute('aria-expanded', String(open));
    if (open) items()[0]?.focus();
  };
  $('more').addEventListener('click', () => openMenu(!!menu.hidden));
  document.addEventListener('pointerdown', (e) => {
    if (!menu.hidden && !closest(e.target, '.emore')) openMenu(false);
  });
  menu.addEventListener('keydown', (e) => {
    const all = items();
    const at = all.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      all[(at + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length]?.focus();
    } else if (e.key === 'Escape' || e.key === 'Tab') {
      e.stopPropagation();
      openMenu(false);
      $('more').focus();
    }
  });
  menu.addEventListener('click', () => openMenu(false));
  // a draft's Restore: its changes go, with Undo
  $('restore').addEventListener('click', () => restoreAll([]));
  // a draft's Save as your own…: the title becomes the name it is kept under (the first free one,
  // chosen); Enter or ✓ keeps it, Esc leaves it a draft
  let naming: HTMLInputElement | null = null;
  let check: HTMLButtonElement | null = null;
  const stopNaming = (save: boolean): void => {
    const inp = naming;
    if (!inp) return;
    naming = null;
    inp.remove();
    check?.remove();
    check = null;
    $('scoreName').hidden = false;
    if (save) saveAt([], inp.value);
  };
  $('save').addEventListener('click', () => {
    if (naming) return;
    const title = $('scoreName');
    const inp = el('input', 'namefield');
    inp.type = 'text';
    inp.value = K.freeName(S, 'score', K.resolve(S, baseOf(root()), 'name') ?? '');
    inp.setAttribute('aria-label', 'Name to save it as');
    // as wide as the name in it, so Save stays under the pointer
    const fit = (): void => {
      inp.style.width = `${Math.max(4, inp.value.length + 1)}ch`;
    };
    fit();
    inp.addEventListener('input', fit);
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') stopNaming(true);
      if (e.key === 'Escape') {
        e.stopPropagation();
        stopNaming(false);
      }
    });
    inp.addEventListener('blur', () => stopNaming(false));
    title.hidden = true;
    const ok = el('button', 'iconbtn namecheck');
    ok.type = 'button';
    ok.innerHTML = ICONS.check;
    ok.setAttribute('aria-label', 'Keep it under this name');
    ok.title = 'Keep it under this name';
    ok.addEventListener('pointerdown', (e) => e.preventDefault()); // keep the field's focus: this press keeps it
    ok.addEventListener('click', () => stopNaming(true));
    title.after(inp, ok);
    check = ok;
    naming = inp;
    inp.focus();
    inp.select();
  });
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
    // the grip drags, and so does the selected object itself; a press anywhere else scrolls or selects
    (t) => {
      if (closest(t, '.grip')) return true;
      const n = closest(t, '[data-path]');
      return !!n && !!ui.sel && pathOf(n).join('.') === ui.sel.join('.');
    },
  );
  $('canvas').addEventListener('click', (e) => {
    if (!closest(e.target, '[data-path]') && ui.sel) clearSel();
  });
  $('csearch').addEventListener('input', renderCatalogList);
  // Esc in the search: its text goes, then the section it is narrowed to
  $('csearch').addEventListener('keydown', (e) => {
    const s = $('csearch');
    if (e.key === 'Escape' && !s.value && ui.narrow) {
      e.stopPropagation();
      narrowTo(null);
    } else if (e.key === 'Backspace' && !s.value && ui.narrow) narrowTo(null);
  });
  bindPointer(
    $('clist'),
    (t) => {
      const n = closest(t, '[data-proto]');
      const proto = n?.dataset['proto'];
      return n && proto ? { node: n, source: { proto } } : null;
    },
    // a tap on a row is its own click (see renderList)
    () => {},
  );
  document.addEventListener('keydown', (e) => {
    if (playerOpen() && e.key === 'Escape') {
      closePlayer();
      return;
    }
    if (ui.view !== 'editor' || playerOpen()) return;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !closest(e.target, 'input,select,textarea')) {
      e.preventDefault();
      doUndo();
      return;
    }
    if (e.key === 'Escape' && closest(e.target, 'input,select,textarea')) return blurTarget(e);
    if (e.key === 'Escape') {
      // Esc undoes one level: the open sheet, then the selection, then the editor itself (Back);
      // a bell ringing from its sheet is hushed as its sheet goes
      if (sheetOpen() && ui.sel && K.kindOf(S, K.at(S, root(), ui.sel) ?? '') === 'bell') B.hush();
      if (ui.panel !== 'none') ui.panel = 'none';
      else if (ui.sel) ui.sel = null;
      else ui.view = 'home';
      render();
    }
    if (closest(e.target, KEY_OWNERS)) return;
    if ((e.key === 'Backspace' || e.key === 'Delete') && ui.sel?.length) deleteAt(ui.sel);
    // Space strikes the bell whose sheet is open
    if (e.key === ' ' && sheetOpen() && ui.sel && K.kindOf(S, K.at(S, root(), ui.sel) ?? '') === 'bell') {
      e.preventDefault();
      B.strikeShown();
    }
  });
  landscape.addEventListener('change', render);
  // the score fits the canvas's width, so lay it out again when that changes (a window resized, or
  // first drawn before the page had a size), not only when the orientation turns
  let lastWidth = 0;
  new ResizeObserver(([e]) => {
    const w = Math.round(e?.contentRect.width ?? 0);
    if (!w || w === lastWidth) return;
    lastWidth = w;
    render();
  }).observe($('canvas'));
  // a sheet grows and shrinks (More opened, a list longer): its room follows
  const panels = new ResizeObserver(fitPanel);
  panels.observe($('sheet'));
  panels.observe($('catalog'));
  render();
  if (wasDamaged()) toast('Some kept scores could not be read. A copy of everything was kept in this browser.');
}
