// nearby: joining a device on your network by pressing its name (DESIGN.md, "Devices", "Nearby"). One
// join, by a token: a QR code carries it; here the two devices agree it, and each person says that
// both show the same number. No key and no token crosses the network: both derive the token from
// fresh ECDH keys, and then the join is sync.ts's, unchanged. A presses, B is asked. Pure: no page,
// no network, no storage; the clock, the carrier and what a Yes needs are given to it.
//
//   look    A {look: B's id}                     B {name}
//   ask     A {ask: {id, name, to, commit}}      B {public} or {busy: true}     commit = SHA-256(A's key)
//   reveal  A {public}                           B {} once the hash matches
//   match   A, every second: sealed {from, match: true|false|null}             B the same form
import { base64Of, bytesOf } from './merge.ts';
import { CONTROL, cleanName, NAME, open, seal } from './sync.ts';

/** Nearby's own messages are all smaller than this; anything as large is a sync's. */
const LARGEST_BODY = 4096;
/** An ask whose key is not revealed ends; so does an attempt that hears nothing. */
const UNREVEALED_MS = 10_000;
const SILENT_MS = 10_000;
/** No attempt outlives this. */
const ATTEMPT_MS = 120_000;
/** Asks answered each time Sync is opened: each is one guess at the number for whoever asks. */
export const ASKS = 5;

const LABEL = 'bell-and-silence nearby';
const ID = /^d-[a-z0-9]{1,40}$/;

export interface NearbyHost {
  /** this device, as it says itself */
  me(): { id: string; name: string };
  /** the time now (a clock, so a test can set it) */
  now(): number;
  /** whether Sync (the page or its Join) is in front of the person: only then is anything asked or answered */
  onScreen(): boolean;
  /** whether + (where devices are added) is in front: only then is a name given or asked for, and a
   * new ask answered. An ask already standing goes on with onScreen() */
  adding(): boolean;
  /** what view() says has changed */
  changed(): void;
  /** POST to a found device, when its turn comes: `start` says then whether it is still wanted */
  post(peer: string, body: Uint8Array, start: () => boolean): Promise<Uint8Array>;
  /** join the device `peer` with the token agreed (A's side; sync.ts); what fails is said there */
  join(peer: string, token: Uint8Array): Promise<void>;
  /** whether a join by a code is under way here: then no number is begun, and an ask hears busy */
  engaged?(): boolean;
  /** have your devices' key before saying Yes (B's side), made if there is none */
  ensureKey(): Promise<void>;
  /** a failure that is not shown: a device merely absent, or a message refused */
  note(doing: string, err: unknown): void;
}

/** How the last attempt ended, when it did not join. */
export type Outcome = 'no-here' | 'no-there' | 'time' | 'silent' | 'busy' | 'too-many' | 'two-sets' | 'old';
export interface View {
  attempt: {
    role: 'a' | 'b';
    /** what the other device calls itself */
    name: string;
    /** "042 917", once both sides can show it */
    number: string | null;
    /** Yes was pressed here */
    yes: boolean;
    /** both said Yes */
    joining: boolean;
  } | null;
  said: { outcome: Outcome; name: string } | null;
}

interface Agreed {
  token: Uint8Array;
  key: Uint8Array;
  number: string;
}
interface Attempt {
  role: 'a' | 'b';
  peer: { id: string; name: string };
  started: number;
  /** when the other was last heard (A: when the ask left, until then 0) */
  heard: number;
  /** B: A's commitment, and B's private key and public key */
  commit?: string;
  pair?: CryptoKeyPair;
  mine: string;
  agreed?: Agreed;
  yes: boolean;
  theirs: boolean;
  /** A: a match is on its way */
  sending: boolean;
  /** A: sync is joining with the token */
  joining: boolean;
}

const utf8 = new TextEncoder();
const sha256 = async (b: Uint8Array): Promise<Uint8Array> =>
  new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(b)));

/** A fresh key pair for one attempt, and its public key as sent. */
export async function fresh(): Promise<{ pair: CryptoKeyPair; mine: string }> {
  const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
  return { pair, mine: base64Of(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))) };
}
export const commitOf = async (mine: string): Promise<string> => base64Of(await sha256(bytesOf(mine)));

/** What both sides derive from their own private key and the other's public one: the token, the
 * sealing key and the number, bound to who asked whom, under which names and keys. */
export async function derive(
  pair: CryptoKeyPair,
  other: string,
  said: { commit: string; aId: string; aName: string; bId: string; bPublic: string; aPublic: string },
): Promise<Agreed> {
  const peer = await crypto.subtle.importKey(
    'raw',
    new Uint8Array(bytesOf(other)),
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    [],
  );
  const secret = await crypto.subtle.deriveBits({ name: 'ECDH', public: peer }, pair.privateKey, 256);
  const base = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']);
  const transcript = await sha256(
    utf8.encode(JSON.stringify([said.commit, said.aId, said.aName, said.bId, said.bPublic, said.aPublic])),
  );
  const info = new Uint8Array([...utf8.encode(LABEL), ...transcript]);
  const bits = new Uint8Array(
    await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(), info }, base, 56 * 8),
  );
  const six = String(new DataView(bits.buffer).getBigUint64(48) % 1_000_000n).padStart(6, '0');
  return { token: bits.slice(0, 16), key: bits.slice(16, 48), number: `${six.slice(0, 3)} ${six.slice(3)}` };
}

// ---------- what a message may hold ----------
const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isName = (x: unknown): x is string =>
  typeof x === 'string' && x.length > 0 && x.length <= NAME && !CONTROL.test(x);
const isId = (x: unknown): x is string => typeof x === 'string' && ID.test(x);
/** Base64 of exactly `n` bytes. */
const isBytes = (x: unknown, n: number): x is string => {
  if (typeof x !== 'string' || x.length > 2 * n) return false;
  try {
    const b = bytesOf(x);
    return b.length === n && base64Of(b) === x;
  } catch {
    // quiet: not base64 is not the form, and the message is refused
    return false;
  }
};
const isPublic = (x: unknown): x is string => isBytes(x, 65);
/** A body as one of nearby's plain messages, or null: then it is sync's, or nothing. */
function plain(body: Uint8Array): Record<string, unknown> | null {
  // a sealed body may begin with "{" by chance: it then does not parse
  if (body.length >= LARGEST_BODY || body[0] !== 0x7b) return null;
  try {
    const x: unknown = JSON.parse(new TextDecoder().decode(body));
    return isRecord(x) ? x : null;
  } catch {
    // quiet: not JSON is not one of these; sync's answer() says what it is
    return null;
  }
}
const json = (x: unknown): Uint8Array => utf8.encode(JSON.stringify(x));
/** This device's name as it may be sent. */
const named = (name: string): string => cleanName(name) || 'A device';

export interface Nearby {
  view(): View;
  /** whether an attempt is under way: sync holds its own calls meanwhile */
  busy(): boolean;
  /** what a found device calls itself, or null when it does not answer (it is then not listed) */
  look(id: string): Promise<string | null>;
  /** its name pressed (A) */
  press(peer: { id: string; name: string }): Promise<void>;
  yes(): Promise<void>;
  /** No, Back, leaving Sync, hiding the app or opening the player */
  cancel(): void;
  /** ended without a word: a join by a code takes its place */
  drop(): void;
  /** the join was refused, each side syncing with others already */
  refused(name: string): void;
  /** Sync opened anew: asks are counted from none, and what was said goes */
  opened(): void;
  /** about once a second: what has lapsed ends, and A asks how it stands */
  tick(): void;
  /** a request to /sync: nearby's answer, or null when it is not one (or is refused): then sync's */
  answer(body: Uint8Array): Promise<Uint8Array | null>;
  /** the token B joins by: only once Yes was pressed here and A's Yes has come */
  token(): Uint8Array | null;
  /** the token was used */
  used(): void;
}

export function nearbyOf(host: NearbyHost): Nearby {
  let at: Attempt | null = null;
  let said: View['said'] = null;
  let asks = 0;
  /** An attempt No was said to here, until the other has heard it. */
  let refused: { peer: string; key: Uint8Array; until: number } | null = null;

  const end = (outcome: Outcome | null): void => {
    const a = at;
    at = null;
    if (a && outcome) said = { outcome, name: a.peer.name };
    host.changed();
  };
  const attempt = (role: 'a' | 'b', peer: Attempt['peer']): Attempt => ({
    role,
    peer,
    started: host.now(),
    heard: role === 'a' ? 0 : host.now(),
    mine: '',
    yes: false,
    theirs: false,
    sending: false,
    joining: false,
  });

  /** A: how it stands, asked; and the join, once both have said Yes. */
  async function pump(a: Attempt): Promise<void> {
    const agreed = a.agreed;
    if (a.sending || a.joining || !agreed) return;
    a.sending = true;
    try {
      const sent = a.yes;
      const body = await seal(agreed.key, { from: host.me().id, match: sent ? true : null });
      const x = await open(agreed.key, await host.post(a.peer.id, body, () => at === a));
      // `from` stops this device's own message sent back from passing as the other's
      if (!isRecord(x) || x['from'] !== a.peer.id) throw new Error('it is not the other device’s answer');
      const match = x['match'];
      if (match !== true && match !== false && match !== null) throw new Error('its match is not true, false or null');
      if (at !== a) return;
      a.heard = host.now();
      if (match === false) return end('no-there');
      if (match !== true) return;
      a.theirs = true;
      // joined only once the other has had this Yes too
      if (!sent || !host.onScreen()) return host.changed();
      a.joining = true;
      host.changed();
      try {
        await host.join(a.peer.id, agreed.token);
      } finally {
        if (at === a) end(null);
      }
    } catch (err) {
      // silence ends it (tick); why is in the log
      host.note('ask the other device how the join stands', err);
    } finally {
      a.sending = false;
    }
  }

  function cancel(): void {
    const a = at;
    if (!a || a.joining) return;
    if (a.agreed) {
      if (a.role === 'b') refused = { peer: a.peer.id, key: a.agreed.key, until: host.now() + SILENT_MS };
      else
        seal(a.agreed.key, { from: host.me().id, match: false })
          .then((b) => host.post(a.peer.id, b, () => true))
          .catch((err: unknown) => host.note('tell the other device No', err));
    }
    // asked and not yet shown a number: nothing was seen here, so nothing is said
    end(a.agreed || a.role === 'a' ? 'no-here' : null);
  }

  async function press(peer: Attempt['peer']): Promise<void> {
    if (at || host.engaged?.()) return;
    const a = attempt('a', peer);
    at = a;
    said = null;
    host.changed();
    const post = async (x: unknown): Promise<Record<string, unknown>> => {
      const back = await host.post(peer.id, json(x), () => {
        if (at !== a) return false;
        a.heard ||= host.now();
        return true;
      });
      const y = plain(back);
      if (!y) throw new Error('it did not answer as a device nearby does');
      return y;
    };
    try {
      const { pair, mine } = await fresh();
      const commit = await commitOf(mine);
      if (at !== a) return;
      const me = host.me();
      const name = named(me.name);
      const back = await post({ ask: { id: me.id, name, to: peer.id, commit } });
      if (at !== a) return;
      if (back['busy'] === true) return end('busy');
      const theirs = back['public'];
      if (!isPublic(theirs)) throw new Error('its key is not a key');
      const agreed = await derive(pair, theirs, {
        commit,
        aId: me.id,
        aName: name,
        bId: peer.id,
        bPublic: theirs,
        aPublic: mine,
      });
      await post({ public: mine });
      if (at !== a) return;
      a.agreed = agreed;
      a.heard = host.now();
      host.changed();
    } catch (err) {
      host.note('ask a device nearby to join', err);
      if (at === a) end('silent');
    }
  }

  async function asked(x: unknown): Promise<Uint8Array | null> {
    const me = host.me();
    if (!isRecord(x)) return null;
    const { id, name, to, commit } = x;
    if (!isId(id) || id === me.id || !isName(name) || to !== me.id || !isBytes(commit, 32)) return null;
    if (host.engaged?.()) return json({ busy: true });
    // both pressed: the lower id's ask stands, and the other drops its own
    if (at && !(at.role === 'a' && !at.agreed && at.peer.id === id && id < me.id)) return json({ busy: true });
    if (asks >= ASKS) {
      said = { outcome: 'too-many', name };
      host.changed();
      return null;
    }
    asks++;
    const b = attempt('b', { id, name });
    b.commit = commit;
    at = b;
    said = null;
    const { pair, mine } = await fresh();
    if (at !== b) return null;
    b.pair = pair;
    b.mine = mine;
    host.changed();
    return json({ public: mine });
  }

  async function revealed(theirs: unknown): Promise<Uint8Array | null> {
    const b = at;
    if (b?.role !== 'b' || b.agreed || !b.pair || !b.commit || !isPublic(theirs)) return null;
    // a key that is not the one committed to is refused: only the asker's own passes
    if ((await commitOf(theirs)) !== b.commit) return null;
    const agreed = await derive(b.pair, theirs, {
      commit: b.commit,
      aId: b.peer.id,
      aName: b.peer.name,
      bId: host.me().id,
      bPublic: b.mine,
      aPublic: theirs,
    });
    if (at !== b || b.agreed) return null;
    b.agreed = agreed;
    b.heard = host.now();
    host.changed();
    return json({});
  }

  /** A sealed match, as B hears it; null when the body does not open with this attempt's key. */
  async function matched(body: Uint8Array): Promise<Uint8Array | null> {
    const me = host.me().id;
    const tries = [
      ...(refused && host.now() < refused.until ? [{ peer: refused.peer, key: refused.key, b: null }] : []),
      ...(at?.role === 'b' && at.agreed ? [{ peer: at.peer.id, key: at.agreed.key, b: at }] : []),
    ];
    for (const t of tries) {
      let x: unknown;
      try {
        x = await open(t.key, body);
      } catch {
        // quiet: not sealed with this attempt's key; sync's answer() takes it
        continue;
      }
      // `from` stops this device's own message sent back from passing as the other's
      if (!isRecord(x) || x['from'] !== t.peer) return null;
      const match = x['match'];
      if (match !== true && match !== false && match !== null) return null;
      if (!t.b) return seal(t.key, { from: me, match: false });
      if (at !== t.b) return null;
      t.b.heard = host.now();
      const yes = t.b.yes ? true : null;
      if (match === false) end('no-there');
      else if (match === true && !t.b.theirs) {
        t.b.theirs = true;
        host.changed();
      }
      return seal(t.key, { from: me, match: yes });
    }
    return null;
  }

  return {
    view: () => ({
      attempt: at && {
        role: at.role,
        name: at.peer.name,
        number: at.agreed?.number ?? null,
        yes: at.yes,
        joining: at.joining || (at.yes && at.theirs),
      },
      said,
    }),
    busy: () => at !== null,
    look: async (id) => {
      try {
        const x = plain(await host.post(id, json({ look: id }), () => host.onScreen() && host.adding()));
        return x && isName(x['name']) ? x['name'] : null;
      } catch (err) {
        host.note('look at a device nearby', err);
        return null;
      }
    },
    press,
    drop: () => {
      cancel();
      said = null;
    },
    refused: (name) => {
      said = { outcome: 'two-sets', name };
      host.changed();
    },
    yes: async () => {
      const a = at;
      if (!a?.agreed || a.yes) return;
      if (a.role === 'b') await host.ensureKey();
      if (at !== a) return;
      a.yes = true;
      host.changed();
      if (a.role === 'a') await pump(a);
    },
    cancel,
    opened: () => {
      asks = 0;
      said = null;
    },
    tick: () => {
      const a = at;
      if (!a) return;
      // however it goes, a join that does not end is given up
      if (a.joining) return host.now() - a.started > 2 * ATTEMPT_MS ? end('silent') : undefined;
      if (!host.onScreen()) return cancel();
      const now = host.now();
      if (a.role === 'b' && !a.agreed) {
        if (now - a.started > UNREVEALED_MS) {
          host.note('join a device that asked', new Error('it never showed its key'));
          end(null);
        }
      } else if (now - a.started > ATTEMPT_MS) end('time');
      else if (a.heard && now - a.heard > SILENT_MS) end('silent');
      else if (a.role === 'a' && a.agreed)
        pump(a).catch((err: unknown) => host.note('ask the other device how the join stands', err));
    },
    answer: async (body) => {
      const x = plain(body);
      if (!x) {
        // leaving Sync answers No
        if (at && !host.onScreen()) cancel();
        return await matched(body);
      }
      if (!host.onScreen()) return null;
      if ('public' in x) return revealed(x['public']);
      // joining, this device is off + and still answers who asks: both pressed at once, or it is busy
      if ('ask' in x && (at || host.engaged?.())) return asked(x['ask']);
      if (!host.adding()) return null;
      if (x['look'] === host.me().id) return json({ name: named(host.me().name) });
      if ('ask' in x) return asked(x['ask']);
      return null;
    },
    token: () => {
      const a = at;
      if (a?.role !== 'b' || !a.yes || !a.theirs || !a.agreed || !host.onScreen()) return null;
      const now = host.now();
      return now - a.started <= ATTEMPT_MS && now - a.heard <= SILENT_MS ? a.agreed.token : null;
    },
    used: () => {
      if (at?.role === 'b' && at.yes && at.theirs) end(null);
    },
  };
}
