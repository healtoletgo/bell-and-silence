// What is built into the Wear OS app, from the app's own catalog: the built-in practices and bells
// (android/wear/src/main/assets/catalog.json, the watch's catalog format, each practice once for each
// of several draws) and their sounds (assets/bells/<key>.wav). Run by `npm run wrap`.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { builtins } from '../src/catalog.ts';
import * as K from '../src/score/index.ts';
import * as T from '../src/time/session.ts';
import { chanceFrom } from '../src/time/watch.ts';
import { BUILTIN_DRAWS, catalogOf, durationIn, forWear } from '../src/watch-catalog.ts';
import { renderBells } from './watch-bells.ts';

const ASSETS = join(dirname(fileURLToPath(import.meta.url)), '..', 'android/wear/src/main/assets');
const S = K.createStore(builtins);
// a practice that lays out the same every time goes in once; the draws are numbered from 1 (the phone's are instants, so they never meet), and the same number lays
// a practice out the same way again
const { catalog, sounds, feels } = catalogOf(S, [], (id) => {
  const seen = new Set<string>();
  return Array.from({ length: BUILTIN_DRAWS }, (_, i) => i + 1).flatMap((drawn) => {
    const want = durationIn(S, id);
    const L = K.layout(S, id, want, chanceFrom(drawn));
    const shape = JSON.stringify([L.length, L.events]);
    if (seen.has(shape)) return [];
    seen.add(shape);
    // sent back with a session of it, so the phone keeps what was played, whatever its own version lays out
    const part = T.playedOf(S, id, L.item, want);
    if (!Number.isFinite(want.max)) throw new Error(`wear-assets: ${id} has no end, which JSON cannot say`);
    return [{ L, drawn, part }];
  });
});
mkdirSync(ASSETS, { recursive: true });
const made = renderBells(join(ASSETS, 'bells'), sounds);
writeFileSync(join(ASSETS, 'catalog.json'), JSON.stringify(forWear(catalog, feels)));
process.stdout.write(
  `wear-assets: ${catalog.practices.length} draws of practices, ${catalog.bells.length} bells, ${sounds.size} sounds (${made} rendered)\n`,
);
