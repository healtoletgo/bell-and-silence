// The sky outside the app (Android's screen saver; docs/design/sky.md): the drawn scenes by the
// catalog's names, and what a scene is told when a time of day stands for a practice's progress.
// The sun is up 06:00 to 18:00 by the clock, the moon the other half; no location.
import { builtins } from '../catalog.ts';
import { moonPhase } from './moon.ts';
import { QUIET, type Signals } from './scene.ts';

/** The play's number outside: fixed, so Space keeps its nebulae. */
const SEED = 0;

/** Where on the circle of the sun and the moon the clock is (0 at 06:00), and how far through its half. */
export function hourAt(t: number): { circle: number; progress: number; day: boolean } {
  const d = new Date(t);
  const hours = d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600;
  const circle = ((hours + 18) % 24) / 24;
  return { circle, progress: (circle * 2) % 1, day: circle < 0.5 };
}

/**
 * A frame outside the app at the time `t` (ms since 1970), `at` seconds into the showing.
 * `now` is the scene's own running clock (ms); a still picture keeps it at 0.
 */
export function outsideSignals(
  t: number,
  o: { at: number; now: number; W: number; H: number; still: boolean },
): Signals {
  const { circle, progress } = hourAt(t);
  return { ...QUIET, ...o, circle, progress, seed: SEED, moon: moonPhase(t) };
}

/** The scenes the app draws, by the catalog's own names, in the catalog's order (the first is the default). */
export const outsideScenes: readonly { id: string; name: string }[] = builtins.flatMap((o) => {
  if (!o.id.startsWith('image:')) return [];
  const own = o.own as { name?: string; choices?: readonly { src: string }[] };
  const src = own.choices?.[0]?.src ?? '';
  if (!src.startsWith('scene:') || src.startsWith('scene:colour:') || !own.name) return [];
  return [{ id: src.slice('scene:'.length), name: own.name }];
});
