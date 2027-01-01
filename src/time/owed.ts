// What the phone's health store is still owed (DESIGN.md, "Health"): a session not written yet, to
// send again. The rules only: studio/health.ts keeps the list and sends it.

import type { Health, HealthState } from '../native-health.ts';
import type { Kept } from './session.ts';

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
/** How Health stands once disconnected: what the phone still allows is not used, so it is as never
 * asked, and + offers it. */
export function unasked(h: Health): Health {
  const not = (s: HealthState): HealthState => (s === 'on' || s === 'off' || s === 'unknown' ? 'ask' : s);
  return { write: not(h.write), read: not(h.read), history: not(h.history) };
}

/** What is owed, as kept: what to send of each, and the ids owed that are not kept here at all. These
 * are never sent as deletions (a real one leaves its tombstone): Health's may be the last copy. */
export function toSend(
  owed: ReadonlyMap<string, Owed>,
  kept: ReadonlyMap<string, Kept>,
): { send: [Kept, Owed][]; lost: string[] } {
  const send: [Kept, Owed][] = [];
  const lost: string[] = [];
  for (const [id, what] of owed) {
    const k = kept.get(id);
    if (k) send.push([k, what]);
    else lost.push(id);
  }
  return { send, lost };
}
