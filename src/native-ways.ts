// The native boundary's second file (native.ts is the first): the ways in, the shell's `Ways`
// plugin. On the web every call does nothing.
// - open { url }: a link arrived (a tag, widget, shortcut, tile, voice, another app); passed unread,
//   and kept until the page takes it
// - practices({ json }): every practice on Home (link.ts, Listed), latest played first, for what the
//   phone shows while the app is closed; sent at launch and whenever the app is put away
import { Capacitor, registerPlugin } from '@capacitor/core';
import { fail } from './dom.ts';
import type { Listed } from './link.ts';

interface WaysPlugin {
  practices(o: { json: string }): Promise<void>;
  addListener(event: 'open', fn: (e: { url: string }) => void): Promise<{ remove: () => Promise<void> }>;
}
const ways = Capacitor.isNativePlatform() ? registerPlugin<WaysPlugin>('Ways') : null;

export function installWays(hooks: { open: (url: string) => void; practices: () => Promise<Listed[]> }): void {
  if (!ways) return;
  ways
    .addListener('open', (e) => hooks.open(e.url))
    .catch((err: unknown) => fail('listen for links to your practices', err));
  const send = (): void => {
    hooks
      .practices()
      .then((list) => ways.practices({ json: JSON.stringify(list) }))
      .catch((err: unknown) => fail("update your phone's shortcuts", err));
  };
  // after the first paint, when the app is idle
  setTimeout(send, 3000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') send();
  });
}
