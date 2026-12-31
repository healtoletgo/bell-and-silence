// Bell & Silence: Home (the catalog), Time, the score editor, its sheets and the player.
// The model is src/score; the bells are src/bells. DESIGN.md, v5.

import * as B from '../bells/index.ts';
import { $, blurTarget, CALM_MS, closest, fail, KEY_OWNERS, revealIn, slide } from '../dom.ts';
import { setKnown } from '../failure.ts';
import { ICONS, moonIcon, paintIcons, SUN_ICON } from '../icons.ts';
import { appKind } from '../native.ts';
import { type Health, NO_HEALTH } from '../native-health.ts';
import * as K from '../score/index.ts';
import { onTheme, setTheme, theme, themeColor } from '../theme.ts';
import { installAbout, showAbout } from './about.ts';
import { canSync, installDevices, syncPressed } from './devices.ts';
import { bindPointer } from './drag.ts';
import { deleteAt, showOpen } from './edit.ts';
import { healthChecked, healthChosen, healthName, healthSaid, installHealth } from './health.ts';
import { renderHome, showDevices, showHome } from './home.ts';
import { hourIcon } from './look.ts';
import { back, go, installNav, leaveGone } from './nav.ts';
import { editorView, landscape, pathOf, renderNotation } from './notation.ts';
import { closePlayer, installPlayer, pauseByBack, playerOpen, playingNow, strike } from './player.ts';
import { renderPractice } from './practice.ts';
import {
  type MenuItem,
  moreMenu,
  narrowTo,
  renderCatalog,
  renderCatalogList,
  renderHeader,
  renderSheet,
} from './sheet.ts';
import { installSit, sitItems } from './sit.ts';
import { namesGiven } from './state.ts';
import { damageNote, doc, doUndo, paintUndo, renameSessions, S } from './store.ts';
import {
  closeSheet,
  goToNow,
  installTime,
  noteTimeScroll,
  redrawTime,
  renderTime,
  showTime,
  timeAcross,
} from './time.ts';
import { exportEverything, importFile } from './transfer.ts';
import { selectable, setRender, sheetOpen, ui } from './ui.ts';

/** The bell shown in the editor, if any: the open page's, or the open sheet's. */
function shownBell(): string | null {
  if (ui.view !== 'editor' || !doc.root) return null;
  if (K.kindOf(S, doc.root) === 'bell') return doc.root;
  const id = sheetOpen() && ui.sel ? K.at(S, doc.root, ui.sel) : null;
  return id && K.kindOf(S, id) === 'bell' ? id : null;
}

// ---------- the editor ----------
function render(): void {
  $('home').hidden = ui.view !== 'home';
  $('editor').hidden = ui.view !== 'editor';
  $('time').hidden = ui.view !== 'time';
  $('practice').hidden = ui.view !== 'practice';
  $('about').hidden = ui.view !== 'about';
  // a page without a sky says its own colour again
  themeColor();
  if (ui.view === 'about') return;
  if (ui.view === 'home') {
    paintUndo($('homeUndo'));
    renderTimeButton();
    renderHome();
    return;
  }
  if (ui.view === 'time') {
    renderTime();
    fitPanel();
    return;
  }
  if (!doc.root || !K.get(S, doc.root)) {
    // what was open is gone: back to where it was opened from
    leaveGone();
    return;
  }
  if (ui.view === 'practice') {
    renderPractice();
    return;
  }
  // anything but a score opened (a bell) is its page alone: no notation, nothing to add into it
  const whole = K.kindOf(S, doc.root) === 'score';
  $('editor').classList.toggle('alone', !whole);
  if (!whole) {
    ui.sel = null;
    ui.panel = 'none';
    $('editor').classList.remove('paneled');
    renderHeader();
    renderCatalog();
    slide($('sheet'), false);
    fitPanel();
    return;
  }
  // the panel's room first, so the score is laid out in the room it has
  const paneled = ui.panel === 'catalog' || sheetOpen();
  $('editor').classList.toggle('paneled', paneled);
  try {
    renderHeader();
    ui.geometry = renderNotation(editorView());
    edgeCue();
  } catch (err) {
    // a score kept before a limit existed: say so, and leave the way back open
    $('notation').textContent = '';
    fail(['work out the times of', K.displayName(S, doc.root)], err, { label: 'Undo', run: doUndo });
  }
  renderCatalog();
  renderSheet();
  fitPanel();
  $('plus').setAttribute('aria-expanded', String(ui.panel === 'catalog'));
}
/** Upright, the open panel's height is the room it takes from the bottom of the score. */
function fitPanel(): void {
  const shown = [$('sheet'), $('catalog')].find((p) => p.classList.contains('open'));
  $('editor').style.setProperty('--panel-h', `${shown?.offsetHeight ?? 0}px`);
  // Time's sheet, upright: its height; lowered, the head it is lowered to
  const ts = $('timeSheet');
  const h = ts.classList.contains('lowered')
    ? (ts.querySelector<HTMLElement>('.shead')?.offsetHeight ?? 0)
    : ts.offsetHeight;
  $('time').style.setProperty('--panel-h', `${h}px`);
}
function select(path: number[]): void {
  ui.sel = selectable(path);
  if (!ui.sel) return;
  ui.panel = 'sheet';
  // the panel takes its room as it slides up (or in); the score is scrolled once it has it
  const had = $('editor').classList.contains('paneled');
  render();
  reveal(path, had ? 0 : CALM_MS);
}
/** Scroll the selection into what shows of the score, now that the panel has taken its room. */
function reveal(path: number[], after = 0): void {
  if (!path.length) return;
  window.setTimeout(() => {
    if (ui.sel?.join('.') !== path.join('.')) return;
    revealIn($('canvas'), document.querySelector(`#canvas [data-path="${path.join('.')}"]`), [
      $('sheet'),
      $('catalog'),
    ]);
  }, after);
}
function clearSel(): void {
  ui.sel = null;
  ui.panel = ui.panel === 'sheet' ? 'none' : ui.panel;
  render();
}

/** Home's Time button: an ensō with one gold hand at the hour, drawn again every 15 minutes and whenever Home shows. */
function renderTimeButton(): void {
  const b = $('timeBtn');
  b.innerHTML = hourIcon(new Date());
  b.title = 'Time';
  b.setAttribute('aria-label', 'Time');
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
/** The privacy page (src/privacy.html, built to the site's privacy/). */
const PRIVACY_PAGE = 'https://bell.healtoletgo.com/privacy/';
export function installStudio(): void {
  $('canvas').addEventListener('scroll', edgeCue, { passive: true });
  window.addEventListener('resize', () => {
    edgeCue();
    if (ui.view === 'home' || ui.view === 'practice') render();
  });
  paintIcons();
  renderTimeButton();
  window.setInterval(() => {
    if (ui.view === 'home') renderTimeButton();
  }, 15 * 60_000);
  $('timeBtn').addEventListener('click', () => go({ view: 'time', sel: null }));
  $('timeBack').addEventListener('click', back);
  $('homeUndo').addEventListener('click', doUndo);
  // what is kept, carried out and in: everything, as one file; any such file (or a bell file), merged
  // in; and, where there is Apple Health, the sessions written there (health.ts)
  let homeMore = moreMenu([]);
  $('timeBtn').after(homeMore);
  let health: Health = NO_HEALTH;
  const homeMenu = (): void => {
    const toNight = theme() === 'day';
    const items: MenuItem[] = [
      {
        label: toNight ? 'Night' : 'Day',
        title: toNight ? 'Switch to night' : 'Switch to day',
        can: true,
        icon: toNight ? moonIcon(0.15) : SUN_ICON,
        run: () => setTheme(toNight ? 'night' : 'day'),
      },
      {
        label: 'Export everything',
        title: 'Your things, your sessions and the files they use, as one file',
        can: true,
        icon: ICONS.export,
        run: exportEverything,
      },
      {
        label: 'Import',
        title: 'A Bell & Silence file, merged in; or a bell file',
        can: true,
        icon: ICONS.import,
        run: () => importFile(() => (ui.view === 'time' ? redrawTime() : render())),
      },
    ];
    if (health.write !== 'unavailable' || health.read !== 'unavailable')
      items.push({
        label: healthName(),
        title: 'Your sessions written there, and other apps’ shown on Time',
        can: true,
        checked: healthChecked(health),
        icon: ICONS.heart,
        run: () => healthChosen(healthChanged),
      });
    items.push(...sitItems(homeMenu));
    // your devices, kept in step when they meet; a browser syncs on a press, once it knows a native device
    items.push({
      label: 'Devices',
      title: 'Your copies of Bell & Silence, kept in step when they meet',
      can: true,
      icon: ICONS.devices,
      run: showDevices,
    });
    if (canSync())
      items.push({
        label: 'Sync',
        title: 'Everything kept in step with your other devices',
        can: true,
        icon: ICONS.sync,
        run: syncPressed,
      });
    // what the app keeps, and where: the site's page, opened outside the app (the shells open an
    // https window in the system's browser)
    items.push({
      label: 'Privacy',
      title: 'What the app keeps, and where',
      can: true,
      icon: ICONS.privacy,
      run: () => window.open(PRIVACY_PAGE, '_blank', 'noopener'),
    });
    items.push({
      label: 'About',
      title: 'Which version this is, and where its words, letters and stars come from',
      can: true,
      icon: ICONS.about,
      run: () => go({ view: 'about' }),
    });
    const next = moreMenu(items);
    homeMore.replaceWith(next);
    homeMore = next;
  };
  const healthChanged = (s: Health): void => {
    health = s;
    homeMenu();
  };
  homeMenu();
  installHealth(healthChanged);
  installSit(homeMenu);
  // what came in from your other devices, drawn; not under the typing (a session's notes): once it is left
  let waiting = false;
  const drawn = (): void => {
    const typing = document.activeElement;
    if (closest(typing, 'input,textarea,[contenteditable]') && typing instanceof HTMLElement) {
      if (!waiting) {
        waiting = true;
        typing.addEventListener(
          'focusout',
          () => {
            waiting = false;
            drawn();
          },
          { once: true },
        );
      }
      return;
    }
    render();
    if (ui.view === 'time') redrawTime();
  };
  installDevices(drawn, homeMenu);
  $('toNow').addEventListener('click', goToNow);
  // what is drawn in the theme follows it: the switch, and scene pictures in a sheet
  onTheme(() => {
    homeMenu();
    render();
  });
  setRender(render);
  installPlayer();
  installTime();
  installAbout();
  setKnown({
    screen: () => ui.view,
    app: () => [appKind(), healthSaid()].filter(Boolean).join(', '),
    practice: playingNow,
    names: namesGiven,
  });
  // sessions naming a score by its id before version 7 are renamed with it (once; again if cut short)
  renameSessions().catch((err: unknown) => fail('rename the sessions', err));
  installNav({
    show: (p) => {
      // a score gone since is left by the drawing (render)
      if (p.view === 'editor' || p.view === 'practice') showOpen(p.view, p.root);
      else {
        ui.sel = null;
        ui.panel = 'none';
        if (p.view === 'time') showTime(p.sel);
        else if (p.view === 'about') showAbout();
        else showHome();
      }
    },
    leavePlayer: closePlayer,
    pausePlayer: pauseByBack,
    playerOpen,
  });
  // the site's /about/ opens the app here
  if (location.hash === '#about') {
    history.replaceState(history.state, '', location.pathname + location.search);
    if (ui.view !== 'about') go({ view: 'about' });
  }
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
      pauseByBack();
      return;
    }
    if (playerOpen()) return;
    // Undo works wherever the change was made, from Home as from the editor
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !closest(e.target, 'input,select,textarea')) {
      e.preventDefault();
      doUndo();
      return;
    }
    if (ui.view === 'time' && e.key === 'Escape') {
      if (closest(e.target, 'input,select,textarea')) return blurTarget(e);
      // Esc undoes one level: a page over the catalog, then Time itself (Back)
      if (!closeSheet()) back();
      return;
    }
    if ((ui.view === 'practice' || ui.view === 'about') && e.key === 'Escape') {
      if (closest(e.target, 'input,select,textarea')) return blurTarget(e);
      return back();
    }
    if (ui.view !== 'editor') return;
    if (e.key === 'Escape' && closest(e.target, 'input,select,textarea')) return blurTarget(e);
    if (e.key === 'Escape') {
      // Esc undoes one level: the open sheet, then the selection, then the editor itself (Back);
      // a bell ringing from its sheet is hushed as its sheet goes
      if (shownBell()) B.hush();
      if (ui.panel !== 'none') ui.panel = 'none';
      else if (ui.sel) ui.sel = null;
      else return back();
      render();
    }
    if (closest(e.target, KEY_OWNERS)) return;
    if ((e.key === 'Backspace' || e.key === 'Delete') && ui.sel?.length) deleteAt(ui.sel);
    // Space strikes the bell shown: its sheet's, or the page's
    const bell = shownBell();
    if (e.key === ' ' && bell) {
      e.preventDefault();
      strike(bell);
    }
  });
  // turned: drawn again once the window has its new size (the change can come before it does), what
  // was in the middle of the screen still in the middle
  $('timeCanvas').addEventListener('scroll', noteTimeScroll, { passive: true });
  $('canvas').addEventListener('scroll', noteScoreMiddle, { passive: true });
  landscape.addEventListener('change', () =>
    requestAnimationFrame(() => {
      if (document.documentElement.classList.contains('typing')) return;
      if (ui.view === 'time') redrawTime();
      else if (ui.view !== 'editor') render();
      else {
        // the score is laid out again as the canvas settles at its new width: the place is set once
        // drawn, and again once settled; what scrolls meanwhile is not noted
        turning = true;
        render();
        keepScoreMiddle();
        window.setTimeout(() => {
          keepScoreMiddle();
          turning = false;
        }, 250);
      }
    }),
  );
  // a window resized on Home: its line is drawn to the window's size (and turned, where it now runs
  // the other way)
  let resized = 0;
  window.addEventListener('resize', () => {
    if (ui.view !== 'time') return;
    clearTimeout(resized);
    resized = window.setTimeout(redrawTime, 150);
  });
  installTyping();
  timeAcross.addEventListener('change', () => {
    if (ui.view === 'time') requestAnimationFrame(redrawTime);
  });
  // the score fits the canvas's width, so lay it out again when that changes (a window resized, or
  // first drawn before the page had a size), not only when the orientation turns
  let lastWidth = 0;
  new ResizeObserver(([e]) => {
    const w = Math.round(e?.contentRect.width ?? 0);
    if (!w || w === lastWidth) return;
    lastWidth = w;
    render();
  }).observe($('canvas'));
  // Home's line is drawn to its width: the sheet beside it takes its room after the first drawing
  // (and a window resized changes it), so it is drawn again when its width changes
  let lineWidth = 0;
  new ResizeObserver(([e]) => {
    const w = Math.round(e?.contentRect.width ?? 0);
    if (!w || w === lineWidth) return;
    const first = lineWidth === 0;
    lineWidth = w;
    if (!first && ui.view === 'time') redrawTime();
  }).observe($('timeCanvas'));
  // a sheet grows and shrinks (More opened, a list longer): its room follows
  const panels = new ResizeObserver(fitPanel);
  panels.observe($('sheet'));
  panels.observe($('catalog'));
  panels.observe($('timeSheet'));
  render();
  const damage = damageNote();
  if (damage) fail('read everything kept here', damage);
}

/** The score's place in the middle of the screen: the item there, and how far into its stretch of the
 * line. Kept as the score is scrolled, so a turn can put the same place in the middle. */
let scoreMiddle: { path: string; frac: number } | null = null;
/** How the score was drawn when its middle was noted: across or down. */
let scoreAcross = landscape.matches;
/** Turned, and the score not yet settled at its new size. */
let turning = false;
/** The middle of the canvas along the line, on the screen. */
function canvasMiddle(c: HTMLElement, across: boolean): number {
  const b = c.getBoundingClientRect();
  return across ? b.left + c.clientWidth / 2 : b.top + c.clientHeight / 2;
}
/** Scrolled: note what is in the middle. Not between a turn and the score drawn again. */
function noteScoreMiddle(): void {
  if (ui.view !== 'editor' || turning || landscape.matches !== scoreAcross) return;
  const c = $('canvas');
  const mid = canvasMiddle(c, scoreAcross);
  for (const n of c.querySelectorAll<HTMLElement>('.nrow[data-path]')) {
    const r = n.getBoundingClientRect();
    const a = scoreAcross ? r.left : r.top;
    const size = scoreAcross ? r.width : r.height;
    if (size > 0 && mid >= a && mid < a + size) {
      scoreMiddle = { path: n.dataset['path'] ?? '', frac: (mid - a) / size };
      return;
    }
  }
}
/** Drawn the other way: scroll so the place that was in the middle is in the middle again. */
function keepScoreMiddle(): void {
  scoreAcross = landscape.matches;
  const c = $('canvas');
  const m = scoreMiddle;
  const n = m && c.querySelector<HTMLElement>(`.nrow[data-path="${CSS.escape(m.path)}"]`);
  if (!m || !n) {
    noteScoreMiddle();
    return;
  }
  const r = n.getBoundingClientRect();
  const at = (scoreAcross ? r.left : r.top) + m.frac * (scoreAcross ? r.width : r.height);
  const by = at - canvasMiddle(c, scoreAcross);
  c.scrollBy(scoreAcross ? { left: by } : { top: by });
}

/**
 * Typing in a sheet (Home's or the score's): the keyboard takes most of the height, so the sheet takes
 * the whole screen that is left and what is under it is hidden. One class on <html> says so (the
 * stylesheet does the rest), and the layout is not turned by the short height while it is on.
 */
function installTyping(): void {
  const root = document.documentElement;
  const vv = window.visualViewport;
  const set = (): void => {
    root.style.setProperty('--vv-top', `${vv?.offsetTop ?? 0}px`);
    root.style.setProperty('--vv-h', `${vv?.height ?? window.innerHeight}px`);
  };
  const typingIn = (t: EventTarget | null): boolean => !!closest(t, '.sheet input,.sheet textarea');
  document.addEventListener('focusin', (e) => {
    if (!typingIn(e.target)) return;
    set();
    root.classList.add('typing');
  });
  document.addEventListener('focusout', (e) => {
    if (typingIn(e.target) && !typingIn(e.relatedTarget)) root.classList.remove('typing');
  });
  vv?.addEventListener('resize', () => {
    if (root.classList.contains('typing')) set();
  });
}
