// The desktop app's Shell, as the page sees it (src/native.ts reads it from the window): each call
// carried to the main process (shell.ts), and its requests and finds carried back. Nothing else of
// the shell reaches the page.
import { contextBridge, ipcRenderer } from 'electron';
import type { DesktopShell } from '../src/native.ts';

const shell: DesktopShell = {
  say: (o) => ipcRenderer.invoke('say', o),
  rest: () => ipcRenderer.invoke('rest'),
  find: (f) => {
    ipcRenderer.on('found', (_e, d: Parameters<typeof f>[0]) => f(d));
    return ipcRenderer.invoke('find');
  },
  serve: (answer) => {
    ipcRenderer.on('request', (_e, r: { n: number; path: '/window' | '/sync'; body: Uint8Array }) => {
      answer(r.path, r.body).then(
        (body) => ipcRenderer.send('answer', { n: r.n, body }),
        // quiet: a request refused is answered with no body, and no word of why
        () => ipcRenderer.send('answer', { n: r.n }),
      );
    });
    return ipcRenderer.invoke('serve');
  },
  post: (address, body) => ipcRenderer.invoke('post', address, body),
};
contextBridge.exposeInMainWorld('shell', shell);
