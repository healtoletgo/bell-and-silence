// The boundary for what a phone does beside the sound, a plugin of its own (SitPlugin): as native.ts,
// whose `playing` carries what is to come. Here:
// - doNotDisturb({ ask }): whether the app may hush the phone: 'unavailable', 'ask', 'on', 'off'; with
//   `ask`, Android tells the person what it does and opens its page, and it answers on their return
// - motor(): what the phone's motor can do: 'none', 'pulse' (on or off) or 'strength'
// - vibrate({ strike }): one strike now, by hand; it changes nothing that is to come
// - back: problem (as native.ts's) and note({ doing, error }): for the messages log, no card
import { Capacitor, registerPlugin } from '@capacitor/core';
import type { Feel } from './bells/feel.ts';
import { fail, noteError } from './dom.ts';
import { type Problem, problemError } from './native-problem.ts';

export type Motor = 'none' | 'pulse' | 'strength';
export type Access = 'unavailable' | 'ask' | 'on' | 'off';
interface SitPlugin {
  motor(): Promise<{ motor: Motor }>;
  vibrate(o: { strike: Feel }): Promise<void>;
  doNotDisturb(o: { ask: boolean }): Promise<{ state: Access }>;
  addListener(event: 'problem', fn: (e: Problem) => void): Promise<{ remove: () => Promise<void> }>;
  addListener(
    event: 'note',
    fn: (e: { doing: string; error: string }) => void,
  ): Promise<{ remove: () => Promise<void> }>;
}

const platform = Capacitor.getPlatform();
export const isAndroid = platform === 'android';
const plugin = isAndroid || platform === 'ios' ? registerPlugin<SitPlugin>('Sit') : null;

export const motorKind = async (): Promise<Motor> => (plugin ? (await plugin.motor()).motor : 'none');
export const doNotDisturb = async (ask: boolean): Promise<Access> =>
  plugin ? (await plugin.doNotDisturb({ ask })).state : 'unavailable';
export function vibrate(strike: Feel): void {
  plugin?.vibrate({ strike }).catch((err: unknown) => fail('vibrate', err));
}

export function installSitNative(): void {
  if (!plugin) return;
  plugin
    .addListener('problem', (e) => fail(e.doing, problemError(e)))
    .catch((err: unknown) => noteError("listen for the phone's own failures", err));
  plugin
    .addListener('note', (e) => noteError(e.doing, new Error(e.error)))
    .catch((err: unknown) => noteError("listen for the phone's own notes", err));
}
