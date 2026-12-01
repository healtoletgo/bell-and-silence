// Apple Health: each session, once final, written as mindful minutes (native.ts mindful); a session
// deleted, its minutes gone. Written in one place: what is kept is heard, with what was kept before,
// and only what changes what Health holds is sent (a note written, a rename, a checkpoint are not):
// a session newly final, or with stretches it did not have, or deleted. A write Health refuses (the
// phone locked, as when a session ends in a pocket) is kept to send again when the app is back.
// Nothing is read from Health yet. DESIGN.md, "Health".
import { fail, toast } from '../dom.ts';
import { connectHealth, type HealthState, healthState, mindful } from '../native.ts';
import { everything, onKept } from '../time/db.ts';
import * as T from '../time/session.ts';

/** Sessions whose writing Health refused, to send again: kept across launches. */
const PENDING = 'bellsilence.health.pending';
const pending = (): Set<string> => new Set(JSON.parse(localStorage.getItem(PENDING) ?? '[]') as string[]);
const setPending = (ids: Set<string>): void => {
  if (ids.size) localStorage.setItem(PENDING, JSON.stringify([...ids]));
  else localStorage.removeItem(PENDING);
};
/** What Health is to hold of a kept session: its samples, or none (deleted, or not final). */
const samplesOf = (k: T.Kept): T.Mindful[] => (T.isTombstone(k) ? [] : T.mindfulOf(k));

/** Send a session's set; refused, keep it to send again. Whether it was written. */
async function send(id: string, samples: T.Mindful[]): Promise<boolean> {
  try {
    await mindful(id, samples);
    const p = pending();
    if (p.delete(id)) setPending(p);
    return true;
  } catch {
    // quiet: Health refuses while the phone is locked; sent again when the app is back
    setPending(pending().add(id));
    return false;
  }
}
/** Send again what Health refused before; a refusal now (the app in front) is said. */
async function retry(): Promise<void> {
  const ids = pending();
  if (!ids.size) return;
  const kept = new Map((await everything()).map((k) => [k.id, k]));
  const sent: boolean[] = [];
  for (const id of ids) {
    const k = kept.get(id);
    sent.push(await send(id, k ? samplesOf(k) : []));
  }
  const refused = sent.filter((w) => !w).length;
  if (refused) fail('write to Apple Health', new Error(`${refused} session${refused === 1 ? '' : 's'} not written`));
}

/** Hear what is kept, and, when the app is back, the state of Health (`changed`) and what is still to send. */
export function installHealth(changed: (s: HealthState) => void): void {
  onKept((k, was) => {
    const before = was && !T.isTombstone(was) ? was : null;
    const deleted = T.isTombstone(k) && !!before;
    const grew =
      !T.isTombstone(k) &&
      k.how !== null &&
      (!before || before.how === null || before.stretches.length < k.stretches.length);
    if (deleted || grew) send(k.id, samplesOf(k)).catch((err: unknown) => fail('write to Apple Health', err));
  });
  const look = (): void => {
    healthState()
      .then((s) => {
        changed(s);
        return s === 'on' ? retry() : undefined;
      })
      .catch((err: unknown) => fail('ask Apple Health', err));
  };
  look();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') look();
  });
}
/**
 * Apple Health, from Home's ⋯, as it is now (asked again: it may have been changed in Settings): not
 * asked yet, it asks (Apple Health's own sheet), then writes every session already played, once;
 * asked, it says where the choice is changed (Health's own settings).
 */
export function healthChosen(changed: (s: HealthState) => void): void {
  (async () => {
    const now = await healthState();
    changed(now);
    if (now === 'on') {
      toast('Your sessions go to Apple Health. To stop, Settings › Health › Data Access & Devices.');
      return;
    }
    if (now === 'off') {
      toast('Allow Bell & Silence in Settings › Health › Data Access & Devices.');
      return;
    }
    if (now !== 'ask') return;
    const s = await connectHealth();
    changed(s);
    if (s !== 'on') return;
    const all = (await everything()).filter((k): k is T.Session => !T.isTombstone(k) && k.how !== null);
    const written = await Promise.all(all.map((x) => send(x.id, T.mindfulOf(x))));
    const refused = written.filter((w) => !w).length;
    toast(
      refused
        ? `${refused} of your sessions are not in Apple Health yet; they go when it lets them.`
        : 'Your sessions are in Apple Health as mindful minutes.',
    );
  })().catch((err: unknown) => fail('connect Apple Health', err));
}
