// The built-in bells' sounds, rendered into the watch app (ios/App/Watch/bells/<key>.wav), so the
// watch plays them with no help from the phone. Your own bells still come from the phone, which
// makes them the same way (src/watch-sound.ts), keyed the same way. Run by `npm run native`.
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { builtins } from '../src/catalog.ts';
import { atUnitForce, compile, renderAll } from '../src/engine/index.ts';
import * as K from '../src/score/index.ts';
import { watchKey, watchWav } from '../src/watch-sound.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIR = join(ROOT, 'ios/App/Watch/bells');
/** The rate rendered at, as a phone's audio usually runs. */
const RATE = 48000;

const S = K.createStore(builtins);
// every built-in bell that sounds (the root kind, Bell, has no sound of its own)
const wanted = new Map(
  builtins
    .filter((o) => K.kindOf(S, o.id) === 'bell' && K.resolve(S, o.id, 'bell'))
    .map((o) => K.patchOf(S, o.id))
    .map((p) => [watchKey(p), p]),
);
mkdirSync(DIR, { recursive: true });
// what is no longer built in goes; what is there already (the same sound, the same key) stays
for (const f of readdirSync(DIR)) if (!wanted.has(f.replace(/\.wav$/, ''))) rmSync(join(DIR, f));
const have = new Set(readdirSync(DIR).map((f) => f.replace(/\.wav$/, '')));
let made = 0;
for (const [key, p] of wanted) {
  if (have.has(key)) continue;
  const [L, R] = renderAll(compile(atUnitForce(p), RATE));
  if (!L) throw new Error(`watch-bells: ${key} rendered nothing`);
  writeFileSync(join(DIR, `${key}.wav`), watchWav(L, R ?? null, RATE));
  made++;
}
process.stdout.write(`watch-bells: ${wanted.size} built-in bells, ${made} rendered\n`);
