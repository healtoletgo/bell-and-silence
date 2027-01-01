// The phone's time zone, and what is said when a kept one cannot be read: once for each, in the log.
import { noteError } from '../dom.ts';
import type { Zones } from '../time/words.ts';

const told = new Set<string>();
const bad = (tz: string, why: Error): void => {
  if (told.has(tz)) return;
  told.add(tz);
  noteError('read a session’s time zone; its times are by this phone’s clock', why);
};
/** As it is now: a phone can change zones while the app runs. */
export const zones = (): Zones => ({ phone: new Intl.DateTimeFormat().resolvedOptions().timeZone, bad });
