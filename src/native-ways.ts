// The native boundary's second file (native.ts is the first): the ways in, the shell's `Ways`
// plugin. On the web every call does nothing.
// - open { url }: a link arrived (a tag, widget, shortcut, tile, voice, another app); passed unread,
//   and kept until the page takes it
// - practices({ json }): every practice on Home (link.ts, Listed), latest played first, for what the
//   phone shows while the app is closed; sent at launch and whenever the app is put away
// - nfc() → { state }: 'none' (no NFC here), 'off', 'on'; writeTag({ url }) writes a tag, rejecting with
//   a code (link.ts, tagRefusal; 'declined': cancelled); cancelTag(); nfcSettings()
import { Capacitor, registerPlugin } from '@capacitor/core';
import { fail, noteError, toast } from './dom.ts';
import { Said } from './errors.ts';
import { type Listed, PLAY_LINK, tagRefusal } from './link.ts';

interface WaysPlugin {
  practices(o: { json: string }): Promise<void>;
  nfc(): Promise<{ state: 'none' | 'off' | 'on' }>;
  writeTag(o: { url: string }): Promise<void>;
  nfcSettings(): Promise<void>;
  addListener(
    event: 'problem',
    fn: (e: { doing: string; error: string; quiet?: boolean }) => void,
  ): Promise<{ remove: () => Promise<void> }>;
  addListener(event: 'open', fn: (e: { url: string }) => void): Promise<{ remove: () => Promise<void> }>;
}
const ways = Capacitor.isNativePlatform() ? registerPlugin<WaysPlugin>('Ways') : null;

/** Whether this device can write a tag at all (off counts: writing says so). Known once asked. */
export let canWriteTags = false;

/** Write a practice's link to a tag, and say how it went. `own`: one of yours, which only your devices have. */
export async function writeTag(id: string, name: string, own: boolean): Promise<void> {
  if (!ways) return;
  try {
    await ways.writeTag({ url: `${PLAY_LINK}${id}` });
    toast(own ? `Written. It starts “${name}” on your devices only.` : `Written. Tap the tag to start “${name}”.`);
  } catch (err) {
    const { code, data } = err as { code?: string; data?: { holds?: number; needs?: number } };
    if (code === 'declined') return noteError('write the tag', new Error('it was cancelled'));
    const why = tagRefusal(code, data);
    const settings = {
      label: 'Settings',
      run: () => {
        ways.nfcSettings().catch((e: unknown) => fail('open the NFC settings', e));
      },
    };
    fail('write the tag', why ? new Said(why, { cause: err }) : err, code === 'off' ? settings : undefined);
  }
}

export function installWays(hooks: { open: (url: string) => void; practices: () => Promise<Listed[]> }): void {
  if (!ways) return;
  ways
    .addListener('open', (e) => hooks.open(e.url))
    .catch((err: unknown) => fail('listen for links to your practices', err));
  const send = (): void => {
    hooks
      .practices()
      .then((list) => ways.practices({ json: JSON.stringify(list) }))
      .catch((err: unknown) => noteError('update your phone’s shortcuts', err));
  };
  ways
    .addListener('problem', (e) => (e.quiet ? noteError : fail)(e.doing, new Error(e.error)))
    .catch((err: unknown) => noteError('listen for the phone’s own failures', err));
  ways
    .nfc()
    .then(({ state }) => {
      canWriteTags = state !== 'none';
    })
    .catch((err: unknown) => noteError('ask the phone about NFC', err));
  // after the first paint, when the app is idle
  setTimeout(send, 3000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') send();
  });
}
