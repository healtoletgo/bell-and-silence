// What the Sync page says, worked out from what is kept (DESIGN.md, "Sync"): what is new here since a
// device last synced, the sentence on top, each row's line, Health's row and what + offers. Pure: no
// page, no network, no storage, so a test can ask it anything.
import { Said } from '../errors.ts';
import type { CodeView } from '../join.ts';
import { type Digest, isGone, type Kept, lacking } from '../merge.ts';
import type { Health } from '../native-health.ts';
import type { Outcome, View } from '../nearby.ts';
import { LARGEST } from '../sync.ts';

/** One wording for a device that cannot be reached. */
export const UNREACHED =
  'your other device could not be reached. Open Bell & Silence on it, on the same network, and try again';
/** And for one that answered no. */
export const REFUSED = 'your other device refused';
/** What a POST's failure was: each shell says "it answered …" when the other refused or failed;
 * anything else is no answer at all, and a device only absent. */
export const postFailure = (err: unknown): Said =>
  new Said(err instanceof Error && /\bit answered\b/.test(err.message) ? REFUSED : UNREACHED, { cause: err });
export const isAbsent = (err: unknown): boolean => err instanceof Said && err.message === UNREACHED;

/** What this device alone keeps of one it syncs with: never in the `Device` record, which is merged
 * and sent (its `met` may be a third device's). */
export interface LastSync {
  /** when the two last synced with each other, directly */
  at?: number;
  /** what it then had, as a digest: this device's, less what it wanted and was not given */
  had?: Digest;
  /** the version of its Bell & Silence, as it last said */
  version?: number;
  /** the last sync that failed since, and why */
  failed?: { at: number; why: string };
}

/** What is new here since a sync. */
export interface NewHere {
  /** sessions the other does not have (their ids) */
  sessions: string[];
  /** anything else it does not have: a session changed or deleted, a practice or bell, a file */
  changes: boolean;
  /** the sizes of the files it cannot be given at all */
  tooLarge: number[];
}
export function newHere(
  mine: Digest,
  had: Digest,
  kept: { sessions: readonly Kept<{ id: string }>[]; sizes: ReadonlyMap<string, number> },
): NewHere {
  const { give } = lacking(mine, had);
  const added = new Set(kept.sessions.filter((s) => !isGone(s) && !Object.hasOwn(had.sessions, s.id)).map((s) => s.id));
  const tooLarge: number[] = [];
  let changes = false;
  for (const id of give) {
    const size = kept.sizes.get(id);
    if (size !== undefined && size > LARGEST) tooLarge.push(size);
    else if (!added.has(id)) changes = true;
  }
  return { sessions: [...added].sort(), changes, tooLarge };
}

const count = (n: number): string => `${n} session${n === 1 ? '' : 's'}`;
/** The words under a row for what is new here, or ''. */
export const newSaid = (n: NewHere): string =>
  n.sessions.length
    ? `${n.sessions.length} new session${n.sessions.length === 1 ? '' : 's'} here since`
    : n.changes
      ? 'Changes here since'
      : '';
export const tooLargeSaid = (bytes: readonly number[]): string => {
  const mb = (n: number): number => Math.ceil(n / 1024 / 1024);
  const most = mb(Math.max(...bytes));
  return `${bytes.length === 1 ? `A file of ${most} MB is` : `${bytes.length} files are`} too large to sync (at most ${mb(LARGEST)} MB).`;
};

// ---------- joining a device nearby ----------
/** How an attempt that did not join is said (`name`: the other device's). */
export const nearbyEnded = (outcome: Outcome, name: string): string =>
  ({
    'no-here': 'Not joined. Nothing was shared.',
    'no-there': `${name} did not join. Nothing was shared.`,
    silent: `${name} did not answer. Open Sync on it and try again.`,
    time: `${name} did not answer. Open Sync on it and try again.`,
    busy: `${name} is joining another device. Try again soon.`,
    'too-many': 'Too many tries. Use a code, or open Sync again.',
    'two-sets': 'Not joined: both already sync with others.',
    old: 'Update Bell & Silence on your other device first, then scan again.',
  })[outcome];
/** What is said of Nearby now: the line, the number both must show, and what can be pressed; null
 * when there is nothing to say. */
export function nearbySaid(v: View): { line: string; number: string | null; press: ('yes' | 'no')[] } | null {
  const a = v.attempt;
  if (!a) return v.said ? { line: nearbyEnded(v.said.outcome, v.said.name), number: null, press: [] } : null;
  // asked, and nothing to show yet: the one asked is shown nothing
  if (!a.number) return a.role === 'a' ? { line: `Asking ${a.name}…`, number: null, press: [] } : null;
  if (a.joining) return { line: 'Joining…', number: a.number, press: [] };
  if (a.yes) return { line: `Now press Yes on ${a.name}.`, number: a.number, press: ['no'] };
  const line =
    a.role === 'a' ? `Does your ${a.name} show this number?` : `${a.name} wants to join. Does it show this number?`;
  return { line, number: a.number, press: ['yes', 'no'] };
}

// ---------- Health ----------
const chosen = (s: Health['write']): boolean => s === 'on' || s === 'off' || s === 'unknown';
const here = (s: Health['write']): boolean => s !== 'unavailable' && s !== 'unsupported';
/** How Health's row stands; null: it is not in the list (not here, or never asked). `wrote`: writing
 * was on once, so a Health Connect that must be updated still has a row. */
export type HealthRow = 'sent' | 'owed' | 'showing' | 'off' | 'update';
export function healthRow(h: Health, owedIds: readonly string[], wrote: boolean): HealthRow | null {
  // a deletion still to send is owed as a session is
  const owed = owedIds.length;
  if (!here(h.write) && !here(h.read)) return null;
  if (h.write === 'update') return wrote ? 'update' : null;
  if (!chosen(h.write) && !chosen(h.read)) return null;
  if (h.write === 'on') return owed ? 'owed' : 'sent';
  // Apple never says a read was allowed: asked is chosen. Android says a refusal.
  return h.read === 'on' || h.read === 'unknown' ? 'showing' : 'off';
}
export const healthWhen = (row: HealthRow, owed: number, sending: number | null): string =>
  row === 'owed' && sending
    ? `Sending, ${sending.toLocaleString()} left`
    : row === 'sent'
      ? 'Sent'
      : row === 'showing'
        ? 'Showing only'
        : row === 'off'
          ? 'Not allowed'
          : owed
            ? `${count(owed)} not sent yet`
            : 'Needs an update';

/** Under a row that owes: that Health refused, only when nothing is being sent and a send failed. */
export const owedSaid = (name: string, sending: number | null, failed: boolean): string =>
  sending === null && failed ? `${name} refused. It is tried again each time you open the app.` : '';

/** What + offers of Health: where it can still be connected, or must be installed. Devices are there everywhere. */
export type Add = 'allow' | 'update';
export function adds(h: Health, wrote: boolean): Add[] {
  const row = healthRow(h, [], wrote);
  if (row) return [];
  if (h.write === 'update') return ['update'];
  return h.write === 'ask' || h.read === 'ask' ? ['allow'] : [];
}
/** Health is on the phone but cannot keep sessions: said under +'s list. */
export const healthCannot = (h: Health): boolean => h.write === 'unsupported';

// ---------- the sentence on top ----------
export interface Glance {
  /** "iPhone", "computer", "browser" */
  here: string;
  /** this device's version */
  version: number;
  blocked: boolean;
  /** what is said while this device is removed from your devices and has met none since */
  removed?: string;
  devices: { name: string; last: LastSync | undefined; news: string; tooLarge: boolean }[];
  health: { name: string; row: HealthRow | null; owed: number };
}
export function sentence(g: Glance): string {
  if (g.removed && !g.devices.length) return g.removed;
  // by their own names ("Robin's iPad"), and never more than one line of them
  const names = (list: { name: string }[]): string =>
    list.length > 2 ? `${list[0]?.name} and ${list.length - 1} others` : list.map((d) => d.name).join(' and ');
  if (g.blocked) return `This ${g.here} may not use your network.`;
  const failed = g.devices.filter((d) => d.last?.failed);
  if (failed.length) return `${names(failed)} could not sync.`;
  if (g.devices.some((d) => (d.last?.version ?? 0) > g.version)) return `This ${g.here} needs an update.`;
  // known only from their last sync: it may have been updated since
  const old = g.devices.filter((d) => d.last?.version !== undefined && d.last.version < g.version);
  if (old.length) return `${names(old)} had an older version when they last synced.`;
  const { row, owed, name } = g.health;
  if (owed && (row === 'owed' || row === 'update'))
    return `${count(owed)} ${owed === 1 ? 'is' : 'are'} not sent to ${name} yet.`;
  const news = g.devices.filter((d) => d.news);
  if (news.length) return `${names(news)} ${news.length > 1 ? 'are' : 'is'} behind.`;
  const unmet = g.devices.filter((d) => !d.last?.at);
  if (unmet.length) return `${names(unmet)} ${unmet.length > 1 ? 'have' : 'has'} not synced with this ${g.here} yet.`;
  const large = g.devices.filter((d) => d.tooLarge);
  if (large.length) return `A file here is too large to sync to ${names(large)}.`;
  if (g.devices.length) return 'Everything here is synced.';
  if (row === 'sent') return `Your sessions are sent to ${name}.`;
  if (row === 'showing') return `${name} only shows sessions here.`;
  if (row) return `${name} is not allowed yet.`;
  return 'Nothing syncs yet.';
}

// ---------- disconnecting ----------
/** The day a sync was, as the question says it: "22 December" (with its year, when not this one). */
const onDay = (ms: number, now: number): string =>
  new Date(ms).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    ...(new Date(ms).getFullYear() === new Date(now).getFullYear() ? {} : { year: 'numeric' }),
  });
/** What is asked before a device is disconnected (`at`: when the two last synced; `others`: you have more). */
export const disconnectAsked = (
  name: string,
  at: number | undefined,
  others: boolean,
  device: string,
  now: number,
): string =>
  `Disconnect ${name}${at ? `, last synced ${onDay(at, now)}` : ''}? ${
    others ? 'Your other devices stop syncing with it as each hears.' : `This ${device} stops syncing with it.`
  } Both keep what they have. If you are giving it away, delete the app there.`;

// ---------- a row's line ----------
const YEAR_H = 8766;
/** How far along a line a moment stands (0: a year ago or more; 1: now): equal steps for a day, a week, a month. */
export const along = (ms: number, now: number): number =>
  1 - Math.log1p(Math.min(Math.max(0, now - ms) / 3_600_000, YEAR_H)) / Math.log1p(YEAR_H);
/** A line, in stretches 0..n-1 from a year ago to now: which hold a session (`dots`), which are
 * broken (`gaps`: sessions the row does not have), and which hold another app's (`strokes`). Worked
 * out from counts, so a thousand sessions draw as cheaply as ten. */
export function stretches(
  n: number,
  now: number,
  mine: Iterable<{ at: number; lacks: boolean }>,
  others: Iterable<number> = [],
): { dots: number[]; gaps: number[]; strokes: number[] } {
  const has = new Uint32Array(n);
  const lacks = new Uint32Array(n);
  const theirs = new Uint32Array(n);
  const at = (ms: number): number => Math.min(n - 1, Math.floor(along(ms, now) * n));
  const tally = (a: Uint32Array, i: number): void => {
    a[i] = (a[i] ?? 0) + 1;
  };
  for (const s of mine) tally(s.lacks ? lacks : has, at(s.at));
  for (const ms of others) tally(theirs, at(ms));
  let last = -1;
  for (let i = 0; i < n; i++) if (has[i]) last = i;
  // after the last it has, a line that lacks any newer is broken to its end
  let first = n;
  for (let i = n - 1; i > last; i--) if (lacks[i]) first = last + 1;
  const dots: number[] = [];
  const gaps: number[] = [];
  const strokes: number[] = [];
  for (let i = 0; i < n; i++) {
    if (has[i]) dots.push(i);
    if (i >= first || (lacks[i] && !has[i])) gaps.push(i);
    if (theirs[i]) strokes.push(i);
  }
  return { dots, gaps, strokes };
}
/** The same for Apple Health or Health Connect (`iPhone`: the system's permission stays until Settings). */
export const healthAsked = (name: string, iPhone: boolean): { ask: string; also: string } => ({
  ask: `Disconnect ${name}? Your sessions stop going there, and other apps’ leave Time. What is already there stays.`,
  also: iPhone ? 'To take back the permission too: Settings › Health › Data Access & Devices.' : '',
});

// ---------- joining, as its screens say it ----------
/** Before either Yes. */
export const ONLY = 'Only join your own devices. Their histories become one, and this can’t be undone.';
export const WAY = 'On the other device open Bell & Silence, press ⋯, Sync, then +.';
export const NOT_OURS = { big: 'That is not a Bell & Silence code.', say: 'Look for the one on its + page.' };
/** A question on its own page: one sentence, the number if there is one, what can be pressed. */
export interface Question {
  name: string;
  title: string;
  line: string;
  number: string | null;
  /** whether this device has said yes, and the other, as far as this one knows */
  mine: boolean;
  theirs: boolean;
  yes: { text: string; label: string } | null;
  no: string | null;
  foot: string;
}
/** The question now, by a code or by a number; null: there is none to ask (yet). `web`: a browser,
 * whose join goes through a window. */
export function question(code: CodeView, near: View, web: boolean): Question | null {
  const c = code.attempt;
  if (c) {
    const name = c.name;
    const base = { name, title: `Join ${name}?`, number: null, yes: null, no: null, foot: '' };
    if (c.stage === 'joining') return { ...base, line: 'Joining…', mine: true, theirs: true };
    if (c.stage === 'waiting')
      return { ...base, line: `Now press Yes on ${name}.`, mine: true, theirs: false, no: 'Cancel' };
    if (c.role === 'showing')
      return {
        ...base,
        line: `${name} wants to join. Each gets everything the other has.`,
        mine: false,
        theirs: true,
        yes: { text: 'Yes', label: 'Yes' },
        no: 'No',
        foot: ONLY,
      };
    return {
      ...base,
      line: 'Each gets everything the other has.',
      mine: false,
      theirs: false,
      yes: { text: 'Join', label: `Join ${name}` },
      no: 'No',
      foot: web ? `${ONLY} A small window opens.` : ONLY,
    };
  }
  const a = near.attempt;
  const said = nearbySaid(near);
  // the one asked is shown nothing until there is a number
  if (!a || !said || (!a.number && a.role !== 'a')) return null;
  const yes = said.press.includes('yes');
  return {
    name: a.name,
    title: `Join ${a.name}?`,
    line: said.line,
    number: said.number,
    mine: a.yes || a.joining,
    theirs: a.joining,
    yes: yes ? { text: 'Yes', label: 'Yes' } : null,
    // while only asking there is nothing to answer, and the asker may still stop
    no: a.joining ? null : yes ? 'No' : 'Cancel',
    foot: yes ? ONLY : '',
  };
}

/** What "On this Wi-Fi" says on Add. `blocked`: why nothing can be found, and what stands where the
 * code will. */
export type OnWifi =
  | { kind: 'blocked'; tell: string; more: string; foot: string }
  | { kind: 'look'; looking: string; hint: string; seen: string; twin: boolean };
export function onWifi(x: {
  here: string;
  wifi: boolean;
  asking: boolean;
  allowed: boolean;
  /** how to allow the network, where it is refused */
  how: string;
  me: string;
  found: readonly string[];
  /** nothing has been found for 20 s */
  long: boolean;
}): OnWifi {
  const blocked = (tell: string, more: string, until: string): OnWifi => ({
    kind: 'blocked',
    tell,
    more,
    foot: `Your QR code shows here once ${until}.`,
  });
  if (x.asking) return blocked('Press Allow, to find your other device.', '', 'you press Allow');
  if (!x.allowed)
    return blocked(`This ${x.here} may not use your network, so it finds nothing.`, x.how, 'your network is allowed');
  if (!x.wifi)
    return blocked(`This ${x.here} is not on Wi-Fi.`, 'Join the one your other device is on.', 'you are on Wi-Fi');
  const any = x.found.length > 0;
  const twin = x.found.includes(x.me);
  return {
    kind: 'look',
    looking: any ? '' : x.long ? 'Nothing found yet.' : 'Looking for your other device…',
    hint: !any ? `${WAY} Both must be on the same Wi-Fi.` : twin ? `Both are ${x.me}.` : 'Press Join on one of them.',
    seen: any && !twin ? `Others see this as ${x.me}.` : '',
    twin,
  };
}
