// The desktop app's shared steps, for desktop.ts (open it here) and package.ts (the installers):
// build the site, bundle the shell (desktop/main.ts), write electron-builder's configuration, and run it.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { WEBSITE_ONLY } from './build.ts';
import { version } from './version.ts';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
/** Where the apps and installers are made. */
export const OUT = join(ROOT, 'dist/desktop');

/** Build the site and the shell, then run electron-builder with `args` (its targets) on this configuration. */
export async function electronBuild(args: string[]): Promise<void> {
  execFileSync(process.execPath, [join(ROOT, 'scripts/build.ts')], { stdio: 'inherit' });
  await build({
    // the shell, and the page's preload (its Shell)
    entryPoints: { main: join(ROOT, 'desktop/main.ts'), preload: join(ROOT, 'desktop/preload.ts') },
    outdir: join(ROOT, 'dist/desktop-main'),
    outExtension: { '.js': '.cjs' },
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node22',
    external: ['electron'],
    logLevel: 'warning',
  });
  // electron-builder's own types do not pass this project's strict check, so its CLI is given this
  // (the part of its configuration used here, typed here)
  interface Config {
    appId: string;
    buildVersion: string;
    productName: string;
    directories: { output: string };
    files: string[];
    mac: { category: string; target: string[]; icon: string };
    win: { target: { target: string; arch: string }[]; signAndEditExecutable: boolean; icon: string };
  }
  const config: Config = {
    appId: 'com.healtoletgo.bellsilence',
    // the version's name is package.json's, which electron-builder reads; the build number is version.ts's
    buildVersion: String(version().build),
    productName: 'Bell & Silence',
    directories: { output: OUT },
    files: [
      'dist/site/**/*',
      ...WEBSITE_ONLY.map((folder) => `!dist/site/${folder}/**/*`),
      'dist/desktop-main/**/*',
      '!node_modules/**/*',
      'package.json',
    ],
    mac: {
      category: 'public.app-category.healthcare-fitness',
      target: ['dmg', 'zip'],
      icon: join(ROOT, 'desktop/icon.png'),
    },
    // built on a Mac: not signed, and the .exe's own details left as Electron's (both need Windows tools)
    win: {
      target: [
        { target: 'nsis', arch: 'x64' },
        { target: 'zip', arch: 'x64' },
      ],
      signAndEditExecutable: false,
      icon: join(ROOT, 'desktop/icon.png'),
    },
  };
  mkdirSync(join(ROOT, 'dist'), { recursive: true });
  const file = join(ROOT, 'dist/electron-builder.json');
  writeFileSync(file, JSON.stringify(config, null, 2));
  execFileSync(join(ROOT, 'node_modules/.bin/electron-builder'), [...args, '--config', file, '--publish', 'never'], {
    stdio: 'inherit',
    cwd: ROOT,
  });
}
