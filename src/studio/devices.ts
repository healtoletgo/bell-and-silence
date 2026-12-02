// Devices (DESIGN.md, "Devices"): your copies of Bell & Silence keep in step by meeting on the same
// network. Here: this device's record and the devices it knows, your devices' key, and the exchange
// (sync.ts) given what is kept here. On a native (the desktop app; the iPhone and iPad app), through
// the shell (native.ts): it says it is here, finds the others, answers their requests, and syncs
// with each it finds, by itself: when one appears, when the app comes to the front, a few seconds
// after something is kept, and each minute while in front. And Home's Devices page: your devices,
// this one first, and on a native the QR code that joins another.
import { encode } from 'uqr';
import { el, fail, timeEl, toast } from '../dom.ts';
import { ICONS } from '../icons.ts';
import { base64Of, bytesOf, isGone, type Kept } from '../merge.ts';
import { shell } from '../native.ts';
import * as K from '../score/index.ts';
import { answer, type Device, type Here, makeKey, makeToken, mergeDevices, sync } from '../sync.ts';
import { everything, onKept } from '../time/db.ts';
import { keptFiles } from './media.ts';
import { keptObjects, onKeptObjects, VERSION } from './store.ts';
import { daySaid } from './timeline.ts';
import { bundleFrom, renamed, takeIn } from './transfer.ts';

/** The site a QR code opens: the official one, where a browser keeps its data. */
const SITE = 'https://shawn-vincent.github.io/bell-and-silence/';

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
  } catch {
    // quiet: a list that cannot be read is met again
    return [];
  }
})();
/** Every device this one knows, itself first, as it is now. */
function devices(): Kept<Device>[] {
  const id = deviceId();
  const mine = known.find((d) => d.id === id);
  return [{ id, ...me, met: mine && !isGone(mine) ? mine.met : 0 }, ...known.filter((d) => d.id !== id)];
}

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
    if (devicesShown()) redraw();
  });
async function keepKey(k: Uint8Array): Promise<void> {
  key = k;
  await keyStore((s) => s.put(k, 'key'));
}

// ---------- the exchange, given what is kept here ----------
/** The QR code's token while it lives (two minutes, used once). */
const TOKEN_MS = 120_000;
let shownToken: { token: Uint8Array; until: number } | null = null;
/** Home drawn again, after something came in. */
let redraw: () => void = () => undefined;
/** Whether Home's Devices page shows (it is drawn again as your devices change). */
const devicesShown = (): boolean => !!document.querySelector('#homeSheet.devices');
let newerSaid = false;
let refusedSaid = false;
const here: Here = {
  version: VERSION,
  now: () => Date.now(),
  key: () => key,
  token: () => (shownToken && Date.now() < shownToken.until ? shownToken.token : null),
  devices,
  kept: async () => ({ objects: keptObjects(), sessions: await everything(), files: await keptFiles() }),
  takeIn: async (b) => {
    if (typeof b !== 'object' || b === null) throw new Error('it is not a bundle');
    const t = await takeIn(bundleFrom(b as Record<string, unknown>));
    if (t.renames.length) toast(renamed(t.renames));
    if (t.changed) redraw();
  },
  meet: (ds) => {
    known = mergeDevices(known, ds);
    localStorage.setItem(KNOWN, JSON.stringify(known));
    if (devicesShown()) redraw();
  },
  keepKey,
  used: () => {
    shownToken = null;
    if (devicesShown()) redraw();
  },
  newer: () => {
    if (newerSaid) return;
    newerSaid = true;
    toast('Another of your devices has a newer Bell & Silence; update this one to sync with it.');
  },
  joined: (d) => toast(`${d.name} joined.`),
  refused: () => {
    if (refusedSaid) return;
    refusedSaid = true;
    toast('Could not join: each of these already syncs with other devices.');
  },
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
/** A link's #join, read; null when it is not one. */
export function joinOf(hash: string): Join | null {
  const m = /^#join=([\d.,]+)\/(\d+)\/(d-[a-z0-9]+)\/([\w-]+)$/.exec(hash);
  if (!m?.[1] || !m[2] || !m[3] || !m[4]) return null;
  try {
    const token = bytesOf(m[4].replaceAll('-', '+').replaceAll('_', '/'));
    if (token.length !== 16) return null;
    return { addresses: m[1].split(',').map((ip) => `${ip}:${m[2]}`), id: m[3], token };
  } catch {
    // quiet: a link that is not one is ignored
    return null;
  }
}

// ---------- a native: meeting the others ----------
/** The devices found on the network now (Bonjour), by id: their addresses. */
const found = new Map<string, string[]>();
/** Sync with a device at the first of its addresses that answers (`token`: joining it). */
async function syncAt(addresses: readonly string[], token?: Uint8Array): Promise<void> {
  const s = shell;
  if (!s) return;
  let last: unknown = new Error('it has no address');
  for (const a of addresses)
    try {
      return await sync(here, (body) => s.post(a, body), token);
    } catch (err) {
      last = err;
    }
  throw last;
}
let running: Promise<void> | null = null;
let again = false;
/** Join the device a QR code names, once no sync runs (one at a time). */
async function joinAt(j: Join): Promise<void> {
  while (running) await running;
  const joining = syncAt(j.addresses, j.token);
  // quiet: the line only waits for the join; its failure is the caller's, through `joining`
  running = joining.catch(() => undefined);
  try {
    await joining;
  } finally {
    running = null;
  }
}
/** Sync with each device found, one after another; asked while that runs, once more after it (and no more). */
function syncFound(): void {
  if (!shell || !key) return;
  if (running) {
    again = true;
    return;
  }
  running = (async () => {
    for (const addresses of [...found.values()])
      await syncAt(addresses).catch(() => {
        // quiet: a device not yours (another key), gone, or asleep is simply absent; the next time tries again
      });
  })().finally(() => {
    running = null;
    if (again) {
      again = false;
      syncFound();
    }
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
/** Say this device is here, and hear what it is called and where (the network may have changed). */
async function say(): Promise<void> {
  if (shell) me = await shell.say({ id: deviceId(), v: VERSION });
}

/**
 * At launch: on a native, listen, say this device is here, find the others and sync with each, by
 * itself; a #join link (the QR code's) joins the device it names. `after` draws Home again when
 * something came in.
 */
export function installDevices(after: () => void): void {
  redraw = after;
  const s = shell;
  if (!s) return;
  const join = joinOf(location.hash);
  if (join) history.replaceState(null, '', `${location.pathname}${location.search}`);
  (async () => {
    await keyRead;
    await s.serve((path, body) =>
      path === '/sync' ? answer(here, body) : Promise.reject(new Error('there is no window here yet')),
    );
    await say();
    await s.find(heard);
    if (join) await joinAt(join).catch((err: unknown) => fail('join your other device', err));
    syncFound();
  })().catch((err: unknown) => fail('meet your other devices', err));
  // come to the front: shown again, or (a desktop window) chosen again from another app
  const front = (): void => {
    say()
      .then(syncFound)
      .catch((err: unknown) => fail('meet your other devices', err));
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') front();
  });
  window.addEventListener('focus', front);
  setInterval(() => {
    if (document.visibilityState === 'visible') syncFound();
  }, 60_000);
  onKeptObjects(soon);
  onKept(soon);
}

// ---------- Home's Devices page ----------
/** A QR code of `text`: dark on light whatever the theme, as a camera reads it best. */
function qrOf(text: string): HTMLElement {
  const { data, size } = encode(text, { ecc: 'M', border: 2 });
  let d = '';
  for (const [y, row] of data.entries()) for (const [x, on] of row.entries()) if (on) d += `M${x} ${y}h1v1h-1z`;
  const box = el('div', 'dqr');
  box.setAttribute('role', 'img');
  box.setAttribute('aria-label', 'QR code');
  box.innerHTML = `<svg viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges" aria-hidden="true"><path fill="currentColor" d="${d}"/></svg>`;
  return box;
}
/** The QR code that joins another device to this one: made with a new token while none lives (and the key, if there is none); drawn anew when it lapses or is used. */
function joinQr(): HTMLElement | null {
  if (!me.addresses.length || !keyKnown) return null;
  if (!key) keepKey(makeKey()).catch((err: unknown) => fail('keep the key your devices share', err));
  if (!shownToken || Date.now() >= shownToken.until) {
    shownToken = { token: makeToken(), until: Date.now() + TOKEN_MS };
    setTimeout(() => {
      if (devicesShown()) redraw();
    }, TOKEN_MS + 100);
  }
  return qrOf(joinLink(me.addresses, shownToken.token));
}
/** Home's Devices page is not shown: its QR code's token is let go (a new one is made when it shows again). */
export function devicesLeft(): void {
  shownToken = null;
}
/**
 * Home's Devices page: your devices, this one first, each with its icon, its name, and when it was
 * last met; on a native the QR code to scan; in a browser, how to add one. `close` is the sheet's Close.
 */
export function devicesPage(sheet: HTMLElement, close: HTMLElement): void {
  sheet.classList.add('devices');
  const head = el('div', 'shead');
  head.append(el('h3', null, 'Devices'), close);
  sheet.appendChild(head);
  const list = el('div');
  const now = Date.now();
  for (const d of devices()) {
    if (isGone(d)) continue;
    const row = el('div', 'citem');
    const glyph = el('span', 'glyph');
    glyph.innerHTML = ICONS[d.kind];
    const text = el('span', 'ctext');
    text.appendChild(el('span', 'cname', d.name));
    row.append(glyph, text);
    if (d.id !== deviceId() && d.met)
      row.appendChild(timeEl('span', 'clen', `${daySaid(d.met, now)}, ${K.fmtCivil(new Date(d.met))}`));
    list.appendChild(row);
  }
  sheet.appendChild(list);
  if (!shell) sheet.appendChild(el('p', 'hint', "Scan the QR code in the app's Devices."));
  else {
    const qr = joinQr();
    if (qr) sheet.appendChild(qr);
  }
}
