// join: one join, by a token, and everything under its screens (DESIGN.md, "Devices", "Joining").
// A QR code carries the token with the shown device's name; Nearby agrees one by a number
// (nearby.ts). By code there are two Yeses: the one that scanned says "Join", then the one that
// shows says "Yes", and until then the token opens nothing: the ask is answered "wait", asked again
// each second. Then sync.ts's join runs unchanged. Pure: no page, no network, no storage; the clock,
// the carrier and what is kept are given to it. One join at a time.
//
//   ask     A {knock: {from, name, to}}    B {knock: {from, name, say: wait|yes|no|busy}}
//   cancel  A {knock: {from, name, to, no: true}}
// Both are sealed with the token's key, as the join's first request is.
import { base64Of, bytesOf } from './merge.ts';
import { type Nearby, type NearbyHost, nearbyOf, type Outcome } from './nearby.ts';
import { answer, type Carrier, cleanName, type Here, isPrivate, open, seal, sync, tokenKey } from './sync.ts';

export type { Outcome };

// ---------- the code's link ----------
/** The official site: where a browser keeps its data, and the only links a code may carry. */
export const SITE = 'https://bell.healtoletgo.com/';
/** What a QR code's link begins with. */
export const JOIN_LINK = `${SITE}join/#`;

/** What a code says of the device shown: its addresses (IPv4 and port), its id, the token, and its
 * name ('' from an older app's code, which asks no Yes of its own). */
export interface Join {
  addresses: string[];
  id: string;
  token: Uint8Array;
  name: string;
}
const url64 = (b: Uint8Array): string => base64Of(b).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
const from64 = (s: string): Uint8Array => bytesOf(s.replaceAll('-', '+').replaceAll('_', '/'));
/** The bytes a code of 57 modules holds at correction Q (version 10, qr.ts): a link is never longer,
 * so a code is never finer than an ordinary camera reads at a slant, shown 200 points across. */
const CODE_BYTES = 151;
const bytes = (s: string): number => new TextEncoder().encode(s).length;
/** As much of a name as `room` bytes hold: whole, or cut at a whole character with "…". */
function codeName(name: string, room: number): string {
  if (bytes(name) <= room) return name;
  let out = '';
  for (const c of name) {
    if (bytes(`${out}${c}…`) > room) break;
    out += c;
  }
  return `${out.trimEnd()}…`;
}
/** The link a QR code shows: /join/#<IPv4s>/<port>/<id>/<token>/<name>. The name is what still fits;
 * the whole of it comes with the first answer over the network. */
export function joinLink(addresses: readonly string[], id: string, token: Uint8Array, name: string): string {
  const port = addresses[0]?.split(':')[1] ?? '';
  const ips = addresses.map((a) => a.split(':')[0]);
  const head = (): string => `${JOIN_LINK}${ips.join(',')}/${port}/${id}/${url64(token)}/`;
  // a device on very many networks gives up its last addresses before the name is lost altogether
  while (ips.length > 1 && head().length + Math.ceil((bytes('…') * 4) / 3) > CODE_BYTES) ips.pop();
  const room = Math.floor(((CODE_BYTES - head().length) * 3) / 4);
  // never none: a code without a name is an older app's
  return `${head()}${url64(new TextEncoder().encode(codeName(cleanName(name) || 'A device', room)))}`;
}
/** A join link read: a code's (`…/join/#…`), an older app's (`…/#join=…`) or a page's own `#join=…`.
 * Null when it is none, or names no private address. */
export function joinOf(text: string): Join | null {
  const rest = [JOIN_LINK, `${SITE}#join=`, '#join='].find((p) => text.startsWith(p));
  if (!rest) return null;
  const m = /^([\d.,]{7,200})\/(\d{1,5})\/(d-[a-z0-9]{1,40})\/([\w-]{22})(?:\/([\w-]{0,512}))?$/.exec(
    text.slice(rest.length),
  );
  if (!m?.[1] || !m[2] || !m[3] || !m[4]) return null;
  try {
    const token = from64(m[4]);
    if (token.length !== 16) return null;
    const addresses = m[1]
      .split(',')
      .map((ip) => `${ip}:${m[2]}`)
      .filter(isPrivate);
    const name = m[5] ? cleanName(new TextDecoder('utf-8', { fatal: true }).decode(from64(m[5]))) : '';
    return addresses.length ? { addresses, id: m[3], token, name } : null;
  } catch {
    // quiet: not base64 or not text is not a link, which the caller says
    return null;
  }
}

// ---------- the join by code ----------
/** How long the one that shows waits between asks, and the one that asks for an answer. */
const SILENT_MS = 10_000;
/** A browser calls through a window, which takes a while to be ready. */
const FIRST_MS = 30_000;
/** Yes is said: how long the join itself may take to begin, and then to end. */
const BEGIN_MS = 30_000;
const EXCHANGE_MS = 120_000;
/** No join waits longer than this for a Yes. */
const WAIT_MS = 120_000;
const ID = /^d-[a-z0-9]{1,40}$/;

/** The join by code, as a screen draws it. */
export interface CodeView {
  attempt: {
    /** 'scanned': this device read the code ("Join X?"); 'showing': it shows it ("X wants to join") */
    role: 'scanned' | 'showing';
    /** the other's name: from a code, what fitted of it, until it answers */
    name: string;
    /** 'ask': a Yes is wanted here; 'waiting': Yes was said here, the other's is awaited; 'joining' */
    stage: 'ask' | 'waiting' | 'joining';
  } | null;
  said: { outcome: Outcome; name: string } | null;
}

export interface JoinerHost {
  /** what is kept here and told (sync.ts), but for what a join itself decides; `takeIn` says how
   * many sessions came */
  here: Omit<Here, 'token' | 'used' | 'refused' | 'joined' | 'admits'>;
  /** this device, as it names itself */
  me(): { id: string; name: string };
  now(): number;
  /** whether Sync (the page, Add, the code) is in front of the person */
  onScreen(): boolean;
  /** whether + is in front: only then does a new question begin (nearby.ts) */
  adding(): boolean;
  /** what view() says has changed */
  changed(): void;
  /** the token of the code shown now (null: none shown) */
  showing(): Uint8Array | null;
  /** the code shown is let go: used, or refused */
  spent(): void;
  /** call another device, when its turn comes: at `addresses`, or (null) where it was found */
  reach<T>(id: string, addresses: string[] | null, f: (carry: Carrier) => Promise<T>): Promise<T>;
  /** have your devices' key before saying Yes, made if there is none */
  ensureKey(): Promise<void>;
  /** a join ended well: who joined, and how many sessions came from it */
  joined(other: { id: string; name: string }, came: number): void;
  /** a failure that needs no card */
  note(doing: string, err: unknown): void;
  /** a failure that does */
  fail(doing: string, err: unknown): void;
}

interface Scanned {
  role: 'scanned';
  link: Join;
  stage: 'ask' | 'waiting' | 'joining';
  /** when it was read, then when Join was pressed, then when joining began */
  started: number;
  heard: number;
  sending: boolean;
}
interface Showing {
  role: 'showing';
  from: string;
  name: string;
  token: Uint8Array;
  started: number;
  heard: number;
  yes: boolean;
  /** when Yes was pressed */
  yesAt: number;
  /** when the token was used */
  used: number | null;
}
const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

export interface Joiner {
  /** what sync.ts is given, whole */
  here: Here;
  /** the join by a number (nearby.ts) */
  nearby: Nearby;
  view(): CodeView;
  /** whether a join is under way: nothing else is synced with meanwhile */
  busy(): boolean;
  /** a code was read (or a link opened): "Join X?" */
  arrived(link: Join): void;
  /** "Join" or "Yes" */
  yes(): Promise<void>;
  /** "No", Back, leaving Sync */
  no(): void;
  /** about once a second */
  tick(): void;
  /** Sync opened anew: what was said goes */
  opened(): void;
  /** a request to /sync: a device asking to join, by a number or a code, or a sync's */
  answer(body: Uint8Array): Promise<Uint8Array>;
}

export function joinerOf(host: JoinerHost): Joiner {
  let at: Scanned | Showing | null = null;
  let said: CodeView['said'] = null;
  /** A code's asker refused here, until it has heard it. */
  let turned: { from: string; token: Uint8Array; until: number } | null = null;
  /** Sessions that came from each device, while a join with it runs. */
  const came = new Map<string, number>();
  /** The device whose join through this one's token is running, whatever agreed the token. */
  let shown: { id: string; name: string; by: 'code' | 'number' } | null = null;
  /** The exchange this device runs as the caller heard "refused". */
  let callerRefused = false;

  const nameOf = (id: string): string => {
    const d = host.here.devices().find((x) => x.id === id);
    return d && 'name' in d ? d.name : '';
  };
  const done = (id: string, fallback: string): void => {
    const n = came.get(id) ?? 0;
    came.delete(id);
    host.joined({ id, name: nameOf(id) || fallback || 'Your other device' }, n);
  };
  const end = (outcome: Outcome | null): void => {
    const a = at;
    at = null;
    if (a && outcome) said = { outcome, name: a.role === 'showing' ? a.name : a.link.name };
    host.changed();
  };

  const here: Here = {
    ...host.here,
    token: () => nearby.token() ?? shownToken(),
    admits: (id) => (at?.role === 'showing' ? id === at.from : !!nearby.view().attempt),
    used: () => {
      if (at?.role === 'showing' && at.yes && at.used === null) {
        shown = { id: at.from, name: at.name, by: 'code' };
        at.used = host.now();
      } else {
        const n = nearby.view().attempt;
        shown = n ? { id: '', name: n.name, by: 'number' } : null;
        nearby.used();
      }
      if (shown) came.clear();
      host.spent();
      host.changed();
    },
    joined: (d) => {
      if (shown) shown.id = d.id;
    },
    refused: () => {
      if (at?.role === 'scanned' || (!shown && nearby.view().attempt)) {
        callerRefused = true;
        return;
      }
      const s = shown;
      shown = null;
      if (s?.by === 'number') nearby.refused(s.name);
      else end('two-sets');
    },
    takeIn: async (b, from) => {
      const n = await host.here.takeIn(b, from);
      if (from && typeof n === 'number') came.set(from, (came.get(from) ?? 0) + n);
      return n;
    },
    synced: (id, version, had) => {
      host.here.synced(id, version, had);
      // the exchange this one answered has ended: the join is done
      if (shown?.id !== id) return;
      const s = shown;
      shown = null;
      if (at?.role === 'showing' && at.from === id) end(null);
      done(id, s.name);
    },
  };
  /** The shown device's token: only once Yes was said here, to the one that asked. */
  function shownToken(): Uint8Array | null {
    const a = at;
    if (a?.role !== 'showing' || !a.yes || a.used !== null || !host.onScreen()) return null;
    return host.now() - a.yesAt <= BEGIN_MS ? a.token : null;
  }

  /** The join itself, as the one that calls: by a code's token or a number's. */
  function call(peer: string, addresses: string[] | null, token: Uint8Array): Promise<boolean> {
    came.delete(peer);
    callerRefused = false;
    return host.reach(peer, addresses, (carry) => sync(here, carry, token));
  }

  const nearbyHost: NearbyHost = {
    me: () => host.me(),
    now: () => host.now(),
    onScreen: () => host.onScreen(),
    adding: () => host.adding(),
    changed: () => host.changed(),
    post: (peer, body, start) =>
      host.reach(peer, null, (carry) => (start() ? carry(body) : Promise.reject(new Error('it is no longer wanted')))),
    join: async (peer, token) => {
      const name = nearby.view().attempt?.name ?? '';
      try {
        if (await call(peer, null, token)) done(peer, name);
        else if (callerRefused) nearby.refused(name);
      } catch (err) {
        host.fail('join your other device', err);
      }
    },
    engaged: () => at !== null && !(at.role === 'scanned' && at.stage === 'ask'),
    ensureKey: () => host.ensureKey(),
    note: (doing, err) => host.note(doing, err),
  };
  const nearby = nearbyOf(nearbyHost);

  const knock = (a: Scanned, no: boolean): Promise<{ say: string; name: string }> => {
    const { link } = a;
    const me = host.me();
    return tokenKey(link.token).then(async (key) => {
      const body = await seal(key, {
        knock: { from: me.id, name: cleanName(me.name) || 'A device', to: link.id, ...(no ? { no: true } : {}) },
      });
      const back = await open(key, await host.reach(link.id, link.addresses, (carry) => carry(body)));
      const k = isRecord(back) && isRecord(back['knock']) ? back['knock'] : null;
      const say = k?.['say'];
      // `from` stops this device's own message sent back from passing as the other's
      if (k?.['from'] !== link.id || (say !== 'wait' && say !== 'yes' && say !== 'no' && say !== 'busy'))
        throw new Error('it did not answer as a device showing a code does');
      return { say, name: cleanName(k['name']) };
    });
  };

  /** The scanned side joins, once the other has said Yes. */
  async function go(a: Scanned): Promise<void> {
    a.stage = 'joining';
    a.started = host.now();
    host.changed();
    try {
      const joined = await call(a.link.id, a.link.addresses, a.link.token);
      if (at !== a) return;
      end(joined ? null : callerRefused ? 'two-sets' : 'silent');
      if (joined) done(a.link.id, a.link.name);
    } catch (err) {
      if (at === a) end('silent');
      host.fail('join your other device', err);
    }
  }

  /** The scanned side asks how it stands. */
  async function pump(a: Scanned): Promise<void> {
    if (a.sending || a.stage !== 'waiting') return;
    a.sending = true;
    try {
      const { say, name } = await knock(a, false);
      if (at !== a) return;
      a.heard = host.now();
      // the code held what fitted of the name: this is the whole of it
      if (name && name !== a.link.name) {
        a.link = { ...a.link, name };
        host.changed();
      }
      if (say === 'no') end('no-there');
      else if (say === 'busy') end('busy');
      else if (say === 'yes') await go(a);
    } catch (err) {
      // silence ends it (tick); why is in the log
      host.note('ask the other device whether to join', err);
    } finally {
      a.sending = false;
    }
  }

  return {
    here,
    nearby,
    view: () => ({
      attempt: at
        ? at.role === 'scanned'
          ? { role: 'scanned', name: at.link.name, stage: at.stage }
          : { role: 'showing', name: at.name, stage: at.yes ? 'joining' : 'ask' }
        : null,
      said,
    }),
    busy: () => nearby.busy() || nearbyHost.engaged?.() === true,
    arrived: (link) => {
      // one join at a time: a code read while one is under way changes nothing
      if ((at && !(at.role === 'scanned' && at.stage === 'ask')) || link.id === host.me().id) return;
      nearby.drop();
      said = null;
      // an older app's code: it has no Yes of its own, and nobody joins without one. Nothing is sent
      if (!link.name) {
        at = null;
        said = { outcome: 'old', name: '' };
        host.changed();
        return;
      }
      at = { role: 'scanned', link, stage: 'ask', started: host.now(), heard: 0, sending: false };
      host.changed();
    },
    yes: async () => {
      const a = at;
      if (a?.role === 'scanned') {
        if (a.stage !== 'ask') return;
        nearby.drop();
        a.started = host.now();
        a.stage = 'waiting';
        host.changed();
        await pump(a);
        return;
      }
      if (a?.role === 'showing') {
        if (a.yes) return;
        await host.ensureKey();
        if (at !== a) return;
        a.yes = true;
        a.yesAt = a.heard = host.now();
        host.changed();
        return;
      }
      await nearby.yes();
    },
    no: () => {
      const a = at;
      if (!a) {
        nearby.cancel();
        return;
      }
      // under way, there is nothing left to say No to
      if (a.role === 'scanned') {
        if (a.stage === 'joining') return;
        if (a.stage === 'waiting') knock(a, true).catch((err: unknown) => host.note('tell the other device No', err));
      } else {
        if (a.used !== null) return;
        turned = { from: a.from, token: a.token, until: host.now() + SILENT_MS };
        host.spent();
      }
      end('no-here');
    },
    tick: () => {
      nearby.tick();
      const a = at;
      if (!a) return;
      const now = host.now();
      if (a.role === 'scanned') {
        if (a.stage === 'joining') {
          if (now - a.started > EXCHANGE_MS) end('silent');
          return;
        }
        // a question never answered does not stand for ever
        if (a.stage === 'ask') {
          if (now - a.started > WAIT_MS) end(null);
          return;
        }
        if (!host.onScreen()) {
          knock(a, true).catch((err: unknown) => host.note('tell the other device No', err));
          end('no-here');
        } else if (now - a.started > WAIT_MS) end('time');
        else if (now - (a.heard || a.started) > (a.heard ? SILENT_MS : FIRST_MS)) end('silent');
        else pump(a).catch((err: unknown) => host.note('ask the other device whether to join', err));
      } else if (a.used !== null) {
        if (now - a.used > EXCHANGE_MS) {
          shown = null;
          end('silent');
        }
      } else if (!host.onScreen()) {
        turned = { from: a.from, token: a.token, until: now + SILENT_MS };
        host.spent();
        end('no-here');
      } else if (!a.yes && now - a.started > WAIT_MS) {
        host.spent();
        end('time');
      } else if (a.yes && now - a.yesAt > BEGIN_MS) {
        // however much the other side still knocks, a join that does not begin ends
        host.spent();
        end('silent');
      } else if (!a.yes && now - a.heard > SILENT_MS) end('silent');
    },
    opened: () => {
      said = null;
      nearby.opened();
    },
    answer: async (body) => {
      const near = await nearby.answer(body).catch((err: unknown) => {
        // refused as every request that cannot be answered is; why is kept here
        host.note('answer a device nearby', err);
        throw err;
      });
      return near ?? (await knocked(body)) ?? answer(here, body);
    },
  };

  /** An ask by a code's token, answered; null when the body is none. */
  async function knocked(body: Uint8Array): Promise<Uint8Array | null> {
    const now = host.now();
    const tokens = [
      at?.role === 'showing' ? at.token : null,
      turned && now < turned.until ? turned.token : null,
      host.showing(),
    ];
    for (const token of tokens) {
      if (!token) continue;
      const key = await tokenKey(token);
      let x: unknown;
      try {
        x = await open(key, body);
      } catch {
        // quiet: not sealed with this token; sync's answer() takes it
        continue;
      }
      const k = isRecord(x) && isRecord(x['knock']) ? x['knock'] : null;
      // a join's own first request, sealed with the same token
      if (!k) return null;
      const me = host.me().id;
      const { from, to } = k;
      const name = cleanName(k['name']);
      if (typeof from !== 'string' || !ID.test(from) || from === me || to !== me || !name) return null;
      if (!host.onScreen()) return null;
      const say = (what: 'wait' | 'yes' | 'no' | 'busy'): Promise<Uint8Array> =>
        seal(key, { knock: { from: me, name: cleanName(host.me().name) || 'A device', say: what } });
      // only the code that was refused: a new one, shown since, asks anew
      if (turned && now < turned.until && turned.from === from && turned.token === token) return say('no');
      const a = at;
      if (a?.role === 'showing') {
        if (a.from !== from) return say('busy');
        a.heard = now;
        if (k['no'] === true) {
          end('no-there');
          return say('wait');
        }
        return say(a.yes ? 'yes' : 'wait');
      }
      if (k['no'] === true) return say('wait');
      // one join at a time: a number or a question stands (then + is gone, and the one who asks is still told)
      const busy = nearby.busy() || (a?.role === 'scanned' && a.stage !== 'ask');
      if (!busy && !host.adding()) return null;
      // a code already let go begins nothing
      if (token !== host.showing()) return say('no');
      if (busy) return say('busy');
      at = { role: 'showing', from, name, token, started: now, heard: now, yes: false, yesAt: 0, used: null };
      said = null;
      host.changed();
      return say('wait');
    }
    return null;
  }
}
