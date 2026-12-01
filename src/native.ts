// The one boundary with the native shell (Capacitor: iOS, Android). Nothing else in src knows the
// app may be wrapped. On the web every call does nothing.
//
// Three messages out, and one back; nothing else but a failure (said through fail()):
// - playing(state | null): the session as it changes, for the Live Activity; null when it is left
// - catalog(c): the practices and bells the watch offers, each practice laid out as Play lays it out
// - bell(key, wav): a bell's sound, keyed by its sound (so a practice's own copy of a bell and the
//   catalog's bell, sounding the same, are one file)
// - back: press({ to }): the Live Activity's Pause / Resume was pressed, asking for that state; the
//   player decides (it does nothing when the session is already so, done, or closed); and
//   problem({ doing, error }): a failure no call waits for (passing things to the watch), shown
import { Capacitor, registerPlugin } from '@capacitor/core';
import * as B from './bells/index.ts';
import { fail } from './dom.ts';
import type { Patch } from './engine/index.ts';
import { encodeWav } from './engine/wav.ts';
import * as K from './score/index.ts';
import { chart } from './studio/scenes/stars.ts';
import { durationOf, S } from './studio/store.ts';

/** The session, as the player has it: where it is (seconds) of how long. */
export interface NowPlaying {
  id: string;
  name: string;
  state: 'playing' | 'paused' | 'complete';
  at: number;
  length: number;
}
/** What a practice on the watch plays, in the layout's own shape: bells at their times, the breath it guides, the scene it shows. */
type WatchEvent =
  | { t: number; kind: 'bell'; bell: string }
  | { t: number; kind: 'breath'; len: number; inhale: number; holdIn: number; exhale: number; holdOut: number }
  | { t: number; kind: 'image'; scene: string };
interface Catalog {
  /** the real stars, as every sky in the app draws them (stars.ts) */
  stars: ReturnType<typeof chart>;
  practices: { id: string; name: string; notes: string; length: number; events: WatchEvent[] }[];
  bells: { id: string; name: string; bell: string }[];
}
interface NativePlugin {
  playing(o: { state: NowPlaying | null }): Promise<void>;
  /** the catalog as JSON (Catalog): the shell keeps it and passes it on as it is */
  catalog(o: { json: string }): Promise<void>;
  bell(o: { key: string; wav: string }): Promise<void>;
  addListener(event: 'press', fn: (e: { to: Wanted }) => void): Promise<{ remove: () => Promise<void> }>;
  addListener(
    event: 'problem',
    fn: (e: { doing: string; error: string }) => void,
  ): Promise<{ remove: () => Promise<void> }>;
}
/** The states a press can ask for. */
export type Wanted = 'playing' | 'paused';

// the shell's plugin is written for iOS (the Live Activity and the watch); elsewhere there is nothing to tell
const plugin = Capacitor.getPlatform() === 'ios' ? registerPlugin<NativePlugin>('Native') : null;

/** The session changed (or was left: null). */
export function playing(state: NowPlaying | null): void {
  plugin?.playing({ state }).catch((err: unknown) => fail('show the session on the Lock Screen', err));
}

// ---------- the watch's catalog ----------
/** A bell's sound, as a short key: the same sound, the same key. */
function keyOf(p: Patch): string {
  const s = JSON.stringify(p);
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}
/** The same draw as Play (a range drawn once). */
const rand = {
  draw: (_: string, r: K.Range): number => r.min + Math.random() * (r.max - r.min),
  pick: (_: string, n: number): number => Math.floor(Math.random() * n),
};
/** A drawn scene's name from a scene choice ('scene:hills'), else hills (a photo or a colour has no drawn form on the watch). */
const sceneName = (c: unknown): string => {
  const src = typeof c === 'object' && c && 'src' in c && typeof c.src === 'string' ? c.src : '';
  const name = src.startsWith('scene:') ? src.slice('scene:'.length) : '';
  return ['hills', 'ocean', 'mountains', 'space', 'earth'].includes(name) ? name : 'hills';
};

/** The catalog now, and every bell sound it needs. */
function catalogNow(): { catalog: Catalog; sounds: Map<string, Patch> } {
  const sounds = new Map<string, Patch>();
  const soundOf = (id: string): string => {
    const p = K.patchOf(S, id);
    const key = keyOf(p);
    sounds.set(key, p);
    return key;
  };
  const listed = [...Object.values(S.builtin), ...Object.values(S.user)].filter((o) => o.catalog).map((o) => o.id);
  const practices: Catalog['practices'] = [];
  const bells: Catalog['bells'] = [];
  for (const id of listed) {
    const kind = K.kindOf(S, id);
    if (kind === 'bell') bells.push({ id, name: K.displayName(S, id), bell: soundOf(id) });
    if (kind !== 'score' || K.isPiece(S, id)) continue;
    const L = K.layout(S, id, durationOf(id), rand);
    if (!L.fits || L.length <= 0) continue;
    const events: WatchEvent[] = [];
    for (const ev of L.events) {
      if (ev.kind === 'bell') events.push({ t: ev.t, kind: 'bell', bell: soundOf(ev.id) });
      else if (ev.kind === 'image') events.push({ t: ev.t, kind: 'image', scene: sceneName(ev.choice) });
      else if (ev.kind === 'breath') {
        const b = K.breathOf(S, ev.id);
        if (b) events.push({ t: ev.t, kind: 'breath', len: ev.len, ...b });
      }
    }
    // only what the watch can play: a practice with no bell and no breath is left out
    if (!events.some((e) => e.kind !== 'image')) continue;
    const notes = K.resolve(S, id, 'notes');
    practices.push({
      id,
      name: K.displayName(S, id),
      notes: typeof notes === 'string' ? notes : '',
      length: L.length,
      events,
    });
  }
  return { catalog: { stars: chart(), practices, bells }, sounds };
}

/** The bell sounds already sent (the phone keeps them and passes them on to the watch). */
const SENT = 'bellsilence.watch.bells';
/** The watch's rate: light enough to send, high enough for a bell. */
const RATE = 22050;
/** A bell's sound for the watch: mono, at RATE, its tail trimmed below −60 dB, 20 s at most, 16-bit WAV in base64. */
async function wavOf(p: Patch): Promise<string> {
  const pcm = await B.prepare(p);
  const src = pcm.L;
  const step = pcm.rate / RATE;
  const n = Math.min(Math.floor(src.length / step), RATE * 20);
  const out = new Float32Array(n);
  let peak = 0;
  for (let i = 0; i < n; i++) {
    // a box filter over the samples each output sample stands for (enough against aliasing for a bell)
    const a = Math.floor(i * step);
    const b = Math.max(a + 1, Math.floor((i + 1) * step));
    let sum = 0;
    for (let j = a; j < b; j++) sum += (src[j] ?? 0) + (pcm.R?.[j] ?? src[j] ?? 0);
    const v = sum / (2 * (b - a));
    out[i] = v;
    peak = Math.max(peak, Math.abs(v));
  }
  let end = n;
  while (end > 0 && Math.abs(out[end - 1] ?? 0) < peak * 0.001) end--;
  const { buffer } = encodeWav([out.subarray(0, Math.min(n, end + Math.floor(RATE * 0.05)))], RATE, 16);
  let bin = '';
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** Send the catalog, then each bell sound not yet sent. */
async function sendCatalog(): Promise<void> {
  if (!plugin) return;
  const { catalog, sounds } = catalogNow();
  await plugin.catalog({ json: JSON.stringify(catalog) });
  const sent = new Set<string>(JSON.parse(localStorage.getItem(SENT) ?? '[]') as string[]);
  for (const [key, p] of sounds) {
    if (sent.has(key)) continue;
    await plugin.bell({ key, wav: await wavOf(p) });
    sent.add(key);
    localStorage.setItem(SENT, JSON.stringify([...sent]));
  }
}

/** On a phone: the watch's catalog is sent at launch and whenever the app is put away (what was changed is then done). */
export function installNative(hooks: { press: (to: Wanted) => void }): void {
  if (!plugin) return;
  plugin
    .addListener('press', (e) => {
      if (e.to === 'playing' || e.to === 'paused') hooks.press(e.to);
    })
    .catch((err: unknown) => fail('listen for the Lock Screen', err));
  plugin
    .addListener('problem', (e) => fail(e.doing, new Error(e.error)))
    .catch((err: unknown) => fail('listen for the watch', err));
  let busy = false;
  const send = (): void => {
    if (busy) return;
    busy = true;
    sendCatalog()
      .catch((err: unknown) => fail('send your practices to your watch', err))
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
