// Apple Health: each session, once final, written as mindful minutes (native.ts mindful); a session
// deleted, its minutes gone. Written in one place: what is kept is heard, with what was kept before,
// and only what changes what Health holds is sent (a checkpoint is not): a session newly final, or
// with stretches it did not have, or deleted, as its whole set; what it says changed (its notes, its
// rating), said again on what is still in Health (a sample deleted there stays deleted). A write
// Health refuses (the phone locked, as when a session ends in a pocket) is kept to send again when
// the app is back.
// Nothing is read from Health yet. DESIGN.md, "Health".
import { fail, toast } from '../dom.ts';
import { connectHealth, type HealthState, healthState, mindful, mindfulAbout } from '../native.ts';
import { everything, onKept } from '../time/db.ts';
import * as T from '../time/session.ts';

/** Sessions whose writing Health refused, to send again, and what was refused: the whole set, or
 * only what it says (the whole set wins: it says it too). Kept across launches. */
type Owed = 'set' | 'about';
const PENDING = 'bellsilence.health.owed';
const owed = (): Map<string, Owed> =>
  new Map(Object.entries(JSON.parse(localStorage.getItem(PENDING) ?? '{}') as Record<string, Owed>));
const setOwed = (m: Map<string, Owed>): void => {
  if (m.size) localStorage.setItem(PENDING, JSON.stringify(Object.fromEntries(m)));
  else localStorage.removeItem(PENDING);
};

/** Send what a kept session is to Health (`what`: its whole set, or what it says); one still owed
 * its whole set is sent whole. Refused, it is owed. Whether it was written. */
async function send(k: T.Kept, what: Owed): Promise<boolean> {
  const was = owed().get(k.id);
  const whole = what === 'set' || was === 'set';
  try {
    if (T.isTombstone(k)) await mindful(k.id, []);
    else if (whole) await mindful(k.id, T.mindfulOf(k), T.aboutOf(k));
    else await mindfulAbout(k.id, T.aboutOf(k));
    const m = owed();
    if (m.delete(k.id)) setOwed(m);
    return true;
  } catch {
    // quiet: Health refuses while the phone is locked; sent again when the app is back
    setOwed(owed().set(k.id, whole ? 'set' : 'about'));
    return false;
  }
}
/** Send again what Health refused before; a refusal now (the app in front) is said. */
async function retry(): Promise<void> {
  const m = owed();
  if (!m.size) return;
  const kept = new Map((await everything()).map((k) => [k.id, k]));
  const sent: boolean[] = [];
  for (const [id, what] of m) {
    const k = kept.get(id);
    sent.push(await send(k ?? { id, deleted: Date.now() }, what));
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
    // only what it says changed (its notes, its rating): what is still in Health says it
    const resaid =
      !T.isTombstone(k) &&
      k.how !== null &&
      !!before &&
      before.how !== null &&
      !T.sameAbout(T.aboutOf(before), T.aboutOf(k));
    if (deleted || grew || resaid)
      send(k, deleted || grew ? 'set' : 'about').catch((err: unknown) => fail('write to Apple Health', err));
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
    const written = await Promise.all(all.map((x) => send(x, 'set')));
    const refused = written.filter((w) => !w).length;
    toast(
      refused
        ? `${refused} session${refused === 1 ? ' is' : 's are'} not in Apple Health yet. ${refused === 1 ? 'It' : 'They'} will be sent when it allows.`
        : 'Your sessions are in Apple Health as mindful minutes.',
    );
  })().catch((err: unknown) => fail('connect Apple Health', err));
}
