// The boundary with the phone's health store, Apple Health or Health Connect (DESIGN.md, "Health"):
// native.ts's boundary, its calls about health. On the web and the computer each does nothing.
import { Capacitor, registerPlugin } from '@capacitor/core';
import { nativePlugin } from './native.ts';
import type * as T from './time/session.ts';

/** How one direction stands: not here; Health Connect to be installed or updated; not asked yet; allowed; not allowed; or, Apple's answer to a read, never told. */
export type HealthState = 'unavailable' | 'update' | 'ask' | 'on' | 'off' | 'unknown';
export interface Health {
  write: HealthState;
  read: HealthState;
  /** Android: this phone's Health Connect cannot keep mindfulness sessions */
  why?: 'feature';
  /** Android: whether sessions older than 30 days can be read */
  history?: boolean;
}
export const NO_HEALTH: Health = { write: 'unavailable', read: 'unavailable' };

interface HealthPlugin {
  health(): Promise<Health>;
  connectHealth(o: { open?: boolean }): Promise<Health>;
  mindful(o: { session: string; about?: T.About; samples: T.Mindful[] }): Promise<void>;
  mindfulAbout(o: { session: string; about: T.About }): Promise<void>;
  /** other apps' mindfulness sessions, as they came: checked by the page (time/other.ts) */
  mindfulOthers(): Promise<unknown>;
}
// Android's is a plugin of its own (HealthPlugin.kt); the iPhone's is the shell's (Health.swift)
const plugin =
  Capacitor.getPlatform() === 'android' ? registerPlugin<HealthPlugin>('Health') : nativePlugin<HealthPlugin>();

export const healthState = async (): Promise<Health> => (plugin ? await plugin.health() : NO_HEALTH);
/** Ask to write and to read together (the system's sheet lets the person refuse either), or, where it cannot be asked, do what gets there: Play's page, or with `open`, Health Connect. */
export const connectHealth = async (open = false): Promise<Health> =>
  plugin ? await plugin.connectHealth({ open }) : NO_HEALTH;
/** A session as Health keeps it: its whole set of samples, each saying what it was ([]: it is gone, and says nothing). Done once written. */
export const mindful = async (session: string, samples: T.Mindful[], about?: T.About): Promise<void> => {
  await plugin?.mindful(about ? { session, about, samples } : { session, samples });
};
/** What a session says, said again on its samples still in Health (one deleted there stays deleted). */
export const mindfulAbout = async (session: string, about: T.About): Promise<void> => {
  await plugin?.mindfulAbout({ session, about });
};
export const mindfulOthers = async (): Promise<unknown> => (plugin ? await plugin.mindfulOthers() : { sessions: [] });
