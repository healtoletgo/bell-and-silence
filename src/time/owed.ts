// What the phone's health store is still owed (DESIGN.md, "Health"): a session not written yet, to
// send again. The rules only: studio/health.ts keeps the list and sends it.
import type { HealthState } from '../native-health.ts';

/** What of a session is owed: its whole set of samples, or only what it says. */
export type Owed = 'set' | 'about';
/** `id` owed `what`, added to the list: the whole set, once owed, stays (it says what it is too). */
export const oweInto = (m: Map<string, Owed>, id: string, what: Owed): Map<string, Owed> =>
  m.set(id, m.get(id) === 'set' ? 'set' : what);
/** A session kept, by how writing stands: sent now; owed, where Health Connect must first be
 * installed or updated; nothing, where it was never asked or there is no Health (allowing it writes
 * every session). A refusal is sent, so that it is owed with its reason. */
export const onSessionKept = (write: HealthState): 'send' | 'owe' | 'nothing' =>
  write === 'on' || write === 'off' ? 'send' : write === 'update' ? 'owe' : 'nothing';
