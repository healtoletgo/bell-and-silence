// The pictures Android's screen saver and wallpaper pickers show: the sky page itself, the hills as the
// sun goes down, drawn by headless Chrome. Run it when the look changes (`npm run previews`); what it
// makes is kept in git. It needs Google Chrome and ImageMagick (`magick`), which only scripts need.
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildAll } from './build.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = process.env['CHROME'] ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const OUT = join(ROOT, 'android/app/src/main/res/drawable-nodpi');

await buildAll();
mkdirSync(OUT, { recursive: true });
// 17:30 by the clock the page is drawn with, on a fixed day, so the picture is the same wherever it is made
const at = Date.UTC(2026, 0, 1, 17, 30);
/** `width`×`height` CSS pixels of a phone's screen (at 2 to the pixel), kept `kept` wide. */
function preview(name: string, width: number, height: number, kept: number): void {
  const shot = join(tmpdir(), `${name}-${process.pid}.png`);
  const page = pathToFileURL(join(ROOT, 'dist/site/sky/index.html'));
  page.search = `scene=hills&at=${at}&px=${width * 2}&py=${height * 2}`;
  execFileSync(
    CHROME,
    [
      '--headless',
      '--disable-gpu',
      '--hide-scrollbars',
      '--mute-audio',
      '--force-device-scale-factor=2',
      `--window-size=${Math.max(width, 600)},${height + 200}`,
      `--screenshot=${shot}`,
      page.href,
    ],
    { env: { ...process.env, TZ: 'UTC' }, stdio: ['ignore', 'ignore', 'pipe'], timeout: 60_000 },
  );
  const crop = `${width * 2}x${height * 2}+0+0`;
  execFileSync('magick', [
    shot,
    '-crop',
    crop,
    '+repage',
    '-resize',
    `${kept}x`,
    '-strip',
    `PNG24:${join(OUT, `${name}.png`)}`,
  ]);
  rmSync(shot);
}
preview('sky_preview_wallpaper', 412, 892, 480);
preview('sky_preview_screensaver', 480, 480, 480);
process.stdout.write(`wrote ${OUT}\n`);
