// The boundary with the phone's health store, Apple Health or Health Connect (DESIGN.md, "Health"):
// native.ts's boundary, its calls about health. On the web and the computer each does nothing.
import { Capacitor, registerPlugin } from '@capacitor/core';
import { nativePlugin } from './native.ts';
import type * as T from './time/session.ts';

/** How one direction stands: not here; a Health Connect that cannot keep mindfulness sessions yet; to be installed or updated; not asked yet; allowed; not allowed; or, Apple's answer to a read, never told. */
export type HealthState = 'unavailable' | 'unsupported' | 'update' | 'ask' | 'on' | 'off' | 'unknown';
export interface Health {
  write: HealthState;
  read: HealthState;
  /** sessions older than 30 days: Android's own permission; an iPhone's is its read, never told */
  history: HealthState;
}
export const NO_HEALTH: Health = { write: 'unavailable', read: 'unavailable', history: 'unavailable' };

interface HealthPlugin {
  health(): Promise<Health>;
  connectHealth(): Promise<Health>;
  openHealth(): Promise<void>;
  /** what went wrong that no call was waiting to hear (HealthPlugin.kt): for the messages log */
  addListener(event: 'note', fn: (e: { doing: string; message: string; trace: string }) => void): Promise<unknown>;
  mindful(o: { session: string; about?: T.About; samples: T.Mindful[] }): Promise<void>;
  mindfulAbout(o: { session: string; about: T.About }): Promise<void>;
  /** other apps' mindfulness sessions, as they came: checked by the page (time/other.ts) */
  mindfulOthers(): Promise<unknown>;
}
// Android's is a plugin of its own (HealthPlugin.kt); the iPhone's is the shell's (Health.swift)
const plugin =
  Capacitor.getPlatform() === 'android' ? registerPlugin<HealthPlugin>('Health') : nativePlugin<HealthPlugin>();

export const healthState = async (): Promise<Health> => (plugin ? await plugin.health() : NO_HEALTH);
/** Ask to write and to read together (the system's sheet lets the person refuse either), or, where Health Connect must first be installed or updated, open Play's page. */
export const connectHealth = async (): Promise<Health> => (plugin ? await plugin.connectHealth() : NO_HEALTH);
/** Health Connect itself, where what is allowed is changed (Android alone). */
export const openHealth = async (): Promise<void> => {
  await plugin?.openHealth();
};
/** Hear what the shell has for the messages log. */
export const onHealthNote = async (heard: (doing: string, err: Error) => void): Promise<void> => {
  await plugin?.addListener('note', (e) => {
    const err = new Error(e.message);
    err.stack = e.trace;
    heard(e.doing, err);
  });
};
/** A session as Health keeps it: its whole set of samples, each saying what it was ([]: it is gone, and says nothing). Done once written. */
export const mindful = async (session: string, samples: T.Mindful[], about?: T.About): Promise<void> => {
  await plugin?.mindful(about ? { session, about, samples } : { session, samples });
};
/** What a session says, said again on its samples still in Health (one deleted there stays deleted). */
export const mindfulAbout = async (session: string, about: T.About): Promise<void> => {
  await plugin?.mindfulAbout({ session, about });
};
export const mindfulOthers = async (): Promise<unknown> => (plugin ? await plugin.mindfulOthers() : { sessions: [] });

/** What the health store is called here. */
export const healthName = (): string => (Capacitor.getPlatform() === 'android' ? 'Health Connect' : 'Apple Health');
