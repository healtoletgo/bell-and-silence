// The one boundary with the native shell (Capacitor: iOS, Android; and the desktop app's preload,
// for `shell` alone). Nothing else in src knows the app may be wrapped. On the web every call does
// nothing, and there is no `shell`.
//
// The messages out, and the events back; nothing else but a failure (said through fail()):
// - playing(state | null): the session as it changes, for the Live Activity (on Android, the notification
//   that keeps it playing with the screen off); null when it is left. With it, what the phone does beside
//   the sound: the bells to be felt, whether to be hushed, the lock screen's picture (native-sit.ts)
// - catalog(c): the practices and bells the watch offers, each practice laid out as Play lays it out, from a
//   draw kept here (time/watch.ts) so a session played from it is made whole
// - watch(): whether there is a watch to send to, asked before anything is made for one
// - bell(key, wav): a bell's sound, keyed by its sound (so a practice's own copy of a bell and the
//   catalog's bell, sounding the same, are one file)
// - Apple Health and Health Connect: native-health.ts
// - file(name, at, data): a file's bytes, a slice at a time, written under its name; share(name):
//   that file in the share sheet. dom.ts's saveFile hands files here on a phone (setDownloads),
//   where the web view ignores a download link
// - back: press({ to }): the Live Activity's Pause / Resume was pressed, asking for that state; the
//   player decides (it does nothing when the session is already so, done, or closed); and
//   problem({ doing, error }): a failure no call waits for (passing things to the watch), shown
// - session({ json, id }): a session the watch played (its record: time/watch.ts), made whole here from
//   the draw it names and kept (one that cannot be read is kept as it came); then took({ id }), so the
//   shell forgets it (it offers it until then)
import { Capacitor, registerPlugin, SystemBars, SystemBarsStyle } from '@capacitor/core';
import type { Feel } from './bells/feel.ts';
import * as B from './bells/index.ts';
import { type Downloads, fail, noteError, setClipboard, setDownloads } from './dom.ts';
import type { Patch } from './engine/index.ts';
import { Bug, Said } from './errors.ts';
import { base64Of, bytesOf, canonical } from './merge.ts';
import { type Problem, problemError } from './native-problem.ts';
import * as K from './score/index.ts';
import { chart } from './studio/scenes/stars.ts';
import { durationOf, S } from './studio/store.ts';
import type { Device } from './sync.ts';
import * as T from './time/session.ts';
import {
  chanceFrom,
  type Draw,
  type Draws,
  drawOf,
  heard,
  pruned,
  sentTo,
  sessionOf,
  setAside,
  type Unread,
  type WatchRecord,
  type WatchThere,
  watchRecordOf,
} from './time/watch.ts';
import { catalogOf, forWear } from './watch-catalog.ts';
import { watchWav } from './watch-sound.ts';

/** The session, as the player has it: where it is (seconds) of how long. */
export interface NowPlaying {
  id: string;
  name: string;
  state: 'playing' | 'paused' | 'complete';
  at: number;
  /** null: it has no end (a piece played alone: it plays until it is stopped) */
  length: number | null;
  // what follows is left out when it is unchanged; null state forgets it all
  /** the bells to be felt, at their times in the practice (seconds), while it plays (bells/feel.ts) */
  strikes?: ({ t: number } & Feel)[];
  /** seconds from now until `at` is heard: Play and Resume start the sound this much later, and a warm-up later still (to 61) */
  lead?: number;
  /** whether the phone is to be hushed (Do Not Disturb) */
  quiet?: boolean;
  /** the lock screen's picture, a JPEG in base64; null: none */
  picture?: string | null;
}
interface NativePlugin {
  playing(o: { state: NowPlaying | null }): Promise<void>;
  /** what holds the bells for a watch (`phone`) and the watches to send to now (none: none paired, or connected);
   *  rejects with code 'absent' where there can never be one */
  watch(): Promise<WatchThere>;
  /** the catalog as JSON (Catalog): the shell keeps it and passes it on as it is */
  catalog(o: { json: string }): Promise<void>;
  bell(o: { key: string; wav: string }): Promise<void>;
  /** bytes of a file (base64), written at `at` (a count of bytes; 0 begins it again) */
  file(o: { name: string; at: number; data: string }): Promise<void>;
  /** the file written under this name, in the share sheet: rejects with code 'declined' when closed without a choice. Android's says
   *  whether it was `saved`, or taken by another app, which alone knows what became of it */
  share(o: { name: string }): Promise<{ saved: boolean } | undefined>;
  /** text, on the phone's clipboard */
  copy(o: { text: string }): Promise<void>;
  addListener(event: 'press', fn: (e: { to: Wanted }) => void): Promise<{ remove: () => Promise<void> }>;
  addListener(event: 'problem', fn: (e: Problem) => void): Promise<{ remove: () => Promise<void> }>;
  /** a session the watch played, as it sent it (JSON: a WatchRecord), offered until the page says it took it */
  /** a failure that needs no card (Android with no Wear OS): for the messages log */
  addListener(
    event: 'note',
    fn: (e: { doing: string; error: string }) => void,
  ): Promise<{ remove: () => Promise<void> }>;
  addListener(
    event: 'session',
    fn: (e: { json: string; id: string }) => void,
  ): Promise<{ remove: () => Promise<void> }>;
  /** a device found on the network (found again, its addresses changed; gone, none) */
  addListener(
    event: 'found',
    fn: (d: Pick<Device, 'id' | 'addresses'>) => void,
  ): Promise<{ remove: () => Promise<void> }>;
  /** a request another device made of this one (its body in base64; Android: in a file), which the page answers (`answer`, by n; neither: refused) */
  addListener(
    event: 'request',
    fn: (r: { n: number; path: '/window' | '/sync'; body?: string; file?: string }) => void,
  ): Promise<{ remove: () => Promise<void> }>;
  /** the watch's session of this id is kept here: the shell forgets it */
  took(o: { id: string }): Promise<void>;
  // your devices: the Shell below, its bytes across the bridge in base64 (iPhone), or in files (Android:
  // written a slice at a time with `file`, read at their file addresses, so no bridge string is large)
  say(o: { id: string; v: number }): Promise<Pick<Device, 'name' | 'kind' | 'addresses'>>;
  find(): Promise<void>;
  rest(): Promise<void>;
  serve(): Promise<void>;
  answer(o: { n: number; body?: string; name?: string }): Promise<void>;
  post(o: { address: string; body?: string; name?: string }): Promise<{ body?: string; file?: string }>;
  /** Android's alone: whether the local network is allowed (Android 17 on); with `ask`, the person is asked first, when Android lets it */
  network(o: { ask: boolean }): Promise<{ allowed: boolean }>;
  /** a QR code, read by the camera: its text; none when Cancel was pressed */
  scan(): Promise<{ text?: string }>;
  /** this app's own page in the phone's Settings, where its permissions are */
  settings(): Promise<void>;
}
/** The phones' plugin, for a part of the boundary kept in a file of its own (native-health.ts). */
export const nativePlugin = <P>(): P | null => phone as P | null;

/** What kind of app this is, for a report. */
export const appKind = (): string => {
  const p = Capacitor.getPlatform();
  if (p === 'ios') return 'iPhone';
  if (p === 'android') return 'Android';
  return typeof window !== 'undefined' && (window as Window & { shell?: unknown }).shell ? 'desktop' : 'web';
};
/** The states a press can ask for. */
export type Wanted = 'playing' | 'paused';

// the shell's plugin, whole on iOS alone (the Live Activity, Health); each phone's has its own watch
const plugin = Capacitor.getPlatform() === 'ios' ? registerPlugin<NativePlugin>('Native') : null;
const android = Capacitor.getPlatform() === 'android' ? registerPlugin<NativePlugin>('Native') : null;
/** The phone's watch, Apple's or Wear OS: the practices and bells go to it, its sessions come back. */
const watch: Pick<NativePlugin, 'watch' | 'catalog' | 'bell' | 'took' | 'addListener'> | null = plugin ?? android;
/** What both phones' have: a session shown, with its Pause and Resume heard, a file handed to the person, and your devices. */
type Phone = Pick<
  NativePlugin,
  | 'playing'
  | 'addListener'
  | 'file'
  | 'share'
  | 'say'
  | 'find'
  | 'rest'
  | 'serve'
  | 'answer'
  | 'post'
  | 'scan'
  | 'settings'
  | 'network'
  | 'copy'
>;
const phone: Phone | null = plugin ?? android;

// ---------- your other devices (DESIGN.md, "Devices") ----------
/**
 * What a native shell gives the page to meet your other devices on the network: Bonjour
 * (`_bellsilence._tcp`) to say it is here and find the others, a listener for their requests, and a
 * POST to theirs, which a page may not make. The exchange itself is the page's (sync.ts).
 */
export interface Shell {
  /** whether the person allows the local network (`ask`: ask them first, when the system lets it); absent where nothing here needs to ask: the computer, and iPhone, which asks by itself */
  network?: (ask: boolean) => Promise<boolean>;
  /** say this device is here (the instance name its id, the TXT record only {v}); it answers what the system calls it, its kind, and where it can be called (IPv4 and port) */
  say(o: { id: string; v: number }): Promise<Pick<Device, 'name' | 'kind' | 'addresses'>>;
  /** hear each device found on the network: found again, its addresses changed; gone, none */
  find(f: (d: Pick<Device, 'id' | 'addresses'>) => void): Promise<void>;
  /** stop saying this device is here, and stop looking (say and find begin again) */
  rest(): Promise<void>;
  /** listen (port 8742; the next free one if it is taken): each request to /window or /sync handed to `answer`, its answer returned (throwing: refused) */
  serve(answer: (path: '/window' | '/sync', body: Uint8Array) => Promise<Uint8Array>): Promise<void>;
  /** POST a body to another native's /sync (an address: IPv4 and port), and its answer */
  post(address: string, body: Uint8Array): Promise<Uint8Array>;
}
/** The phone and tablet apps' Shell: their plugin's; a body crosses the bridge as `ferry` has it. */
const pluginShell = (p: Phone): Shell => {
  const ferry = Capacitor.getPlatform() === 'android' ? inFiles(p) : inBase64(p);
  // each listened to once: asked again after a refusal, a second listener would answer twice
  let finding: Promise<unknown> | null = null;
  let serving: Promise<unknown> | null = null;
  return {
    ...(Capacitor.getPlatform() === 'android'
      ? { network: async (ask: boolean) => (await p.network({ ask })).allowed }
      : {}),
    say: (o) => p.say(o),
    rest: () => p.rest(),
    find: async (f) => {
      finding ??= p.addListener('found', f);
      await finding;
      await p.find();
    },
    serve: async (answer) => {
      serving ??= p.addListener('request', (r) => {
        ferry
          .taken(r)
          .then(
            (body) =>
              answer(r.path, body).then(
                (b) => ferry.answer(r.n, b),
                // quiet: a request refused is answered with no body, and no word of why
                () => p.answer({ n: r.n }),
              ),
            // what came could not be read here: refused, and said
            (err: unknown) => {
              fail('take in what your other device sent', err);
              return p.answer({ n: r.n });
            },
          )
          .catch((err: unknown) => fail('answer your other device', err));
      });
      await serving;
      await p.serve();
    },
    post: (address, body) => ferry.post(address, body),
  };
};
/** How the bytes of a request, its answer and a POST cross the bridge. */
interface Ferry {
  taken(r: { body?: string; file?: string }): Promise<Uint8Array>;
  answer(n: number, body: Uint8Array): Promise<void>;
  post(address: string, body: Uint8Array): Promise<Uint8Array>;
}
const given = (s: string | undefined): string => {
  if (s === undefined) throw new Error('the app gave no body');
  return s;
};
const inBase64 = (p: Phone): Ferry => ({
  taken: async (r) => bytesOf(given(r.body)),
  answer: (n, body) => p.answer({ n, body: base64Of(body) }),
  post: async (address, body) => bytesOf(given((await p.post({ address, body: base64Of(body) })).body)),
});
/** The bytes of a file the shell wrote, read at its file address: never a string. */
async function readFile(path: string | undefined): Promise<Uint8Array> {
  const r = await fetch(Capacitor.convertFileSrc(given(path)));
  if (!r.ok) throw new Error(`what passed between your devices could not be read (${r.status})`);
  return new Uint8Array(await r.arrayBuffer());
}
/** A body written by the shell for it to send: the name it is under. */
async function writeBody(p: Phone, body: Uint8Array): Promise<string> {
  const name = `sync-${crypto.randomUUID()}`;
  await writeFile(p, name, new Blob([new Uint8Array(body)]));
  return name;
}
const inFiles = (p: Phone): Ferry => ({
  taken: (r) => readFile(r.file),
  answer: async (n, body) => p.answer({ n, name: await writeBody(p, body) }),
  post: async (address, body) => readFile((await p.post({ address, name: await writeBody(p, body) })).file),
});
/** The desktop's answer to a call: what it gave, or how it failed, with its stack (only words cross its bridge whole). */
export type Answered<T> = { value: T } | { failed: { message: string; stack: string } };
/** The desktop's preload, as the page reads it. */
export interface DesktopShell {
  say(o: { id: string; v: number }): Promise<Answered<Pick<Device, 'name' | 'kind' | 'addresses'>>>;
  rest(): Promise<Answered<void>>;
  find(f: (d: Pick<Device, 'id' | 'addresses'>) => void): Promise<Answered<void>>;
  serve(answer: (path: '/window' | '/sync', body: Uint8Array) => Promise<Uint8Array>): Promise<Answered<void>>;
  post(address: string, body: Uint8Array): Promise<Answered<Uint8Array>>;
}
/** A desktop call's value, or its failure raised here, carrying the main process's stack. */
async function answered<T>(call: Promise<Answered<T>>): Promise<T> {
  const a = await call;
  if ('value' in a) return a.value;
  throw Object.assign(new Error(a.failed.message), { data: { trace: a.failed.stack } });
}
const desktopShell = (d: DesktopShell): Shell => ({
  say: (o) => answered(d.say(o)),
  rest: () => answered(d.rest()),
  find: (f) => answered(d.find(f)),
  serve: (f) => answered(d.serve(f)),
  post: (address, body) => answered(d.post(address, body)),
});
/** The shell's, where there is one: the desktop app's (its preload puts it on the window), the phone and tablet apps' (their plugin); in a browser, none. */
const desktop = typeof window === 'undefined' ? undefined : (window as Window & { shell?: DesktopShell }).shell;
export const shell: Shell | null =
  typeof window === 'undefined' ? null : desktop ? desktopShell(desktop) : phone ? pluginShell(phone) : null;
/** Scan (the phone and tablet apps): a QR code read by the camera, its text; null when Cancel was pressed. Elsewhere, none. */
export const scan: (() => Promise<string | null>) | null = phone ? async () => (await phone.scan()).text ?? null : null;
/** Scan failed because the person refused the camera: the phone does not ask again, only its Settings can allow it. */
export const cameraRefused = (err: unknown): boolean => err instanceof Error && 'code' in err && err.code === 'refused';
/** Open this app's page in the phone's Settings (the phone and tablet apps). Elsewhere, none. */
export const openSettings: (() => Promise<void>) | null = phone ? () => phone.settings() : null;

// ---------- a file, handed to the person ----------
/** How much of a file goes in one call: no bridge string is ever the whole of a large file (a 17 MB WAV). */
const SLICE = 512 * 1024;
/** A file, written by the shell a slice at a time. */
async function writeFile(p: Phone, name: string, data: Blob): Promise<void> {
  for (let at = 0; at === 0 || at < data.size; at += SLICE) {
    const bytes = new Uint8Array(await data.slice(at, at + SLICE).arrayBuffer());
    await p.file({ name, at, data: base64Of(bytes) });
  }
}
/** The files being handed on, one after another. */
let filing: Promise<unknown> = Promise.resolve();
/** A file, written by the shell a slice at a time, then shown in the share sheet. */
async function shareFile(name: string, data: Blob): Promise<boolean> {
  if (!phone) throw new Error('There is no phone here to share a file');
  await writeFile(phone, name, data);
  return (await phone.share({ name }))?.saved ?? true;
}
/** The shell's downloads: each file shared after the one before has ended, however it ended (its caller hears how). */
const shellDownloads: Downloads = {
  save: ({ filename, data }) => {
    const done = filing.then(() => shareFile(filename, data));
    // quiet: the failure is the caller's, through `done`; the queue only waits for it
    filing = done.catch(() => {});
    return done;
  },
};

// ---------- Android's own bars ----------
/** Android's clock and buttons are drawn over the page: light over a dark colour, dark over a light one, by the page's theme-color (theme.ts) as it changes. */
export function barsFollowPage(): void {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (Capacitor.getPlatform() !== 'android' || !meta) return;
  document.documentElement.classList.add('android');
  const g = document.createElement('canvas').getContext('2d');
  if (!g) throw new Error('This browser has no 2D canvas');
  const follow = (): void => {
    // drawn, so any way of writing a colour is read
    g.fillStyle = meta.content;
    g.fillRect(0, 0, 1, 1);
    const [r = 0, gr = 0, b = 0] = g.getImageData(0, 0, 1, 1).data;
    const dark = 0.299 * r + 0.587 * gr + 0.114 * b < 128;
    SystemBars.setStyle({ style: dark ? SystemBarsStyle.Dark : SystemBarsStyle.Light }).catch((err: unknown) =>
      noteError('set the colour of the phone’s own bars', err),
    );
  };
  new MutationObserver(follow).observe(meta, { attributes: true, attributeFilter: ['content'] });
  follow();
}

/** The session changed (or was left: null). */
export function playing(state: NowPlaying | null): void {
  phone?.playing({ state }).catch((err: unknown) => fail('show the session on the Lock Screen', err));
}

// ---------- the watch's catalog ----------
/** Each practice's draws for the watch (time/watch.ts), kept until no watch session can be of them. */
const DRAWS = 'bellsilence.watch.draws';
const keptDraws = (): Draws => JSON.parse(localStorage.getItem(DRAWS) ?? '{}') as Draws;
/**
 * A practice laid out for the watch: its last draw again, while no session of it has come and the
 * practice lays out the same from it (unchanged); else drawn anew, and added to `d`.
 */
function drawFor(d: Draws, id: string): { L: K.Layout; drawn: number } {
  const want = durationOf(id);
  const mine = d[id] ?? [];
  const last = mine.at(-1);
  if (last && !last.used) {
    const L = K.layout(S, id, want, chanceFrom(last.drawn));
    if (canonical(T.playedOf(S, id, L.item, want)) === canonical(last.part)) return { L, drawn: last.drawn };
  }
  const drawn = Math.max(Date.now(), (last?.drawn ?? 0) + 1);
  const L = K.layout(S, id, want, chanceFrom(drawn));
  d[id] = [...mine, { drawn, part: T.playedOf(S, id, L.item, want) }];
  return { L, drawn };
}

/** The catalog now, every bell sound it needs, and the draws it was laid out from. */
function catalogNow(): { catalog: object; sounds: Map<string, Patch>; draws: Draws } {
  const draws = keptDraws();
  const { catalog, sounds, feels } = catalogOf(S, chart(), (id) => [drawFor(draws, id)]);
  // Wear OS plays a bell's feel; the iPhone's message to its watch has no room for them
  return { catalog: android ? forWear(catalog, feels) : catalog, sounds, draws };
}

/** The bell sounds already sent, and to which watch (time/watch.ts, sentTo). */
const SENT = 'bellsilence.watch.bells';
/** A bell's sound for the watch, in base64 (see watch-sound.ts). */
async function wavOf(p: Patch): Promise<string> {
  const pcm = await B.prepare(p);
  return base64Of(watchWav(pcm.L, pcm.R, pcm.rate));
}

type Keep = (s: T.Session) => Promise<unknown>;
/** The watch's sessions being taken in, one after another. */
let intakes: Promise<void> = Promise.resolve();
/** The watch's sessions this build could not read (time/watch.ts, Unread). */
const UNREAD = 'bellsilence.watch.unread';
const keptUnread = (): Unread[] => JSON.parse(localStorage.getItem(UNREAD) ?? '[]') as Unread[];

/** A record made whole from its draw, and kept; its practice's older draws let go. */
async function keepRecord(r: WatchRecord, draw: Draw | undefined, keep: Keep): Promise<void> {
  const s = sessionOf(r, draw, K.kindOf(S, r.of) ? K.nameParts(S, r.of).base : 'A practice');
  // one not kept (an older watch's, sent before it kept only these) is let go, as Cancel is
  if (!T.kept(s)) return;
  await keep(s);
  localStorage.setItem(DRAWS, JSON.stringify(heard(keptDraws(), r)));
}

/** A session the watch sent, which the shell holds as `id`: kept (as it came, when it cannot be read),
 *  and only then is the shell told. */
async function intake(json: string, id: string, keep: Keep): Promise<void> {
  if (!watch) return;
  let x: unknown;
  let cause: unknown = new Bug('it is not a session this version knows');
  try {
    x = JSON.parse(json);
  } catch (err) {
    cause = err;
  }
  const r = watchRecordOf(x);
  if (r) await keepRecord(r, drawOf(keptDraws(), r), keep);
  else {
    const unread = setAside(keptUnread(), json, x, keptDraws());
    if (unread) {
      // kept first: a failure to keep it leaves it on the watch
      localStorage.setItem(UNREAD, JSON.stringify(unread));
      fail(
        'read a session from your watch',
        new Said('It is kept on this phone, for a later version of the app to read.', { cause }),
      );
    }
  }
  await watch.took({ id: r?.id ?? id });
}

/** The sessions set aside that this build can read, kept now. */
async function readUnread(keep: Keep): Promise<void> {
  for (const u of keptUnread()) {
    let r: WatchRecord | null = null;
    try {
      r = watchRecordOf(JSON.parse(u.json));
    } catch (err) {
      noteError('read a session kept from your watch', err);
    }
    if (!r) continue;
    await keepRecord(r, u.draw ?? drawOf(keptDraws(), r), keep);
    localStorage.setItem(UNREAD, JSON.stringify(keptUnread().filter((x) => x.json !== u.json)));
  }
}

/** Send each bell sound not yet sent, then the catalog. */
async function sendCatalog(): Promise<void> {
  if (!watch) return;
  // first, whatever becomes of the sending: what has piled up is cleared
  localStorage.setItem(DRAWS, JSON.stringify(pruned(keptDraws(), (id) => !!K.kindOf(S, id))));
  // nothing is laid out or rendered before there is a watch to send it to
  const to = sentTo(localStorage.getItem(SENT), await watch.watch());
  if (!to) return;
  const { catalog, sounds, draws } = catalogNow();
  // kept before it goes (nothing else is written between: a watch session comes in after), so a session of it finds its draw
  localStorage.setItem(DRAWS, JSON.stringify(pruned(draws, (id) => !!K.kindOf(S, id))));
  const sent = new Set(to.keys);
  for (const [key, p] of sounds) {
    if (sent.has(key)) continue;
    await watch.bell({ key, wav: await wavOf(p) });
    sent.add(key);
    localStorage.setItem(SENT, JSON.stringify({ to: to.to, keys: [...sent] }));
  }
  // the catalog after its bells, so it never names a sound the watch does not have
  await watch.catalog({ json: JSON.stringify(catalog) });
}

/** On a phone: files go to the share sheet; the watch's catalog is sent at launch and whenever the app is put away (what was changed is then done). */
export function installNative(hooks: {
  press: (to: Wanted) => void;
  /** a session the watch played, to keep (merged in, as one from elsewhere is) */
  keep: (s: T.Session) => Promise<unknown>;
}): void {
  if (!phone) return;
  phone
    .addListener('press', (e) => {
      if (e.to === 'playing' || e.to === 'paused') hooks.press(e.to);
    })
    .catch((err: unknown) => noteError('listen for the Lock Screen', err));
  phone
    .addListener('problem', (e) => (e.quiet ? noteError : fail)(e.doing, problemError(e)))
    .catch((err: unknown) => noteError('listen for the phone’s own failures', err));
  // saveFile hands files to the share sheet (the web view ignores a download link)
  setDownloads(shellDownloads);
  // and text to the phone's own clipboard
  setClipboard((text) => phone.copy({ text }));
  if (!watch) return;
  watch
    .addListener('note', (e) => noteError(e.doing, new Error(e.error)))
    .catch((err: unknown) => noteError('listen for the watch', err));
  intakes = intakes
    .then(() => readUnread(hooks.keep))
    .catch((err: unknown) => fail('keep a session from your watch', err));
  watch
    .addListener('session', (e) => {
      // one after another, in the order they came: a later draw's session lets an older draw go
      intakes = intakes
        .then(() => intake(e.json, e.id, hooks.keep))
        .catch((err: unknown) => fail('keep a session from your watch', err));
    })
    .catch((err: unknown) => noteError('listen for the watch', err));
  let busy = false;
  // a phone with no Data Layer: none for as long as the app runs
  let none = false;
  const send = (): void => {
    if (busy || none) return;
    busy = true;
    sendCatalog()
      .catch((err: unknown) => {
        const doing = 'send your practices to your watch';
        // a phone with no Data Layer: most people have no watch, so a note and no card
        if ((err as { code?: string }).code === 'absent') {
          none = true;
          noteError(doing, err);
        } else fail(doing, err);
      })
      .finally(() => {
        busy = false;
      });
  };
  // after the first paint, when the app is idle
  setTimeout(send, 3000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') send();
  });
}
