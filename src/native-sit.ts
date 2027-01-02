// The boundary for what a phone does beside the sound, a plugin of its own (SitPlugin): as native.ts,
// whose `playing` carries what is to come. Here:
// - doNotDisturb({ ask }): whether the app may hush the phone: 'unavailable', 'ask', 'on', 'off'; with
//   `ask`, Android tells the person what it does and opens its page, and it answers on their return
// - motor(): what the phone's motor can do: 'none', 'pulse' (on or off) or 'strength'
// - vibrate({ strike }): one strike now, by hand; it changes nothing that is to come
// - model(): which iPhone this is, in Apple's own word (iPhone18,1): iOS only
// - deviceVolume(): how loud the device itself is set, 0 to 1 (not the player's Volumes); back: deviceVolume
//   { level }, as it changes
// - output(): the name of what the sound goes to (Speaker, a pair of headphones); back: output { name }, as it changes
// - chooseOutput(): the system's own picker of it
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
  model(): Promise<{ model: string }>;
  deviceVolume(): Promise<{ level: number }>;
  output(): Promise<{ name: string }>;
  chooseOutput(): Promise<void>;
  addListener(event: 'deviceVolume', fn: (e: { level: number }) => void): Promise<{ remove: () => Promise<void> }>;
  addListener(event: 'output', fn: (e: { name: string }) => void): Promise<{ remove: () => Promise<void> }>;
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

/** Which iPhone this is (iPhone18,1); empty: not an iPhone, or not yet said. */
let model = '';
export const deviceModel = (): string => model;

/** Whether the device's own volume is all the way down; null: not known (a browser, a computer, or it could not be read). */
let silent: boolean | null = null;
const told: (() => void)[] = [];
/** Told each time the device's volume is heard again. */
export const onDeviceVolume = (f: () => void): number => told.push(f);
export const deviceSilent = (): boolean => silent === true;
function heard(level: unknown): void {
  silent = null;
  if (typeof level !== 'number' || !(level >= 0 && level <= 1))
    throw new Error(`the device’s volume came as ${String(level)}, not 0 to 1`);
  silent = level === 0;
  for (const f of told) f();
}
/** Read the device's volume again: as a practice starts, and as the app comes to the front. */
export function readDeviceVolume(): void {
  plugin
    ?.deviceVolume()
    .then((r) => heard(r.level))
    .catch((err: unknown) => {
      silent = null;
      noteError('read the device’s volume', err);
    });
}

/** What the phone's sound goes to, as it names it; null: not known. */
let output: string | null = null;
const outputTold: (() => void)[] = [];
export const deviceOutput = (): string | null => output;
export const onDeviceOutput = (f: () => void): number => outputTold.push(f);
function heardOutput(name: unknown): void {
  output = null;
  if (typeof name !== 'string') throw new Error(`the output came as ${String(name)}, not as a name`);
  output = name || null;
  for (const f of outputTold) f();
}
/** The system's own picker: headphones, hearing aids, speakers. */
export function chooseDeviceOutput(): void {
  plugin?.chooseOutput().catch((err: unknown) => fail('open the phone’s list of outputs', err));
}

export function installSitNative(): void {
  if (!plugin) return;
  plugin
    .output()
    .then((r) => heardOutput(r.name))
    .catch((err: unknown) => noteError('read where the sound goes', err));
  plugin
    .addListener('output', (e) => {
      try {
        heardOutput(e.name);
        // each output has a volume of its own
        readDeviceVolume();
      } catch (err) {
        noteError('hear the output change', err);
      }
    })
    .catch((err: unknown) => noteError('listen for the output', err));
  if (!isAndroid)
    plugin
      .model()
      .then((r) => {
        if (typeof r.model !== 'string') throw new Error(`the model came as ${String(r.model)}, not as a word`);
        model = r.model;
        for (const f of told) f();
      })
      .catch((err: unknown) => noteError('read which iPhone this is', err));
  plugin
    .addListener('problem', (e) => fail(e.doing, problemError(e)))
    .catch((err: unknown) => noteError('listen for the phone’s own failures', err));
  plugin
    .addListener('note', (e) => noteError(e.doing, new Error(e.error)))
    .catch((err: unknown) => noteError('listen for the phone’s own notes', err));
  plugin
    .addListener('deviceVolume', (e) => {
      try {
        heard(e.level);
      } catch (err) {
        noteError('hear the device’s volume change', err);
      }
    })
    .catch((err: unknown) => noteError('listen for the device’s volume', err));
}
