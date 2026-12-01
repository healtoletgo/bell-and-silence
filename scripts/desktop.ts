// The desktop apps: builds the site, bundles the shell (desktop/main.ts), then packages it.
//   node scripts/desktop.ts            open it here: the app itself, unpackaged (dist/desktop/mac*, win-unpacked),
//                                      so it has its own name and icon (a bare Electron shows Electron's), in seconds
//   node scripts/desktop.ts mac        dist/desktop: Bell & Silence for macOS (.dmg and .zip)
//   node scripts/desktop.ts win        dist/desktop: for Windows (x64, an installer and a .zip)
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const target = process.argv[2] ?? 'run';
if (!['run', 'mac', 'win'].includes(target)) throw new Error(`desktop: no target ${target} (run, mac or win)`);

execFileSync(process.execPath, [join(ROOT, 'scripts/build.ts')], { stdio: 'inherit' });
await build({
  entryPoints: [join(ROOT, 'desktop/main.ts')],
  outfile: join(ROOT, 'dist/desktop-main/main.cjs'),
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  external: ['electron'],
  logLevel: 'warning',
});

{
  // electron-builder's own types do not pass this project's strict check, so its CLI is given this
  // (the part of its configuration used here, typed here)
  interface Config {
    appId: string;
    productName: string;
    directories: { output: string };
    files: string[];
    mac: { category: string; target: string[]; icon: string };
    win: { target: { target: string; arch: string }[]; signAndEditExecutable: boolean; icon: string };
  }
  const config: Config = {
    appId: 'io.github.shawnvincent.bellsilence',
    productName: 'Bell & Silence',
    directories: { output: join(ROOT, 'dist/desktop') },
    files: ['dist/site/**/*', 'dist/desktop-main/**/*', '!node_modules/**/*', 'package.json'],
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
  execFileSync(
    join(ROOT, 'node_modules/.bin/electron-builder'),
    // run: this machine's app, not packaged or signed (packaging is for mac and win)
    target === 'run'
      ? ['--dir', '--config', file, '--publish', 'never', '-c.mac.identity=null']
      : [`--${target}`, '--config', file, '--publish', 'never'],
    {
      stdio: 'inherit',
      cwd: ROOT,
    },
  );
}

if (target === 'run') {
  const out = join(ROOT, 'dist/desktop');
  if (process.platform === 'darwin') {
    const dir = readdirSync(out).find((d) => d.startsWith('mac') && existsSync(join(out, d, 'Bell & Silence.app')));
    if (!dir) throw new Error('desktop: the app was not built');
    spawn('open', [join(out, dir, 'Bell & Silence.app')], { stdio: 'inherit' });
  } else {
    spawn(join(out, 'win-unpacked', 'Bell & Silence.exe'), [], { stdio: 'inherit', detached: true }).unref();
  }
}
