// Output: where this device's sound goes (its speaker, headphones, hearing aids), named as the system names it. On a phone
// the system's own picker chooses, and everything the system knows is in it. In the computer app the app chooses, from the
// computer's list, and keeps the choice on this computer. A browser gives the names only to a page that may use the
// microphone, which this app never asks for, so there it offers nothing and the computer's own setting stands.
import { setSink, sinkable } from './bells/audio.ts';
import { fail, noteError, toast } from './dom.ts';
import { shell } from './native.ts';
import { chooseDeviceOutput, deviceOutput, onDeviceOutput } from './native-sit.ts';

const KEY = 'bellsilence.output';
export interface Sink {
  id: string;
  name: string;
}
/** The computer's own choice, whatever it is then. */
export const SYSTEM: Sink = { id: '', name: 'System default' };

let sinks: Sink[] = [];
let chosen: Sink = SYSTEM;
const told: (() => void)[] = [];
/** Told as the output, or what there is to choose from, changes. */
export const onOutput = (f: () => void): number => told.push(f);
const tell = (): void => {
  for (const f of told) f();
};

/** The outputs the app itself can choose from; empty: it cannot (a phone's system does, or nothing does). */
export const outputs = (): readonly Sink[] => (sinks.length ? [SYSTEM, ...sinks] : []);
/** The name of the output in use; null: not known, or not to be chosen here. */
export const outputName = (): string | null => (sinks.length ? chosen.name : deviceOutput());
/** A phone's own picker. */
export const chooseOutput = chooseDeviceOutput;

/** In the computer app: play through this one, from now on. */
export async function playThrough(id: string): Promise<void> {
  const to = outputs().find((s) => s.id === id);
  if (!to) throw new Error(`there is no output ${id.slice(0, 12)} now`);
  await setSink(to.id);
  chosen = to;
  if (to.id) localStorage.setItem(KEY, JSON.stringify(to));
  else localStorage.removeItem(KEY);
  tell();
}

/** What was chosen here before; the system's when nothing was, or what was kept cannot be read (which is said). */
function kept(): Sink {
  const was = localStorage.getItem(KEY);
  if (was === null) return SYSTEM;
  try {
    const s = JSON.parse(was) as Partial<Sink>;
    if (typeof s.id === 'string' && s.id && typeof s.name === 'string') return { id: s.id, name: s.name };
    throw new Error('it has no id and name');
  } catch (err) {
    noteError('read the output you chose, so the sound goes to the system’s', err);
    localStorage.removeItem(KEY);
    return SYSTEM;
  }
}
/** The computer's outputs, read again: as the app opens, and as one comes or goes. */
async function read(): Promise<void> {
  const all = await navigator.mediaDevices.enumerateDevices();
  // the two that stand for the system's own choice are said once, as SYSTEM
  sinks = all
    .filter((d) => d.kind === 'audiooutput' && d.label && d.deviceId !== 'default' && d.deviceId !== 'communications')
    .map((d) => ({ id: d.deviceId, name: d.label }));
  const want = kept();
  const there = want.id === '' || sinks.some((s) => s.id === want.id);
  const to = there ? want : SYSTEM;
  if (to.id !== chosen.id) {
    await setSink(to.id);
    // it stays kept: when it is back, the sound goes to it again
    if (!there) toast(`${want.name} is gone. The sound now goes to the system’s own output.`);
  }
  chosen = to;
  tell();
}
export function installOutput(): void {
  onDeviceOutput(tell);
  if (!shell || !sinkable()) return;
  const again = (): void => {
    read().catch((err: unknown) => fail('read where the sound can go', err));
  };
  navigator.mediaDevices.addEventListener('devicechange', again);
  again();
}
