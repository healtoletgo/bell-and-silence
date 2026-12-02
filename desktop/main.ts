// The app on the desktop (macOS, Windows): the site (dist/site) in a native window. Nothing in src
// knows it is here; the window, the menu and the app's life are the shell's. The window has no
// title bar of its own: the page's top bars are it. Its controls float over the page (the web's
// Window Controls Overlay, which the page reads to keep clear of them and to drag the window by),
// and on Windows their strip takes the page's colour at the top (theme-color, as the page says it).
// Linux keeps its title bar.
import { join, sep } from 'node:path';
import { app, BrowserWindow, Menu, session, shell } from 'electron';
// Day's page colour shows before the first paint (Night's is set by the page itself)
import { CLOUD } from '../src/mark.ts';
import { installShell } from './shell.ts';

/** The title bar's band: the page's first row of buttons (44px) with the window's 20px inset above
 *  and below, as the page keeps from the window's other edges; the page centres that row in it. */
const BAND = 84;
/** The window controls' symbols on Day's ground and on Night's (styles.css --ink). */
const INK_DAY = '#2b3527';
const INK_NIGHT = '#f3eee4';
/** Whether a CSS colour (#rrggbb or rgb(r, g, b)) is light, so dark symbols read on it. */
function light(colour: string): boolean {
  const n = colour.startsWith('#')
    ? [1, 3, 5].map((i) => Number.parseInt(colour.slice(i, i + 2), 16))
    : (colour.match(/\d+(\.\d+)?/g) ?? []).slice(0, 3).map(Number);
  const [r = 0, g = 0, b = 0] = n;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 140;
}

/** The page, beside this file in the packaged app (dist/desktop-main/main.cjs → dist/site). */
const PAGE = join(__dirname, '..', 'site', 'index.html');

/** The window, while it is open: its page answers the shell's requests. */
let shown: BrowserWindow | null = null;

function open(): void {
  // the sync folder the person chose stays allowed across launches (a browser asks again; the app
  // need not). Only the file system is answered so: nothing else the page checks for is allowed
  session.defaultSession.setPermissionCheckHandler((_wc, permission) => permission === 'fileSystem');
  // Chromium keeps the page out of ~/Library; iCloud Drive lives there (Mobile Documents), and is
  // where a sync folder is most likely chosen: that one place is let in, the rest kept out
  session.defaultSession.on('file-system-access-restricted', (_e, d, answer) =>
    answer(d.path.startsWith(join(app.getPath('home'), 'Library', 'Mobile Documents', sep)) ? 'allow' : 'deny'),
  );
  const win = new BrowserWindow({
    width: 1100,
    height: 780,
    minWidth: 360,
    minHeight: 560,
    title: 'Bell & Silence',
    backgroundColor: CLOUD,
    show: false,
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
      // the page's Shell (DESIGN.md, "Devices"): its one way to the network beyond the page
      preload: join(__dirname, 'preload.cjs'),
    },
    ...(process.platform === 'linux'
      ? {}
      : {
          titleBarStyle: 'hidden' as const,
          // macOS: the traffic lights centred in the band (their centre 8px below this), on one line with the page's first row
          trafficLightPosition: { x: 20, y: 34 }, // the page's header keeps the same 20px on its right (styles.css .ehead)
          titleBarOverlay: { height: BAND, color: CLOUD, symbolColor: INK_DAY },
        }),
  });
  // Windows: the controls' strip is the colour at the top of the page, its symbols readable on it
  win.webContents.on('did-change-theme-color', (_e, colour) => {
    if (process.platform !== 'win32' || !colour) return;
    win.setTitleBarOverlay({ color: colour, symbolColor: light(colour) ? INK_DAY : INK_NIGHT });
  });
  // links out (a credit, the guide's sources) open in the browser, never in the app's window
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('file://')) {
      e.preventDefault();
      if (url.startsWith('https://')) void shell.openExternal(url);
    }
  });
  win.once('ready-to-show', () => win.show());
  shown = win;
  win.on('closed', () => {
    shown = null;
  });
  void win.loadFile(PAGE);
}

// the menu: the platform's own (Quit, Close, Full Screen, Copy and Paste in fields), without
// Undo and Redo, so ⌘Z / Ctrl+Z reach the app's own Undo
Menu.setApplicationMenu(
  Menu.buildFromTemplate([
    ...(process.platform === 'darwin' ? [{ role: 'appMenu' as const }] : []),
    { role: 'fileMenu' },
    {
      label: 'Edit',
      submenu: [{ role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }],
    },
    { role: 'viewMenu' },
    { role: 'windowMenu' },
  ]),
);

app.setName('Bell & Silence');
void app.whenReady().then(() => {
  const stop = installShell(() => shown?.webContents ?? null);
  app.on('will-quit', stop);
  open();
});
// one window is the app: closing it quits, on macOS too (not left running with no window)
app.on('window-all-closed', () => app.quit());
