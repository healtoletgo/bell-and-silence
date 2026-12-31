// Apple Health or Health Connect: each session, once final, written as mindful minutes (native-health.ts); a session
// deleted, its minutes gone. Written in one place: what is kept is heard, with what was kept before,
// and only what changes what Health holds is sent (a checkpoint is not): a session newly final, or
// with stretches it did not have, or deleted, as its whole set; what it says changed (its notes, its
// rating), said again on what is still in Health (a sample deleted there stays deleted). A write
// Health refuses (the phone locked, as when a session ends in a pocket) is kept to send again when
// the app is back.
// Other apps' sessions are read by others.ts and shown on Time. DESIGN.md, "Health".
import { fail, noteError, toast } from '../dom.ts';
import { appKind } from '../native.ts';
import {
  connectHealth,
  type Health,
  type HealthState,
  healthState,
  mindful,
  mindfulAbout,
  NO_HEALTH,
  onHealthNote,
  openHealth,
} from '../native-health.ts';
import { everything, onKept } from '../time/db.ts';
import { besideOurs, othersSaid } from '../time/other.ts';
import { type Owed, onSessionKept, oweInto } from '../time/owed.ts';
import * as T from '../time/session.ts';
import { others, readOthers } from './others.ts';
import { ui } from './ui.ts';

const android = (): boolean => appKind() === 'Android';
/** What the health store is called here. */
export const healthName = (): string => (android() ? 'Health Connect' : 'Apple Health');
/** Whether a direction is chosen (Apple never says a read was allowed: asked is chosen). */
const chosen = (s: HealthState): boolean => s === 'on' || s === 'unknown';
export const healthChecked = (h: Health): boolean => h.write === 'on' || chosen(h.read);

/** As last asked, for what a report and Copy say: states and counts only, never an app, a title or a time. */
let last: Health = NO_HEALTH;
export function healthSaid(): string {
  if (last.write === 'unavailable' && last.read === 'unavailable') return '';
  const o = others();
  return `health write: ${last.write}, read: ${last.read}, ${o.length} sessions, ${new Set(o.map((x) => x.source.id)).size} apps`;
}

/** Sessions not written yet, to send again, and what of each: the whole set, or only what it says
 * (time/owed.ts). Kept across launches. */
const PENDING = 'bellsilence.health.owed';
const owed = (): Map<string, Owed> =>
  new Map(Object.entries(JSON.parse(localStorage.getItem(PENDING) ?? '{}') as Record<string, Owed>));
const setOwed = (m: Map<string, Owed>): void => {
  if (m.size) localStorage.setItem(PENDING, JSON.stringify(Object.fromEntries(m)));
  else localStorage.removeItem(PENDING);
};
const owe = (id: string, what: Owed): void => setOwed(oweInto(owed(), id, what));
/** That writing was ever allowed: someone who never chose Health is not told it needs updating. */
const WRITING = 'bellsilence.health.writing';

/** Send what a kept session is to Health (`what`: its whole set, or what it says); one still owed
 * its whole set is sent whole. Refused, it is owed, and why is in the messages log. What refused it,
 * or null once written. */
async function send(k: T.Kept, what: Owed): Promise<Error | null> {
  const was = owed().get(k.id);
  const whole = what === 'set' || was === 'set';
  try {
    if (T.isTombstone(k)) await mindful(k.id, []);
    else if (whole) await mindful(k.id, T.mindfulOf(k), T.aboutOf(k));
    else await mindfulAbout(k.id, T.aboutOf(k));
    const m = owed();
    if (m.delete(k.id)) setOwed(m);
    return null;
  } catch (err) {
    // no card: Health refuses while the phone is locked; sent again when the app is back
    owe(k.id, whole ? 'set' : 'about');
    noteError(`write a session to ${healthName()} yet (kept, to send again)`, err);
    return err instanceof Error ? err : new Error(String(err));
  }
}
/** Send again what Health refused before; a refusal now (the app in front) is said. */
async function retry(): Promise<void> {
  const m = owed();
  if (!m.size) return;
  const kept = new Map((await everything()).map((k) => [k.id, k]));
  const refused: Error[] = [];
  for (const [id, what] of m) {
    const why = await send(kept.get(id) ?? { id, deleted: Date.now() }, what);
    if (why) refused.push(why);
  }
  const n = refused.length;
  if (n)
    fail(
      `write to ${healthName()}`,
      new Error(`${n} session${n === 1 ? '' : 's'} not written`, { cause: refused[n - 1] }),
    );
}

/** That reading was allowed (Android says only what is granted), so a later no is told, once. */
const READING = 'bellsilence.health.reading';
/** The state of Health as just asked, taken in: kept for a report, the ⋯ item drawn, and what was
 * allowed remembered. */
function heard(h: Health, changed: (h: Health) => void): void {
  last = h;
  changed(h);
  if (h.write === 'on') localStorage.setItem(WRITING, '1');
  if (h.read === 'on') localStorage.setItem(READING, '1');
  else if (h.read === 'off' && localStorage.getItem(READING)) {
    localStorage.removeItem(READING);
    toast('Bell & Silence can no longer read from Health Connect.');
  }
}

/** What a kept session owes Health, sent or kept to send, by how writing stands. */
async function write(k: T.Kept, what: Owed): Promise<void> {
  let h: Health;
  try {
    h = await healthState();
  } catch (err) {
    owe(k.id, what);
    throw err;
  }
  const then = onSessionKept(h.write);
  if (then === 'send') await send(k, what);
  if (then !== 'owe') return;
  owe(k.id, what);
  if (localStorage.getItem(WRITING)) {
    const why = new Error('Health Connect needs to be installed or updated first');
    noteError(`write a session to ${healthName()} yet (kept, to send again)`, why);
    toast('Health Connect needs to be installed or updated first.');
  }
}

/** Hear what is kept, and, when the app is back, the state of Health (`changed`), what is still to send, and theirs again. */
export function installHealth(changed: (h: Health) => void): void {
  onHealthNote((doing, err) => noteError(doing, err)).catch((err: unknown) =>
    fail(`hear ${healthName()}’s notes`, err),
  );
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
    if (!deleted && !grew && !resaid) return;
    write(k, deleted || grew ? 'set' : 'about').catch((err: unknown) => fail(`write to ${healthName()}`, err));
  });
  const look = (): void => {
    healthState()
      .then(async (h) => {
        heard(h, changed);
        if (android() && (h.read === 'unsupported' || h.read === 'unavailable'))
          noteError('use Health Connect on this phone', new Error(`it is ${h.read} here`));
        if (ui.view === 'time' || !chosen(h.read)) await readOthers(h);
        return h.write === 'on' ? retry() : undefined;
      })
      .catch((err: unknown) => fail(`ask ${healthName()}`, err));
  };
  look();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') look();
  });
}
/** Where a choice made is changed, said when there is nothing left to ask. */
const WHERE = (): string =>
  android() ? 'To change what is allowed, open Health Connect.' : 'To stop, Settings › Health › Data Access & Devices.';
/** What reading found, as a sentence: what Time shows, so not their copies of ours. */
async function found(): Promise<string> {
  const ours = (await everything()).filter((k): k is T.Session => !T.isTombstone(k) && k.how !== null);
  const o = besideOurs(others(), ours);
  // without Health Connect's history permission, others' older records are not given
  const limit =
    android() && last.history !== 'on' ? ' Showing sessions from 30 days before you first allowed Health Connect.' : '';
  if (o.length) return `Showing ${othersSaid(o, android())}.${limit}`;
  return android()
    ? `No mindfulness sessions from other apps found. If you expect some, look in Health Connect.${limit}`
    : 'No sessions from other apps found. If you expect some, look in Settings › Health › Data Access & Devices › Bell & Silence.';
}
/** Write every session already played, once. */
async function writeAll(): Promise<string> {
  const all = (await everything()).filter((k): k is T.Session => !T.isTombstone(k) && k.how !== null);
  const written = await Promise.all(all.map((x) => send(x, 'set')));
  const refused = written.filter((w) => w !== null).length;
  return refused
    ? `${refused} session${refused === 1 ? ' is' : 's are'} not in ${healthName()} yet. ${refused === 1 ? 'It' : 'They'} will be sent when it allows.`
    : `Your sessions are in ${healthName()} as mindful minutes.`;
}
/** Android's Health Connect can be opened from a card that says it did not allow. */
const openCard = {
  label: 'Open Health Connect',
  run: (): void => {
    openHealth().catch((err: unknown) => fail('open Health Connect', err));
  },
};
/**
 * Apple Health or Health Connect, from Home's ⋯, as it is now (asked again: it may have been changed
 * in Settings): anything not asked yet is asked (writing and reading on one sheet, either refusable),
 * then every session already played is written, once, and theirs are read; nothing left to ask, it
 * says where the choice is changed.
 */
export function healthChosen(changed: (h: Health) => void): void {
  (async () => {
    let h = await healthState();
    heard(h, changed);
    if (h.write === 'unsupported') {
      toast('This phone’s Health Connect can’t keep mindfulness sessions yet. A system update may add it.');
      return;
    }
    if (h.write === 'update') {
      toast('Health Connect needs to be installed or updated first.');
      await connectHealth();
      return;
    }
    const was = h;
    const ask = h.write === 'ask' || h.read === 'ask';
    if (ask) {
      h = await connectHealth();
      heard(h, changed);
    }
    // only Android says a read was refused
    if (h.write === 'off' && h.read === 'off') {
      toast('Health Connect didn’t allow it.', openCard);
      return;
    }
    const said: string[] = [];
    if (ask && was.write !== 'on' && h.write === 'on') said.push(await writeAll());
    if (chosen(h.read) && (await readOthers(h))) said.push(await found());
    if (!ask) said.push(WHERE());
    if (h.write === 'off')
      said.push(
        android()
          ? 'Health Connect didn’t allow writing.'
          : 'To write your sessions, allow it in Settings › Health › Data Access & Devices.',
      );
    if (said.length) toast(said.join(' '), android() && (h.write === 'off' || !ask) ? openCard : undefined);
  })().catch((err: unknown) => fail(`connect ${healthName()}`, err));
}
