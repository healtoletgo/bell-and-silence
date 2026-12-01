// Open the desktop app here: the app itself, unpackaged and unsigned (electron-builder --dir), so it
// has its own name and icon (a bare Electron shows Electron's). Timed: a warm run's budget, a minute.
// The installers are `npm run package` (package.ts).
import { spawn } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { electronBuild, OUT } from './electron.ts';

const BUDGET_S = 60;
const t0 = performance.now();
await electronBuild(['--dir', '-c.mac.identity=null']);
if (process.platform === 'darwin') {
  const dir = readdirSync(OUT).find((d) => d.startsWith('mac') && existsSync(join(OUT, d, 'Bell & Silence.app')));
  if (!dir) throw new Error('desktop: the app was not built');
  spawn('open', [join(OUT, dir, 'Bell & Silence.app')], { stdio: 'inherit' });
} else {
  spawn(join(OUT, 'win-unpacked', 'Bell & Silence.exe'), [], { stdio: 'inherit', detached: true }).unref();
}
const s = (performance.now() - t0) / 1000;
process.stdout.write(
  `desktop: open in ${s.toFixed(1)} s of a ${BUDGET_S} s budget${s > BUDGET_S ? ' (OVER BUDGET)' : ''}\n`,
);
