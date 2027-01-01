// Devices (DESIGN.md, "Devices"): your copies of Bell & Silence keep in step by meeting on the same
// network. Here: this device's record and the devices it knows, your devices' key, and the exchange
// (sync.ts) given what is kept here. On a native (the desktop app; the phone and tablet apps), through
// the shell (native.ts): it says it is here, finds the others, answers their requests, and syncs
// with each it finds, by itself: when one appears, when the app comes to the front, a few seconds
// after something is kept, and each minute while in front. A browser cannot listen, nor call a
// local address: it syncs on a press (Sync now, on the Sync page), through a window a native serves
// (the carrier), which carries the exchange to its own device and back. What the page shows of each
// device, the QR code and Scan that join another, and joining one nearby by its name (nearby.ts),
// are here; the page is sync-page.ts.

import { $, el, fail, noteError, toast } from '../dom.ts';
import { Said } from '../errors.ts';
import { base64Of, bytesOf, isGone, type Kept } from '../merge.ts';
import { appKind, scan, shell } from '../native.ts';
import { nearbyOf, type View } from '../nearby.ts';
import {
  answer,
  type Carrier,
  type Device,
  type Here,
  isRemoved,
  LARGEST,
  makeKey,
  makeToken,
  mergeDevices,
  sync,
  tell,
} from '../sync.ts';
import { everything, onKept } from '../time/db.ts';
import { keptFiles } from './media.ts';
import { go } from './nav.ts';
import { qrSvg } from './qr.ts';
import { keptObjects, onKeptObjects, VERSION } from './store.ts';
import { isAbsent, type LastSync, postFailure, REFUSED, UNREACHED } from './sync-state.ts';
import { bundleFrom, renamed, takeIn } from './transfer.ts';

/** The site a QR code opens: the official one, where a browser keeps its data. */
const SITE = 'https://bell.healtoletgo.com/';
/** The official site's origin: the only one the window takes a body from, or gives an answer to. */
const ORIGIN = new URL(SITE).origin;

// ---------- this device, and the devices it knows ----------
const DEVICE = 'bellsilence.device';
/** This device's id, made once (ten base-36 characters after `d-`). */
export function deviceId(): string {
  let id = localStorage.getItem(DEVICE);
  if (!id) {
    id = `d-${Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => (b % 36).toString(36)).join('')}`;
    localStorage.setItem(DEVICE, id);
  }
  return id;
}
/** A browser's own name for itself, as people say it: "Safari on iPhone". */
function browserName(): string {
  const ua = navigator.userAgent;
  const on = /iPhone/.test(ua)
    ? 'iPhone'
    : /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
      ? 'iPad'
      : /Android/.test(ua)
        ? 'Android'
        : /Mac/.test(ua)
          ? 'Mac'
          : /Windows/.test(ua)
            ? 'Windows'
            : /Linux/.test(ua)
              ? 'Linux'
              : '';
  const app = /Edg\//.test(ua)
    ? 'Edge'
    : /Firefox\/|FxiOS/.test(ua)
      ? 'Firefox'
      : /Chrome\/|CriOS/.test(ua)
        ? 'Chrome'
        : /Safari\//.test(ua)
          ? 'Safari'
          : 'A browser';
  return on ? `${app} on ${on}` : app;
}
/** What this device is called, what it is, and where it can be called: the shell says (a native); a browser names itself. */
let me: Pick<Device, 'name' | 'kind' | 'addresses'> = { name: browserName(), kind: 'browser', addresses: [] };

const KNOWN = 'bellsilence.devices';
/** The devices this one knows (itself among them, once met), as kept here. */
let known: Kept<Device>[] = (() => {
  try {
    const x: unknown = JSON.parse(localStorage.getItem(KNOWN) ?? '[]');
    return Array.isArray(x) ? (x as Kept<Device>[]) : [];
  } catch (err) {
    noteError('read the devices known here (each is met again)', err);
    return [];
  }
})();
/** Every device this one knows, itself first, as it is now. */
export function devices(): Kept<Device>[] {
  const id = deviceId();
  const mine = known.find((d) => d.id === id);
  return [{ id, ...me, met: mine && !isGone(mine) ? mine.met : 0 }, ...known.filter((d) => d.id !== id)];
}

/** Your other devices, as they are now (none removed). */
export const yours = (): Device[] => devices().filter((d): d is Device => !isGone(d) && d.id !== deviceId());
/** Kept while this device is removed and has met none since: the page says so. */
const REMOVED = 'bellsilence.removed';
export const wasRemoved = (): boolean => localStorage.getItem(REMOVED) !== null;

// ---------- your devices' key ----------
const KEY_DB = 'bellsilence-key';
function keyStore<T>(f: (s: IDBObjectStore) => IDBRequest<T> | undefined): Promise<T | undefined> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(KEY_DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('key');
    r.onerror = () => rej(r.error);
    r.onsuccess = () => {
      const t = r.result.transaction('key', 'readwrite');
      const q = f(t.objectStore('key'));
      t.oncomplete = () => {
        r.result.close();
        res(q?.result);
      };
      t.onerror = () => rej(t.error);
    };
  });
}
/** Your devices' key, kept on this device; null until it joins your others, or shows its QR code. */
let key: Uint8Array | null = null;
/** Whether the key kept here has been read: none is made before (it would stand in for the one kept). */
let keyKnown = false;
const keyRead = keyStore((s) => s.get('key') as IDBRequest<unknown>)
  .then((k) => {
    if (k instanceof Uint8Array && k.length === 32) key = k;
  })
  .finally(() => {
    keyKnown = true;
    changed();
  });
async function keepKey(k: Uint8Array): Promise<void> {
  key = k;
  await keyStore((s) => s.put(k, 'key'));
}

// ---------- what this device alone keeps of each it syncs with ----------
let syncs: Record<string, LastSync> = {};
export const lastSync = (id: string): LastSync | undefined => syncs[id];
export const syncsRead = keyStore((s) => s.get('synced') as IDBRequest<unknown>)
  .then((m) => {
    if (typeof m === 'object' && m !== null) syncs = { ...(m as Record<string, LastSync>), ...syncs };
  })
  .catch((err: unknown) => noteError('read when your devices last synced (shown as never until they sync)', err));
function noteSync(id: string, m: LastSync): void {
  syncs[id] = m;
  syncsRead
    .then(() => keyStore((s) => s.put(syncs, 'synced')))
    .catch((err: unknown) => fail('keep when your devices last synced', err));
  changed();
}
/** What the page redraws on: set by it. */
let changed: () => void = () => undefined;
export const onDevices = (f: () => void): void => {
  changed = f;
};

// ---------- the exchange, given what is kept here ----------
/** The QR code's token while it lives (two minutes, used once). */
const TOKEN_MS = 120_000;
let shownToken: { token: Uint8Array; until: number } | null = null;
/** The page drawn again, after something came in. */
let redraw: () => void = () => undefined;
const openSync = { label: 'Open Sync', run: (): void => go({ view: 'sync', part: null }) };
const here: Here = {
  version: VERSION,
  now: () => Date.now(),
  key: () => key,
  token: () => nearby.token() ?? (shownToken && Date.now() < shownToken.until ? shownToken.token : null),
  devices,
  // only closed sessions (and tombstones) leave this device: an open one may yet be discarded
  kept: async () => ({
    objects: keptObjects(),
    sessions: (await everything()).filter((k) => isGone(k) || k.how !== null),
    files: await keptFiles(),
  }),
  takeIn: async (b) => {
    if (typeof b !== 'object' || b === null) throw new Error('it is not a bundle');
    const t = await takeIn(bundleFrom(b as Record<string, unknown>));
    if (t.renames.length) toast(renamed(t.renames));
    if (t.changed) redraw();
  },
  meet: (ds) => {
    keepKnown(mergeDevices(known, ds));
    if (yours().length) localStorage.removeItem(REMOVED);
    changed();
  },
  left: () => {
    // one leaving, however many exchanges say it at once
    leaving ??= leave().finally(() => {
      leaving = null;
    });
    return leaving;
  },
  keepKey,
  used: () => {
    shownToken = null;
    nearby.used();
    changed();
  },
  synced: (id, version, had) => {
    const was = syncs[id];
    // news once: when what it says of itself changes
    if (version > VERSION && (was?.version ?? 0) <= VERSION) {
      const name = devices().find((d) => d.id === id && !isGone(d));
      toast(
        `Your ${name && !isGone(name) ? name.name : 'other device'} has a newer Bell & Silence. Update this one to sync with it.`,
        openSync,
      );
    }
    noteSync(id, { at: Date.now(), version, ...(had ? { had } : {}) });
  },
  joined: (d) => {
    toast(`${d.name} joined.`, openSync);
    joinedNow();
  },
  refused: () =>
    fail('join', new Said('both devices already sync with others, and two sets of devices cannot be joined')),
  tooLarge: (bytes) =>
    noteError('sync a file', new Error(`it is ${bytes} bytes, over the ${LARGEST} an exchange carries`)),
};
/** This device, removed from your devices: what made it one of them goes; what is yours stays. */
let leaving: Promise<void> | null = null;
async function leave(): Promise<void> {
  // the key first: kept with a new id, it would join this device again unasked
  await keyStore((s) => s.delete('key') as IDBRequest<undefined>);
  key = null;
  await syncsRead;
  syncs = {};
  await keyStore((s) => s.delete('synced') as IDBRequest<undefined>);
  localStorage.setItem(REMOVED, '1');
  keepKnown([]);
  localStorage.removeItem(DEVICE);
  shownToken = null;
  pending = null;
  toast(removedSaid(), openSync);
  changed();
  // said again, under its new id
  say().catch((err: unknown) => noteError('say this device is here under its new id', err));
}
function keepKnown(ds: Kept<Device>[]): void {
  localStorage.setItem(KNOWN, JSON.stringify(ds));
  known = ds;
}
/** This device, as a person says it: "iPhone", "Android tablet", "computer", "browser". */
export function hereSaid(): string {
  // a device that has not yet said what it is (no key: it has met none) is read from what it says of itself
  const tablet = me.kind === 'tablet' || /iPad/.test(navigator.userAgent);
  if (appKind() === 'Android') return tablet ? 'Android tablet' : 'Android phone';
  if (appKind() === 'iPhone') return tablet ? 'iPad' : 'iPhone';
  return shell ? 'computer' : 'browser';
}
export const removedSaid = (): string =>
  `This ${hereSaid()} was removed from your devices. Everything here stays. To sync again, join again.`;

// ---------- removing ----------
/**
 * Remove one of your devices: its tombstone is kept, and told at once to it and to your others (as
 * a sync is; one that cannot be reached hears later, and that is only logged).
 */
export function removeDevice(id: string): void {
  const d = yours().find((x) => x.id === id);
  if (!d) return;
  const addresses = found.get(id) ?? d.addresses.filter(isPrivate);
  keepKnown(mergeDevices(known, [{ id, deleted: Date.now() }]));
  delete syncs[id];
  syncsRead
    .then(() => keyStore((s) => s.put(syncs, 'synced')))
    .catch((err: unknown) => fail('keep when your devices last synced', err));
  toast(`${d.name} removed.`);
  changed();
  if (!shell || !key) return;
  reach(addresses, (carry) => tell(here, carry)).catch((err: unknown) => noteError('tell the removed device', err));
  syncFound();
}

/** A device joined: the page leaves its code (set by the page). */
let joinedNow: () => void = () => undefined;
export const onJoined = (f: () => void): void => {
  joinedNow = f;
};

// ---------- joining ----------
/** What a QR code's link says of the device shown: its addresses (IPv4 and port), its id, and the token. */
interface Join {
  addresses: string[];
  id: string;
  token: Uint8Array;
}
const url64 = (b: Uint8Array): string => base64Of(b).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
/** The link a QR code shows: the official site, #join=<IPv4s>/<port>/<id>/<token>. */
const joinLink = (addresses: readonly string[], token: Uint8Array): string => {
  const port = addresses[0]?.split(':')[1] ?? '';
  return `${SITE}#join=${addresses.map((a) => a.split(':')[0]).join(',')}/${port}/${deviceId()}/${url64(token)}`;
};
/**
 * Whether an address is on a private network (10/8, 172.16/12, 192.168/16): the only places your
 * devices are called, so a link made elsewhere cannot carry what is kept off your network.
 */
const isPrivate = (address: string): boolean => {
  const [a = -1, b = -1] = address.split(/[.:]/).map(Number);
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
};
/** A link's #join, read; null when it is not one (or names no private address). */
export function joinOf(hash: string): Join | null {
  const m = /^#join=([\d.,]+)\/(\d+)\/(d-[a-z0-9]+)\/([\w-]+)$/.exec(hash);
  if (!m?.[1] || !m[2] || !m[3] || !m[4]) return null;
  try {
    const token = bytesOf(m[4].replaceAll('-', '+').replaceAll('_', '/'));
    if (token.length !== 16) return null;
    const addresses = m[1]
      .split(',')
      .map((ip) => `${ip}:${m[2]}`)
      .filter(isPrivate);
    return addresses.length ? { addresses, id: m[3], token } : null;
  } catch {
    // quiet: a link that is not one is ignored
    return null;
  }
}

// ---------- a native: meeting the others ----------
/** The devices found on the network now (Bonjour), by id: their addresses. */
const found = new Map<string, string[]>();
/** Do `f` with a device at the first of its addresses that answers. */
async function reach<T>(addresses: readonly string[], f: (carry: Carrier) => Promise<T>): Promise<T> {
  const s = shell;
  if (!s) throw new Error('a browser cannot call a device by itself');
  let last: unknown = new Error('it has no address');
  for (const a of addresses)
    try {
      return await f((body) =>
        s.post(a, body).catch((err: unknown) => {
          throw postFailure(err);
        }),
      );
    } catch (err) {
      // an answer at one address says more than silence at another
      if (!(last instanceof Said) || isAbsent(last)) last = err;
    }
  throw last;
}
/** Sync with a device (`token`: joining it). */
const syncAt = (addresses: readonly string[], token?: Uint8Array): Promise<boolean> =>
  reach(addresses, (carry) => sync(here, carry, token));
/** What is being posted now: one at a time, as Android lets go of the last answer at the next POST. */
let running: Promise<void> | null = null;
let again = false;
/** Do `f` when its turn comes. */
async function inLine<T>(f: () => Promise<T>): Promise<T> {
  while (running) await running;
  const doing = f();
  // quiet: the line only waits; a failure is the caller's, through `doing`
  const turn = doing.then(
    () => undefined,
    () => undefined,
  );
  running = turn;
  try {
    return await doing;
  } finally {
    if (running === turn) running = null;
    // asked to sync while this had the line
    if (!running && again && !nearby.busy()) syncFound();
  }
}
/** Join the device a code or a press names, when its turn comes. */
async function joinAt(j: Join): Promise<void> {
  const joined = await inLine(() => syncAt(j.addresses, j.token));
  // refused (already said): the code stays
  if (joined) joinedNow();
  meet().catch((err: unknown) => fail('meet your other devices', err));
}
/** A sync with `id` failed: kept for its row, unless it is only absent. */
function failedWith(id: string, err: unknown): void {
  noteError('sync with one of your devices', err);
  if (isAbsent(err)) return;
  const why = err instanceof Error ? err.message : String(err);
  noteSync(id, { ...syncs[id], failed: { at: Date.now(), why } });
}
/** Sync with each device found, one after another; asked while that runs, or while a device nearby
 * is being joined, once more after it (and no more). */
function syncFound(): void {
  if (!shell || !key) return;
  if (running || nearby.busy()) {
    again = true;
    return;
  }
  again = false;
  running = (async () => {
    // another's device (not one of yours) is only logged; the next time tries again
    for (const [id, addresses] of [...found]) {
      // removed itself meanwhile, it has no key; a removed device is not called
      if (!key) break;
      // a press takes the line: the rest are synced with after it
      if (nearby.busy()) {
        again = true;
        break;
      }
      if (isRemoved(devices(), id)) continue;
      await syncAt(addresses).catch((err: unknown) => {
        if (yours().some((d) => d.id === id)) failedWith(id, err);
        else noteError('sync with a device found on the network', err);
      });
    }
  })().finally(() => {
    running = null;
    if (again && !nearby.busy()) syncFound();
  });
}
/** A device found on the network (or found again): synced with soon, if it is new or its addresses changed. */
function heard(d: Pick<Device, 'id' | 'addresses'>): void {
  if (d.id === deviceId()) return;
  if (!d.addresses.length) {
    found.delete(d.id);
    return;
  }
  const was = found.get(d.id)?.join(',');
  found.set(d.id, d.addresses);
  if (was !== d.addresses.join(',')) soon();
}
let soonTimer = 0;
/** A few seconds after something is kept: one sync for all of it. */
function soon(): void {
  clearTimeout(soonTimer);
  soonTimer = window.setTimeout(syncFound, 4000);
}
// ---------- joining one nearby, by its name (nearby.ts) ----------
/** The page that shows Nearby, as it says: whether it is the page in front, and what to draw again.
 * Until one does, nothing is looked for and no ask is answered. */
let nearbyPage: { shown(): boolean; changed(): void } = { shown: () => false, changed: () => undefined };
export const nearbyOn = (page: typeof nearbyPage): void => {
  nearbyPage = page;
};
/** In front of the person: its page, on screen, with no player over it. */
const onScreen = (): boolean => document.visibilityState === 'visible' && $('player').hidden && nearbyPage.shown();
const nearby = nearbyOf({
  me: () => ({ id: deviceId(), name: me.name }),
  now: () => Date.now(),
  onScreen,
  changed: () => {
    nearbyPage.changed();
    if (again && !nearby.busy()) syncFound();
  },
  post: (peer, body, start) =>
    inLine(() =>
      start()
        ? reach(found.get(peer) ?? [], (carry) => carry(body))
        : Promise.reject(new Error('it is no longer wanted')),
    ),
  join: (peer, token) =>
    joinAt({ id: peer, addresses: found.get(peer) ?? [], token }).catch((err: unknown) =>
      fail('join your other device', err),
    ),
  ensureKey: async () => {
    await keyRead;
    if (!key) await keepKey(makeKey());
  },
  note: noteError,
});
/** What each device found calls itself, as it last answered: one that does not is not listed. */
const names = new Map<string, string>();
/** Whether a found device is one to offer: not this one, not yours, not removed. */
const stranger = (id: string): boolean =>
  id !== deviceId() && !isRemoved(devices(), id) && !yours().some((d) => d.id === id);
/** What Nearby shows now: the devices to offer, the attempt under way, and how the last one ended. */
export function nearbyNow(): View & { rows: { id: string; name: string }[] } {
  const rows = [...names].filter(([id]) => found.has(id) && stranger(id)).map(([id, name]) => ({ id, name }));
  return { ...nearby.view(), rows };
}
/** A device's name, pressed. */
export function nearbyPress(id: string): void {
  const name = names.get(id);
  if (name === undefined) noteError('join a device nearby', new Error('it is no longer found'));
  else nearby.press({ id, name }).catch((err: unknown) => fail('join your other device', err));
}
/** Yes: both show the number. */
export function nearbyYes(): void {
  nearby.yes().catch((err: unknown) => fail('join your other device', err));
}
/** No, and Back within Sync. */
export const nearbyNo = (): void => nearby.cancel();

/** How often a found device is asked its name, while Nearby shows. */
const LOOK_MS = 5000;
let looking = false;
let lookedAt = 0;
let wasShown = false;
async function look(): Promise<void> {
  const before = JSON.stringify([...names]);
  const ids = [...found.keys()].filter(stranger);
  for (const id of names.keys()) if (!ids.includes(id)) names.delete(id);
  for (const id of ids) {
    if (!onScreen() || nearby.busy()) break;
    const name = await nearby.look(id);
    if (name === null) names.delete(id);
    else names.set(id, name);
  }
  if (JSON.stringify([...names]) !== before) nearbyPage.changed();
}
/** Once a second: the attempt's clock, the looking, and Join asking again for a refused network. */
function tick(): void {
  const shown = onScreen();
  if (shown && !wasShown) {
    nearby.opened();
    names.clear();
    lookedAt = 0;
  }
  wasShown = shown;
  nearby.tick();
  if (shown && !looking && !nearby.busy() && Date.now() - lookedAt >= LOOK_MS) {
    looking = true;
    lookedAt = Date.now();
    look()
      .catch((err: unknown) => fail('look for devices nearby', err))
      .finally(() => {
        looking = false;
      });
  }
  // allowed in Settings while Join stayed: taken up without leaving it
  if (joinOpen && !allowed && !retrying && document.visibilityState === 'visible' && Date.now() % 2000 < 1000) {
    retrying = true;
    meet()
      .catch((err: unknown) => fail('meet your other devices', err))
      .finally(() => {
        retrying = false;
      });
  }
}
let retrying = false;

/** Say this device is here, and hear what it is called and where (the network may have changed). */
async function say(): Promise<void> {
  if (!shell) return;
  me = await shell.say({ id: deviceId(), v: VERSION });
  said = true;
}
/** Whether the person allows the local network, without which no device can be met (Android 17 on asks them). */
let allowed = true;
/** Whether the person is being asked for it now: the page says why. */
let asking = false;
/** Whether this device listens and looks for the others: begun once, when the local network is allowed. */
let meeting = false;
/** Whether Join is shown: it must meet even with no key. */
let joinOpen = false;
/** Whether the shell has said where this device can be called. */
let said = false;
/** Be here and meet the others, if the local network is allowed (`ask`: the person is asked first); not allowed, only this device's name is known. */
async function meet(ask = false): Promise<void> {
  const s = shell;
  if (!s) return;
  // an iPhone asks for the local network as soon as it listens: not for someone with no device to meet
  await keyRead;
  if (!ask && !key && !joinOpen) return;
  const may = s.network ? await s.network(ask) : true;
  if (ask) asking = false;
  if (!may) {
    refusedNetwork(ask);
    return;
  }
  if (!meeting) {
    meeting = true;
    try {
      await s.serve((path, body) => (path === '/sync' ? answerSync(body) : Promise.resolve(windowPage())));
      await say();
      await s.find(heard);
    } catch (err) {
      // begun again the next time the app is in front
      meeting = false;
      // an iPhone says its refusal here (Devices.swift): the page says it where it matters
      if (err instanceof Error && err.message.includes('local network is not allowed')) {
        if (allowed || ask) noteError('meet your other devices', err);
        refusedNetwork(ask);
        return;
      }
      throw err;
    }
    allowed = true;
  } else {
    allowed = true;
    await say();
  }
  changed();
  syncFound();
}
/** The network is refused: drawn when that is news (asked again every 2 s on Join, it is not). */
function refusedNetwork(ask: boolean): void {
  const news = allowed || ask;
  allowed = false;
  if (news) changed();
}
const windowPage = (): Uint8Array => new TextEncoder().encode(WINDOW);
/** A request to /sync: a device nearby asking to join, or else a sync's. */
async function answerSync(body: Uint8Array): Promise<Uint8Array> {
  const near = await nearby.answer(body).catch((err: unknown) => {
    // refused as every request that cannot be answered is; why is kept here
    noteError('answer a device nearby', err);
    throw err;
  });
  return near ?? answer(here, body);
}
/** Sync is opened on a device that has your key, or Join: the moment to ask for the local network,
 * where it must be asked for. Never for someone who came to export. */
export function devicesOpened(joining = false): void {
  joinOpen = joining;
  const s = shell;
  if (!s) return;
  const open = (): void => {
    if (!joining && !key) return;
    asking = !!s.network && !meeting;
    if (asking) changed();
    meet(true).catch((err: unknown) => fail('meet your other devices', err));
  };
  if (joining || keyKnown) open();
  else keyRead.then(open).catch((err: unknown) => fail('meet your other devices', err));
}
/** Whether the local network is refused, and whether the person is being asked for it now. */
export const network = (): { allowed: boolean; asking: boolean } => ({ allowed, asking });

/**
 * At launch: on a native, listen, say this device is here, find the others and sync with each, by
 * itself; a #join link (the QR code's) joins the device it names. In a browser, a #join link waits
 * for its press (Sync now). `after` draws the app again when something came in.
 */
export function installDevices(after: () => void): void {
  redraw = after;
  // the sync folder's database, gone with it
  indexedDB.deleteDatabase('bellsilence-folder');
  const join = joinOf(location.hash);
  if (join) history.replaceState(null, '', `${location.pathname}${location.search}`);
  const s = shell;
  if (!s) {
    if (join) {
      pending = join;
      go({ view: 'sync', part: null });
      toast('Join your other device.', { label: 'Sync now', run: syncPressed });
    }
    return;
  }
  (async () => {
    await keyRead;
    await meet(!!join);
    if (join) {
      go({ view: 'sync', part: null });
      await joinAt(join).catch((err: unknown) => fail('join your other device', err));
    }
  })().catch((err: unknown) => fail('meet your other devices', err));
  // come to the front: shown again, or (a desktop window) chosen again from another app
  const front = (): void => {
    meet().catch((err: unknown) => fail('meet your other devices', err));
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') front();
  });
  window.addEventListener('focus', front);
  setInterval(() => {
    if (document.visibilityState === 'visible') syncFound();
  }, 60_000);
  setInterval(tick, 1000);
  // hidden: No is sent at once, before the app is held still
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') nearby.cancel();
  });
  onKeptObjects(soon);
  onKept(soon);
}

// ---------- a browser: the window ----------
/** How the window says its own device did not answer. */
const NO_ANSWER = 'no answer';
/**
 * The window (`/window`, as a native serves it, under a strict CSP): it takes a body only from the
 * official site's page that opened it, carries it to its own device's /sync (the same origin), and
 * hands the answer back to that page alone. It keeps nothing, and shows nothing.
 */
const WINDOW = `<!doctype html><meta charset="utf-8"><title>Bell &amp; Silence</title><script>
const SITE = ${JSON.stringify(ORIGIN)};
addEventListener('message', async (e) => {
  if (e.origin !== SITE || e.source !== opener) return;
  const n = e.data && e.data.n;
  if (typeof n !== 'number' || !(e.data.body instanceof Uint8Array)) return;
  try {
    const r = await fetch('/sync', { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: e.data.body });
    if (!r.ok) return opener.postMessage({ n, error: 'refused' }, SITE);
    opener.postMessage({ n, body: new Uint8Array(await r.arrayBuffer()) }, SITE);
  } catch {
    // quiet: its device did not answer, which is all the page is told
    opener.postMessage({ n, error: '${NO_ANSWER}' }, SITE);
  }
});
if (opener) opener.postMessage('ready', SITE);
</script>`;
/** How long the window at one address has to say it is ready before the next is tried; and an answer, to come (longer than the shell waits for its page, so its refusal comes first). */
const READY_MS = 4000;
const ANSWER_MS = 35_000;
/** The first message from `w` (from `origin`) that `take` takes, or undefined after `ms`, or once `w` is closed. */
function heardFrom<T>(
  w: Window,
  origin: string,
  take: (d: unknown) => T | undefined,
  ms: number,
): Promise<T | undefined> {
  return new Promise((res) => {
    const done = (v: T | undefined): void => {
      removeEventListener('message', on);
      clearTimeout(timer);
      clearInterval(watch);
      res(v);
    };
    const on = (e: MessageEvent): void => {
      if (e.source !== w || e.origin !== origin) return;
      const v = take(e.data);
      if (v !== undefined) done(v);
    };
    addEventListener('message', on);
    const timer = setTimeout(() => done(undefined), ms);
    const watch = setInterval(() => {
      if (w.closed) done(undefined);
    }, 250);
  });
}
/** The window at the first of these addresses to say it is ready (opened at the first, in the press; navigated to each next): its origin; null when it was closed. */
async function windowAt(w: Window, addresses: readonly string[]): Promise<string | null> {
  for (const [i, a] of addresses.entries()) {
    const origin = new URL(`http://${a}`).origin;
    const ready = heardFrom(w, origin, (d) => (d === 'ready' ? true : undefined), READY_MS);
    if (i > 0) w.location.href = `${origin}/window`;
    if (await ready) return origin;
    if (w.closed) return null;
  }
  throw new Said(UNREACHED);
}
/** The carrier through the window at `origin`: each body posted to it, its answer taken from it alone. */
function carrierOf(w: Window, origin: string): Carrier {
  let n = 0;
  return async (body) => {
    const k = ++n;
    const back = heardFrom(
      w,
      origin,
      (d) =>
        typeof d === 'object' && d !== null && (d as { n?: unknown }).n === k
          ? (d as { body?: unknown; error?: unknown })
          : undefined,
      ANSWER_MS,
    );
    w.postMessage({ n: k, body }, origin);
    const a = await back;
    if (!a) throw new Said(UNREACHED);
    if (a.body instanceof Uint8Array) return a.body;
    // the window's two words: no answer from its device, or a refusal
    throw a.error === NO_ANSWER ? new Said(UNREACHED) : new Said(REFUSED, { cause: new Error(String(a.error)) });
  };
}
/** The join a #join link brought to this browser, until it is used: its press is Sync now. */
let pending: Join | null = null;
/** The addresses of the native devices this browser knows, the one met most recently first. */
function remembered(): string[] {
  const natives = devices().filter((d): d is Device => !isGone(d) && d.kind !== 'browser' && d.addresses.length > 0);
  return [...new Set(natives.sort((a, b) => b.met - a.met).flatMap((d) => d.addresses))].filter(isPrivate);
}
/** Whether this browser waits for a press to join. */
export const joinPending = (): boolean => !!pending;
/**
 * Sync, pressed in a browser: the window opened at once (before any await, or it is refused), at
 * the address met most recently; the exchange carried through it; the window closed after.
 */
let pressing = false;
export function syncPressed(): void {
  if (pressing) return;
  const join = pending;
  const addresses = join ? join.addresses : remembered();
  const first = addresses[0];
  if (!first) return;
  const w = window.open(`http://${first}/window`, '_blank', 'popup');
  if (!w) {
    fail(
      'sync with your other devices',
      new Said('your browser blocked the sync window. Allow pop-ups for this page, then try again'),
    );
    return;
  }
  pressing = true;
  // the first address's 'ready' is listened for at once, in the press; the key kept here is read before the exchange
  const at = windowAt(w, addresses);
  (async () => {
    try {
      await keyRead;
      const origin = await at;
      // closed by the person: nothing to say
      if (!origin) return;
      await sync(here, carrierOf(w, origin), join?.token);
      if (join) pending = null;
    } finally {
      pressing = false;
      w.close();
      changed();
    }
  })().catch((err: unknown) => {
    const to = yours().find((d) => d.addresses.some((a) => addresses.includes(a)));
    if (to) failedWith(to.id, err);
    fail('sync with your other devices', err);
  });
}

// ---------- joining, as the page shows it ----------
/** A QR code of `text`, in the brand (qr.ts): dark on light whatever the theme, as a camera reads it best. */
function qrOf(text: string): HTMLElement {
  const box = el('div', 'dqr');
  box.setAttribute('role', 'img');
  box.setAttribute('aria-label', 'QR code that joins another device to this one');
  box.innerHTML = qrSvg(text);
  return box;
}
/** The QR code that joins another device to this one: made with a new token while none lives (and the
 * key, if there is none); drawn anew when it lapses or is used. Null while there is none to show;
 * `noAddress`: this device is on no network another could call it on. */
export function joinCode(): { qr: HTMLElement | null; noAddress: boolean } {
  if (!me.addresses.length) return { qr: null, noAddress: said };
  if (!keyKnown) return { qr: null, noAddress: false };
  if (!key) keepKey(makeKey()).catch((err: unknown) => fail('keep the key your devices share', err));
  if (!shownToken || Date.now() >= shownToken.until) {
    shownToken = { token: makeToken(), until: Date.now() + TOKEN_MS };
    setTimeout(changed, TOKEN_MS + 100);
  }
  return { qr: qrOf(joinLink(me.addresses, shownToken.token)), noAddress: false };
}
/** Whether this device has a camera to scan with (a phone or tablet). */
export const canScan = (): boolean => !!scan;
/** Scan, pressed: another device's QR code, read by the camera, joins it. It throws when it cannot. */
export async function scanned(): Promise<void> {
  const read = scan;
  if (!read) return;
  const text = await read();
  // Cancel: nothing to say
  if (text === null) return;
  const join = text.startsWith(`${SITE}#`) ? joinOf(text.slice(SITE.length)) : null;
  if (!join) throw new Said('it is not another device’s QR code');
  await joinAt(join);
}
/** The code is not shown: its token is let go (a new one is made when it shows again). */
export function devicesLeft(): void {
  joinOpen = false;
  shownToken = null;
}
