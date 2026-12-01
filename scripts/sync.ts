// Ready the native projects: builds the site, renders the watch's built-in bells, and copies both in
// (Capacitor's sync). It opens and runs nothing (`npm run ios` does, after this).
//   node scripts/sync.ts            both projects (iOS and Android)
//   node scripts/sync.ts ios        iOS only (as `npm run ios` asks, so a run does not sync Android too)
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const platform = process.argv[2];
if (platform !== undefined && platform !== 'ios' && platform !== 'android')
  throw new Error(`sync: no platform ${platform} (ios or android, or none for both)`);
const node = (script: string): void => {
  execFileSync(process.execPath, [join(ROOT, 'scripts', script)], { stdio: 'inherit', cwd: ROOT });
};
node('build.ts');
node('watch-bells.ts');
execFileSync(join(ROOT, 'node_modules/.bin/cap'), ['sync', ...(platform ? [platform] : [])], {
  stdio: 'inherit',
  cwd: ROOT,
});
