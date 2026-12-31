// What a watch offers, in the shape both watch apps read: each practice laid out as Play lays it out,
// from a draw, and each bell, with the sound keys they need. One code for the phone's catalog
// (native.ts) and the one built into the Wear OS app (scripts/wear-assets.ts).
import { type Feel, feelOf } from './bells/feel.ts';
import { builtins } from './catalog.ts';
import type { Patch } from './engine/index.ts';
import * as K from './score/index.ts';
import { sceneOf } from './studio/scene.ts';
import type { chart } from './studio/scenes/stars.ts';
import * as T from './time/session.ts';
import { chanceFrom, type Draw } from './time/watch.ts';
import { watchKey } from './watch-sound.ts';

/** A bell as the watch strikes it: its sound (keyed, at unit force) and its force (dB), applied as a gain. */
export interface Struck {
  bell: string;
  force: number;
}
/** What a practice on the watch plays, in the layout's own shape: bells at their times, and the breath it guides, the
 *  text it shows and the scene it shows, each lasting until the next of its kind (a breath of null guides none).
 *  Hearts are not sent: the watch plays none (a named hole, DESIGN.md: Hearts). */
export type WatchEvent =
  | ({ t: number; kind: 'bell' } & Struck)
  | { t: number; kind: 'breath'; pattern: ReturnType<typeof K.breathOf> }
  | { t: number; kind: 'text'; text: string }
  | { t: number; kind: 'image'; scene: string };
export interface Catalog {
  /** the real stars, as every sky in the app draws them (stars.ts) */
  stars: ReturnType<typeof chart>;
  /** each laid out from a draw (`drawn`: time/watch.ts), which a session played on the watch names; the
   *  Wear OS app's built-in catalog lists a practice once for each of its draws */
  practices: { id: string; name: string; notes: string; length: number; events: WatchEvent[]; drawn: number }[];
  bells: ({ id: string; name: string; notes: string } & Struck)[];
  /** how each strike is felt (bells/feel.ts), by feelKey; the Wear OS app's alone (the iPhone sends
   *  its catalog in one small message, and the Apple Watch taps) */
  feels?: Record<string, Feel>;
}
/** A strike's feel depends on the sound and how hard it is struck. */
export const feelKey = (s: Struck): string => `${s.bell}/${s.force}`;

/** The duration a score is played for, as the whole: its own (exact or a range); 0 for a piece; fill
 *  alone has no end (forever: it plays until it is stopped). */
export function durationIn(S: K.Store, id: string): K.Range {
  const v = K.resolve(S, id, 'duration');
  if (v === 'fill') return { min: Number.POSITIVE_INFINITY, max: Number.POSITIVE_INFINITY };
  return v ?? { min: 0, max: 0 };
}

/** How many draws a built-in practice goes into the Wear OS app with, at most. */
export const BUILTIN_DRAWS = 6;
/**
 * A draw the Wear OS app was built with (numbered 1 to BUILTIN_DRAWS, where the phone's are instants),
 * laid out again here from the built-ins, so a session played with no catalog from this phone is made
 * whole. None for a number that is not one, or a practice that is not built in.
 */
export function builtinDraw(of: string, drawn: number): Draw | undefined {
  if (!Number.isInteger(drawn) || drawn < 1 || drawn > BUILTIN_DRAWS) return;
  const S = K.createStore(builtins);
  if (!S.builtin[of] || K.kindOf(S, of) !== 'score') return;
  const want = durationIn(S, of);
  return { drawn, part: T.playedOf(S, of, K.layout(S, of, want, chanceFrom(drawn)).item, want) };
}

/** A drawn scene's name from a choice, else dark (a photo or a colour has no drawn form on the watch). */
const sceneName = (c: K.Choice | undefined): string => {
  const s = c && typeof c !== 'string' ? sceneOf(c) : null;
  return s?.draw === 'drawn' ? s.name : 'dark';
};

/** The catalog of a store, and every bell sound it needs. `draws` gives a practice's layouts, each
 *  with the number that names its draw. */
export function catalogOf(
  S: K.Store,
  stars: Catalog['stars'],
  draws: (id: string) => { L: K.Layout; drawn: number }[],
): { catalog: Catalog; sounds: Map<string, Patch>; feels: Record<string, Feel> } {
  const feels: Record<string, Feel> = {};
  const sounds = new Map<string, Patch>();
  const struck = (id: string): Struck => {
    const p = K.patchOf(S, id);
    const bell = watchKey(p);
    sounds.set(bell, p);
    const s = { bell, force: p.mallet?.strengthDb ?? 0 };
    feels[feelKey(s)] ??= feelOf(p);
    return s;
  };
  const listed = [...Object.values(S.builtin), ...Object.values(S.user)].filter((o) => o.catalog).map((o) => o.id);
  const practices: Catalog['practices'] = [];
  const bells: Catalog['bells'] = [];
  for (const id of listed) {
    const kind = K.kindOf(S, id);
    if (kind === 'bell') bells.push({ id, name: K.displayName(S, id), notes: K.firstLine(S, id), ...struck(id) });
    if (kind !== 'score' || K.isPiece(S, id)) continue;
    for (const { L, drawn } of draws(id)) {
      if (!L.fits || L.length <= 0) continue;
      const events: WatchEvent[] = [];
      for (const ev of L.events) {
        if (ev.kind === 'bell') events.push({ t: ev.t, kind: 'bell', ...struck(ev.id) });
        else if (ev.kind === 'image') events.push({ t: ev.t, kind: 'image', scene: sceneName(ev.choice) });
        else if (ev.kind === 'breath') events.push({ t: ev.t, kind: 'breath', pattern: K.breathOf(S, ev.id) });
        else if (ev.kind === 'text' && typeof ev.choice === 'string')
          events.push({ t: ev.t, kind: 'text', text: ev.choice });
      }
      // only what the watch can play: a practice with no bell and no breath is left out
      if (!events.some((e) => e.kind === 'bell' || (e.kind === 'breath' && e.pattern))) continue;
      practices.push({
        id,
        name: K.displayName(S, id),
        notes: K.firstLine(S, id),
        length: L.length,
        events,
        drawn,
      });
    }
  }
  return { catalog: { stars, practices, bells }, sounds, feels };
}
