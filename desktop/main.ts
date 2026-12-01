// The app on the desktop (macOS, Windows): the site (dist/site) in a native window. Nothing in src
// knows it is here; the window, the menu and the app's life are the shell's.
import { join } from 'node:path';
import { app, BrowserWindow, Menu, shell } from 'electron';

/** The page, beside this file in the packaged app (dist/desktop-main/main.cjs → dist/site). */
const PAGE = join(__dirname, '..', 'site', 'index.html');
/** Day's page colour: what shows before the first paint (Night's is set by the page itself). */
const PAGE_COLOUR = '#fbf9f4';

function open(): void {
  const win = new BrowserWindow({
    width: 1100,
    height: 780,
    minWidth: 360,
    minHeight: 560,
    title: 'Bell & Silence',
    backgroundColor: PAGE_COLOUR,
    show: false,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false },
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
  open();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) open();
  });
});
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
