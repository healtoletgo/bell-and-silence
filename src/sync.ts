// sync: the one exchange between two of your devices (DESIGN.md, "Devices"), the same for every
// device and whatever carries it. Two requests, each a body sealed with your devices' key and each
// carrying `version` and `devices`: the caller's digest (`have`), answered with a bundle of what it
// lacks or holds differently (`give`) and the ids wanted back (`want`); then what was wanted. Each
// side takes in what it is given, as Import does, and merge decides the same way on both, so no
// exchange loses a change and one repeated changes nothing. What is kept here, and how a body
// travels (the carrier), are given to it: it knows no page and no network.
import { Said } from './errors.ts';
import {
  type Bundle,
  base64Of,
  bytesOf,
  type Digest,
  digest,
  FORMAT,
  isGone,
  type Kept,
  lacking,
  less,
  mergeKept,
} from './merge.ts';
import type { Obj } from './score/index.ts';
import type { Session } from './time/session.ts';

/** A name a device goes by, at most, in characters. */
export const NAME = 64;
/** Characters a name may not carry: controls, line breaks, and what turns text about. */
export const CONTROL = /[\p{Cc}\u2028\u2029\u202a-\u202e\u2066-\u2069]/u;
/** A name as it is kept and shown, whoever wrote it: control characters taken out, trimmed, at most
 * NAME long (never half a character). Empty when nothing is left, or it is no text. */
export function cleanName(x: unknown): string {
  if (typeof x !== 'string') return '';
  const plain = x
    .slice(0, 8 * NAME)
    .replace(new RegExp(CONTROL, 'gu'), ' ')
    .replace(/\s+/g, ' ')
    .trim();
  let out = '';
  for (const c of plain) {
    if (out.length + c.length > NAME) break;
    out += c;
  }
  return out.trim();
}
/** What to keep of a name typed for this device: null where it is the system's (blank too), which is
 * then followed. */
export function chosenName(typed: string, system: string | null): string | null {
  const name = cleanName(typed);
  return name === '' || name === system ? null : name;
}

const OCTET = '(25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)';
const ADDRESS = new RegExp(`^${OCTET}\\.${OCTET}\\.${OCTET}\\.${OCTET}(?::([1-9]\\d{0,4}))?$`);
/**
 * Whether an address (IPv4, with a port or not) is on a private network (10/8, 172.16/12,
 * 192.168/16): the only places anything is sent, so a link or a record made elsewhere cannot carry
 * what is kept off your network. Only the plain form passes, four numbers with no leading zero, so
 * that what is judged here is what a URL reads (to it, 010 is 8).
 */
export function isPrivate(address: string): boolean {
  const m = ADDRESS.exec(address);
  if (!m || Number(m[5] ?? 1) > 65_535) return false;
  const a = Number(m[1]);
  const b = Number(m[2]);
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

/** What a device is, as its icon draws it. */
export const KINDS = ['computer', 'phone', 'tablet', 'browser'] as const;
/**
 * One of your devices, as your devices know it. `kind` is only its icon; `addresses` are where it
 * can be called (IPv4 and port; a browser has none); `met` is the latest time any of your devices
 * finished an exchange with it, and is what merging two lists of them goes by.
 */
export interface Device {
  id: string;
  name: string;
  kind: (typeof KINDS)[number];
  addresses: string[];
  met: number;
}
/**
 * Two lists of devices as one: by id, the one met latest (merge.ts mergeKept, on `met`); a removed
 * device (its tombstone) always stays removed, however late it was met.
 */
export function mergeDevices(a: readonly Kept<Device>[], b: readonly Kept<Device>[]): Kept<Device>[] {
  const all = [...a, ...b];
  const gone = mergeKept(all.filter(isGone), [], () => 0);
  const ids = new Set(gone.map((d) => d.id));
  return mergeKept<Device>(
    gone,
    all.filter((d) => !ids.has(d.id)),
    (d) => d.met,
  );
}
/** Whether a list says this device was removed. */
export const isRemoved = (ds: readonly Kept<Device>[], id: string): boolean => ds.some((d) => d.id === id && isGone(d));

/** What carries a sealed body to the other device's /sync and brings back its answer. */
export type Carrier = (body: Uint8Array) => Promise<Uint8Array>;

/** This device, as the exchange sees it: what it keeps, its key, and what it is told. */
export interface Here {
  /** the store's version (store.ts VERSION) */
  version: number;
  /** the time now (a clock, so a test can set it) */
  now(): number;
  /** your devices' key (32 bytes), if this device has one */
  key(): Uint8Array | null;
  /** the token this device's QR code shows while it lives (null: none shown) */
  token(): Uint8Array | null;
  /** every device this one knows, itself first (with its addresses now) */
  devices(): Kept<Device>[];
  /** everything kept here: things and sessions (tombstones too), and the files by id */
  kept(): Promise<{ objects: Kept<Obj>[]; sessions: Kept<Session>[]; files: Map<string, Blob> }>;
  /** a bundle given by the device `from`, taken in as Import takes one in (it throws when it is not
   * one); where known, how many sessions came that were not here */
  takeIn(b: unknown, from?: string): Promise<unknown>;
  /** whether the token may be used by this device (none: by any that has it) */
  admits?(id: string): boolean;
  /** device records to keep, merged with those kept (mergeDevices) */
  meet(ds: Kept<Device>[]): void;
  /** this device was removed from your devices: its key, its devices and what it kept of syncs go,
   * and it takes a new id; what is yours stays */
  left(): Promise<void>;
  /** the key a join agreed, kept */
  keepKey(k: Uint8Array): Promise<void>;
  /** the token was used: it is let go */
  used(): void;
  /** an exchange with this device finished: its version, and what it now has (none: not known, it is
   * older and was given nothing) */
  synced(id: string, version: number, had: Digest | undefined): void;
  /** a newcomer joined through this device's QR code */
  joined(d: Device): void;
  /** a join was refused: each side already shares another key with other devices */
  refused(): void;
  /** a file wanted by another device is over LARGEST (`bytes`), and was not given */
  tooLarge(bytes: number): void;
}

/** How many bytes of files one exchange gives: the rest stay wanted, and come next time. */
export const BUDGET = 8 * 1024 * 1024;
/**
 * The largest file an exchange gives. A carrier takes a body of 64 MB at most, and a file is a third
 * larger inside one: a larger file given would have the whole body refused, and nothing after it
 * would ever come. So it stays where it is, and the device that holds it says so.
 */
export const LARGEST = 45 * 1024 * 1024;

// ---------- sealing ----------
const aes = (raw: Uint8Array, use: KeyUsage): Promise<CryptoKey> =>
  crypto.subtle.importKey('raw', new Uint8Array(raw), 'AES-GCM', false, [use]);
/** A new key for your devices: 256 random bits. */
export const makeKey = (): Uint8Array => crypto.getRandomValues(new Uint8Array(32));
/** A new token for a QR code: 128 random bits. */
export const makeToken = (): Uint8Array => crypto.getRandomValues(new Uint8Array(16));
/** The key a join's first exchange is sealed with: HKDF of the token. */
export async function tokenKey(token: Uint8Array): Promise<Uint8Array> {
  const base = await crypto.subtle.importKey('raw', new Uint8Array(token), 'HKDF', false, ['deriveBits']);
  const info = new TextEncoder().encode('bell-and-silence join');
  return new Uint8Array(
    await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(), info }, base, 256),
  );
}
/** A value sealed with a key: AES-256-GCM, a random 96-bit IV before the sealed JSON. */
export async function seal(key: Uint8Array, x: unknown): Promise<Uint8Array> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const out = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    await aes(key, 'encrypt'),
    new TextEncoder().encode(JSON.stringify(x)),
  );
  const body = new Uint8Array(12 + out.byteLength);
  body.set(iv);
  body.set(new Uint8Array(out), 12);
  return body;
}
/** A sealed body opened with a key: it throws when the body does not open with it (another key, or changed). */
export async function open(key: Uint8Array, body: Uint8Array): Promise<unknown> {
  if (body.length < 12 + 16) throw new Error('it is not sealed');
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: new Uint8Array(body.subarray(0, 12)) },
    await aes(key, 'decrypt'),
    new Uint8Array(body.subarray(12)),
  );
  return JSON.parse(new TextDecoder().decode(plain)) as unknown;
}
const same = (a: Uint8Array | null, b: Uint8Array | null): boolean =>
  !!a && !!b && a.length === b.length && a.every((x, i) => x === b[i]);

// ---------- the messages ----------
/** What a request or an answer carries; every one has `version` and `devices`. */
interface Message {
  version: number;
  devices: Kept<Device>[];
  /** the caller's digest (the first request) */
  have?: Digest;
  /** what the other lacks or holds differently */
  give?: Bundle;
  /** the ids wanted back (the first answer) */
  want?: string[];
  /** a join: the caller's key, if it has one; in the answer, the key agreed (none: refused) */
  key?: string;
}
const isDevice = (d: unknown): d is Kept<Device> =>
  typeof d === 'object' &&
  d !== null &&
  typeof (d as { id?: unknown }).id === 'string' &&
  (isGone(d as Kept<Device>)
    ? Number.isFinite((d as { deleted: unknown }).deleted)
    : typeof (d as Device).name === 'string' &&
      (KINDS as readonly string[]).includes((d as Device).kind) &&
      Array.isArray((d as Device).addresses) &&
      (d as Device).addresses.every((a) => typeof a === 'string') &&
      Number.isFinite((d as Device).met));
const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const strings = (x: unknown): x is string[] => Array.isArray(x) && x.every((s) => typeof s === 'string');
const isDigest = (x: unknown): x is Digest =>
  isRecord(x) &&
  [x['objects'], x['sessions']].every((r) => isRecord(r) && Object.values(r).every((h) => typeof h === 'string')) &&
  strings(x['files']);
/** A key as a message carries it: 32 bytes in base64; anything else is none. */
const keyOf = (s: unknown): Uint8Array | null => {
  if (typeof s !== 'string') return null;
  try {
    const k = bytesOf(s);
    return k.length === 32 ? k : null;
  } catch {
    // quiet: not base64 is no key, and a join with no key agreed is refused
    return null;
  }
};
/** A message as opened: what cannot be one throws; what it carries is of its form, or not there. */
function messageOf(x: unknown): Message {
  if (!isRecord(x) || typeof x['version'] !== 'number' || !Array.isArray(x['devices']))
    throw new Error('it is not a message from Bell & Silence');
  const { have, give, want, key } = x;
  return {
    version: x['version'],
    // a name from elsewhere is held to what a name may be
    devices: x['devices']
      .filter(isDevice)
      .map((d) =>
        isGone(d) ? d : { ...d, name: cleanName(d.name) || 'A device', addresses: d.addresses.filter(isPrivate) },
      ),
    ...(isDigest(have) ? { have } : {}),
    ...(isRecord(give) ? { give: give as unknown as Bundle } : {}),
    ...(strings(want) ? { want } : {}),
    ...(typeof key === 'string' ? { key } : {}),
  };
}

/** A bundle of these ids of what is kept: things, sessions, and files inside it up to the budget (always one, so a large file still goes). */
async function bundleOf(here: Here, kept: Awaited<ReturnType<Here['kept']>>, ids: readonly string[]): Promise<Bundle> {
  const want = new Set(ids);
  const assets: Bundle['assets'] = {};
  let size = 0;
  for (const [id, b] of [...kept.files].sort(([x], [y]) => (x < y ? -1 : 1))) {
    if (!want.has(id)) continue;
    if (b.size > LARGEST) {
      here.tooLarge(b.size);
      continue;
    }
    if (size > 0 && size + b.size > BUDGET) continue;
    size += b.size;
    assets[id] = { type: b.type, data: base64Of(new Uint8Array(await b.arrayBuffer())) };
  }
  return {
    format: FORMAT,
    version: here.version,
    objects: kept.objects.filter((k) => want.has(k.id)),
    sessions: kept.sessions.filter((k) => want.has(k.id)),
    assets,
  };
}
/** Whether a bundle brought nothing: what was kept, and its digest, still stand. */
const empty = (b: Bundle | undefined): boolean =>
  !b || (!b.objects.length && !b.sessions.length && !Object.keys(b.assets).length);
/** The ids of `wanted` that `given` does not carry. */
const missing = (wanted: readonly string[], given: Bundle): string[] => {
  const sent = new Set([...given.objects, ...given.sessions].map((k) => k.id).concat(Object.keys(given.assets)));
  return wanted.filter((id) => !sent.has(id));
};
/** An exchange answered and not yet ended, by the caller's id: what it was not given, and the digest then. */
const answered = new WeakMap<Here, Map<string, { missed: string[]; have: Digest }>>();
/** The device that sent a message, as it said itself (its first), met now. */
const sender = (m: Message, now: number): Device | null => {
  const d = m.devices[0];
  return d && !isGone(d) ? { ...d, met: now } : null;
};
/** This device's own record, met now. */
const self = (here: Here, now: number): Kept<Device>[] => {
  const d = here.devices()[0];
  return d && !isGone(d) ? [{ ...d, met: now }] : [];
};
/** Whether a device knows only itself: it has met none of your devices. */
const alone = (ds: readonly Kept<Device>[]): boolean => ds.filter((d) => !isGone(d)).length < 2;
/**
 * The key a join agrees on, or null when it is refused. One side without a key takes the other's;
 * two different keys: a side that has met no other device takes the other's (the device shown's
 * when neither has: it made its own to show the code); both have met others: refused.
 */
export function agreed(
  shown: { key: Uint8Array | null; alone: boolean },
  caller: { key: Uint8Array | null; alone: boolean },
): Uint8Array | null {
  if (!caller.key || same(shown.key, caller.key)) return shown.key;
  if (!shown.key) return caller.key;
  if (caller.alone) return shown.key;
  if (shown.alone) return caller.key;
  return null;
}

// ---------- the caller ----------
/** Another device's answer, opened: one that cannot be read says so, and why is under it. */
async function read(key: Uint8Array, body: Uint8Array): Promise<Message> {
  try {
    return messageOf(await open(key, body));
  } catch (err) {
    throw new Said('what your other device sent could not be read. Join the two again with its QR code', {
      cause: err,
    });
  }
}
/**
 * Sync with another device through `carry`: the first request sealed with your devices' key, or,
 * joining with the token from its QR code, with the token's key (the key itself then agreed; refused,
 * `here` is told and nothing is exchanged). It throws when a body does not open or does not come.
 */
export async function sync(here: Here, carry: Carrier, token?: Uint8Array): Promise<boolean> {
  const kept = await here.kept();
  const joining = token ? await tokenKey(token) : null;
  const first = joining ?? here.key();
  if (!first) throw new Error('this device has not joined your others');
  const own = here.key();
  const me = myId(here);
  const before = await digest({ ...kept, files: kept.files.keys() });
  const ask: Message = {
    version: here.version,
    devices: here.devices(),
    have: before,
    ...(joining && own ? { key: base64Of(own) } : {}),
  };
  const back = await read(first, await carry(await seal(first, ask)));
  // a removed device is neither heard nor given anything
  if (removedHere(here, back)) return false;
  // before anything is taken in, or a join's refusal said
  if (isRemoved(back.devices, me)) {
    await here.left();
    return false;
  }
  let key = own;
  if (joining) {
    key = keyOf(back.key);
    if (!key) {
      here.refused();
      return false;
    }
    if (!same(key, own)) await here.keepKey(key);
  }
  if (!key) throw new Error('this device has not joined your others');
  // it has just been removed itself, and has nothing to say
  if (!back.devices.length) return false;
  // this one may have been removed while it waited (another exchange said so)
  if (myId(here) !== me) return false;
  // the newer takes from the older (it can read it) and gives nothing; the older takes nothing
  if (back.version <= here.version && back.give) await here.takeIn(back.give, back.devices[0]?.id);
  const give = back.version < here.version ? [] : (back.want ?? []);
  const after = await here.kept();
  const given = await bundleOf(here, after, give);
  const then: Message = { version: here.version, devices: here.devices(), give: given };
  const done = await read(key, await carry(await seal(key, then)));
  if (myId(here) !== me || removedHere(here, done)) return false;
  if (isRemoved(done.devices, me)) {
    await here.left();
    return false;
  }
  const now = here.now();
  const them = sender(done, now);
  here.meet([...done.devices, ...(them ? [them] : []), ...self(here, now)]);
  // an older one was given nothing: what it has is not known
  if (them) {
    // worked out again only when something came in
    const holds =
      back.version > here.version || empty(back.give) ? before : await digest({ ...after, files: after.files.keys() });
    here.synced(
      them.id,
      back.version,
      back.version < here.version ? undefined : less(holds, missing(back.want ?? [], given)),
    );
  }
  return true;
}

/** This device's own id, as it is now. */
const myId = (here: Here): string => here.devices()[0]?.id ?? '';
/** Whether a message is from a device removed here (its sender says itself first). */
const removedHere = (here: Here, m: Message): boolean => isRemoved(here.devices(), m.devices[0]?.id ?? '');

/**
 * Tell a device the devices known here, and nothing else: how a removed one hears it, if it can be
 * called now. It throws when it cannot be.
 */
export async function tell(here: Here, carry: Carrier): Promise<void> {
  const key = here.key();
  if (!key) throw new Error('this device has not joined your others');
  const say: Message = { version: here.version, devices: here.devices() };
  await read(key, await carry(await seal(key, say)));
}

// ---------- the callee ----------
/**
 * Answer a request to this device's /sync: opened with your devices' key, or with the token's while
 * this device shows its QR code (a join: the token is used, the key agreed, the newcomer listed at
 * once). It throws when the body does not open (refused, quietly) or is no message.
 */
export async function answer(here: Here, body: Uint8Array): Promise<Uint8Array> {
  const own = here.key();
  let sealer = own;
  let m: Message | null = null;
  if (own)
    try {
      m = messageOf(await open(own, body));
    } catch {
      // quiet: not sealed with the key; it may be a join, sealed with the token's
      m = null;
    }
  let joining = false;
  if (!m) {
    const token = here.token();
    if (!token) throw new Error('it did not open');
    sealer = await tokenKey(token);
    m = messageOf(await open(sealer, body));
    // the token opens only a join's first request: anything else sealed with it is refused
    if (!m.have || (here.admits && !here.admits(m.devices[0]?.id ?? ''))) throw new Error('it did not open');
    joining = true;
  }
  if (!sealer) throw new Error('it did not open');
  const me = myId(here);
  // a removed device is answered with the device list only: nothing else given or taken (a join's code stays unused)
  if (removedHere(here, m)) return seal(sealer, { version: here.version, devices: here.devices() } satisfies Message);
  if (joining) here.used();
  // removed: before anything is taken in, or a join's refusal said
  if (isRemoved(m.devices, me)) {
    await here.left();
    return seal(sealer, { version: here.version, devices: [] } satisfies Message);
  }
  const now = here.now();
  const them = sender(m, now);
  if (m.have) {
    // the newer of the two gives nothing, and takes what it is given
    let key: string | undefined;
    if (joining) {
      const k = agreed({ key: own, alone: alone(here.devices()) }, { key: keyOf(m.key), alone: alone(m.devices) });
      if (!k) {
        here.refused();
        return seal(sealer, { version: here.version, devices: here.devices() } satisfies Message);
      }
      if (!same(k, own)) await here.keepKey(k);
      key = base64Of(k);
      if (them) {
        here.meet([...m.devices, them, ...self(here, now)]);
        here.joined(them);
      }
    }
    const kept = await here.kept();
    const have = await digest({ ...kept, files: kept.files.keys() });
    const { give, want } = lacking(have, m.have);
    const given = await bundleOf(here, kept, m.version < here.version ? [] : give);
    if (them) {
      const of = answered.get(here) ?? new Map<string, { missed: string[]; have: Digest }>();
      answered.set(here, of.set(them.id, { missed: missing(give, given), have }));
    }
    return seal(sealer, {
      version: here.version,
      devices: here.devices(),
      give: given,
      want: m.version > here.version ? [] : want,
      ...(key ? { key } : {}),
    } satisfies Message);
  }
  if (m.give && m.version <= here.version) await here.takeIn(m.give, them?.id);
  // removed while it took in: nothing of that exchange is kept of devices
  if (myId(here) !== me) return seal(sealer, { version: here.version, devices: [] } satisfies Message);
  here.meet([...m.devices, ...(them ? [them] : []), ...self(here, now)]);
  if (them) {
    const was = answered.get(here)?.get(them.id);
    // an older caller took nothing from this one: what it has is not known
    let had: Digest | undefined;
    if (m.version >= here.version) {
      let holds = was && empty(m.give) ? was.have : undefined;
      if (!holds) {
        const kept = await here.kept();
        holds = await digest({ ...kept, files: kept.files.keys() });
      }
      had = less(holds, was?.missed ?? []);
    }
    here.synced(them.id, m.version, had);
  }
  return seal(sealer, { version: here.version, devices: here.devices() } satisfies Message);
}
