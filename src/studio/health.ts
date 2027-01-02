// Apple Health or Health Connect: each session, once final, written as mindful minutes (native-health.ts); a session
// deleted, its minutes gone. Written in one place: what is kept is heard, with what was kept before,
// and only what changes what Health holds is sent (a checkpoint is not): a session newly final, or
// with stretches it did not have, or deleted, as its whole set; what it says changed (its notes, its
// rating), said again on what is still in Health (a sample deleted there stays deleted). A write
// Health refuses (the phone locked, as when a session ends in a pocket) is kept to send again when
// the app is back.
// Other apps' sessions are read by others.ts and shown on Time. DESIGN.md, "Health".
// Whenever writing turns on (here or in the phone's settings), every session is owed and sent.
import { fail, noteError, toast } from '../dom.ts';
import { appKind } from '../native.ts';
import {
  connectHealth,
  forgetHealth,
  type Health,
  type HealthState,
  healthDisconnected,
  healthName,
  healthState,
  mindful,
  mindfulAbout,
  NO_HEALTH,
  onHealthNote,
  openHealth,
} from '../native-health.ts';
import { everything, onKept } from '../time/db.ts';
import { type Owed, onSessionKept, oweInto, toSend } from '../time/owed.ts';
import * as T from '../time/session.ts';
import { go } from './nav.ts';
import { others, readOthers } from './others.ts';
import { ui } from './ui.ts';

const android = (): boolean => appKind() === 'Android';

export { healthDisconnected, healthName };

/** Whether a direction is chosen (Apple never says a read was allowed: asked is chosen). */
const chosen = (s: HealthState): boolean => s === 'on' || s === 'unknown';

/** As last asked, for the page, and for what a report and Copy say: states and counts only, never an
 * app, a title or a time. */
let last: Health = NO_HEALTH;
export const healthNow = (): Health => last;
/** The ids of the sessions not sent yet. */
export const healthOwed = (): string[] => (healthDisconnected() ? [] : [...owed().keys()]);
/** Whether writing was on when last heard (a Health Connect to be updated still has its row). */
export const healthWrote = (): boolean => !!localStorage.getItem(WRITING);
const hearing = new Set<() => void>();
/** Hear when Health's state, or what is owed it, changes. */
export const onHealth = (f: () => void): void => {
  hearing.add(f);
};
const changed = (): void => {
  for (const f of hearing) f();
};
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
/** That writing is on, and every session has been owed since it turned on: someone who never chose
 * Health is not told it needs updating. */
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
/** How many are left to send while sending (null: nothing is being sent). */
let left: number | null = null;
export const healthSending = (): number | null => left;
/** Whether the last send was refused. */
let failed = false;
export const healthFailed = (): boolean => failed;
/** Whether Health has said how it stands (or could not: a card says so). */
let known = false;
export const healthKnown = (): boolean => known;
/** Send what is owed; a refusal now (the app in front) is said. One at a time. */
let sending: Promise<void> | null = null;
function retry(): Promise<void> {
  sending ??= sendOwed().finally(() => {
    sending = null;
    changed();
  });
  return sending;
}
async function sendOwed(): Promise<void> {
  if (!owed().size) return;
  const kept = new Map((await everything()).map((k) => [k.id, k]));
  const { send: due, lost } = toSend(owed(), kept);
  if (lost.length) {
    const m = owed();
    for (const id of lost) m.delete(id);
    setOwed(m);
    const n = `${lost.length} session${lost.length === 1 ? ' is' : 's are'}`;
    noteError(`send to ${healthName()}`, new Error(`${n} no longer kept here, so what Health has was left as it is`));
  }
  const refused: Error[] = [];
  left = due.length;
  let drawn = Date.now();
  changed();
  try {
    for (const [k, what] of due) {
      // disconnected meanwhile: what is owed waits, and is not written
      if (healthDisconnected()) break;
      const why = await send(k, what);
      if (why) refused.push(why);
      left--;
      // the page counts them down, now and then
      if (Date.now() - drawn > 500) {
        drawn = Date.now();
        changed();
      }
    }
  } finally {
    left = null;
  }
  const n = refused.length;
  failed = n > 0;
  if (n)
    fail(
      `write to ${healthName()}`,
      new Error(`${n} session${n === 1 ? '' : 's'} not written`, { cause: refused[n - 1] }),
      undefined,
      'later',
    );
}

/** The state of Health as just asked, taken in: kept, said to the page, and every session owed it
 * when writing has turned on. */
async function heard(h: Health): Promise<void> {
  last = h;
  if (h.write === 'off' || h.write === 'ask') localStorage.removeItem(WRITING);
  if (h.write === 'on' && !localStorage.getItem(WRITING)) {
    const sessions = await everything();
    // read after the wait: what was owed meanwhile stays
    const m = owed();
    for (const k of sessions) if (!T.isTombstone(k) && k.how !== null) oweInto(m, k.id, 'set');
    setOwed(m);
    localStorage.setItem(WRITING, '1');
  }
  known = true;
  changed();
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
  // disconnected, a deletion is still noted: Connect again, and its minutes go too
  const then = healthDisconnected() ? (T.isTombstone(k) ? 'owe' : 'nothing') : onSessionKept(h.write);
  if (then === 'send' && (await send(k, what))) failed = true;
  if (then !== 'owe') return;
  owe(k.id, what);
  if (localStorage.getItem(WRITING)) {
    const why = new Error('Health Connect needs to be installed or updated first');
    noteError(`write a session to ${healthName()} yet (kept, to send again)`, why);
    toast(
      'This session isn’t in Health Connect yet. Update Health Connect and it will be sent.',
      {
        label: 'Open Sync',
        run: () => go({ view: 'sync', part: null }),
      },
      'later',
    );
  }
}

/** Ask Health how it stands now; send what it is owed, and read theirs where they show. */
export function lookHealth(): void {
  healthState()
    .then(async (h) => {
      await heard(h);
      if (android() && (h.read === 'unsupported' || h.read === 'unavailable'))
        noteError('use Health Connect on this phone', new Error(`it is ${h.read} here`));
      if (ui.view === 'time' || ui.view === 'sync' || !chosen(h.read)) await readOthers(h);
      return h.write === 'on' ? retry() : undefined;
    })
    .catch((err: unknown) => {
      known = true;
      changed();
      fail(`ask ${healthName()}`, err, undefined, 'later');
    });
}
/** Hear what is kept, and, when the app is back, the state of Health, what is still to send, and theirs again. */
export function installHealth(): void {
  onHealthNote((doing, err) => noteError(doing, err)).catch((err: unknown) =>
    fail(`hear ${healthName()}’s notes`, err, undefined, 'later'),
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
    write(k, deleted || grew ? 'set' : 'about')
      .then(changed)
      .catch((err: unknown) => fail(`write to ${healthName()}`, err, undefined, 'later'));
  });
  lookHealth();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') lookHealth();
  });
}
/** Health's own sheet: writing and reading asked together (either refusable), from Add or its row;
 * where Health Connect must first be installed or updated, Play's page. */
export async function allowHealth(answered: () => void): Promise<void> {
  const h = await connectHealth();
  await heard(h);
  answered();
  await readOthers(h);
  if (h.write === 'on') await retry();
}
/** Disconnect, from its row on Sync: the app writes and reads nothing from now, other apps' sessions
 * leave Time, what was sent stays there, and + offers it again (allowHealth connects it again). */
export async function disconnectHealth(): Promise<void> {
  try {
    await forgetHealth();
  } catch (err) {
    // the app has stopped all the same: only the phone's permission is still given
    fail(`give ${healthName()}’s permissions back`, err);
  }
  failed = false;
  localStorage.removeItem(WRITING);
  lookHealth();
  await readOthers();
}
/** Health Connect itself, where what is allowed is changed. */
export function showHealthConnect(): void {
  openHealth().catch((err: unknown) => fail('open Health Connect', err));
}
