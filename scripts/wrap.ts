// Ready the native projects: builds the site, renders the watches' built-in bells (and the Wear OS
// app's built-in practices), and copies them in
// (Capacitor's sync). It opens and runs nothing (`npm run ios` does, after this).
//   node scripts/wrap.ts            both projects (iOS and Android)
//   node scripts/wrap.ts ios        iOS only (as `npm run ios` asks, so a run does not wrap Android too)
import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WEBSITE_ONLY } from './build.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const platform = process.argv[2];
if (platform !== undefined && platform !== 'ios' && platform !== 'android')
  throw new Error(`wrap: no platform ${platform} (ios or android, or none for both)`);
const node = (script: string): void => {
  execFileSync(process.execPath, [join(ROOT, 'scripts', script)], { stdio: 'inherit', cwd: ROOT });
};
node('build.ts');
node('watch-bells.ts');
if (platform !== 'ios') node('wear-assets.ts');
execFileSync(join(ROOT, 'node_modules/.bin/cap'), ['sync', ...(platform ? [platform] : [])], {
  stdio: 'inherit',
  cwd: ROOT,
});
// the copy each project has, without the website's own pages
const COPIES = { ios: 'ios/App/App/public', android: 'android/app/src/main/assets/public' };
for (const [, copy] of Object.entries(COPIES).filter(([p]) => !platform || p === platform))
  for (const folder of WEBSITE_ONLY) rmSync(join(ROOT, copy, folder), { recursive: true });
