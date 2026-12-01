// The app icons, drawn from the mark (src/mark.ts) for every place the app is: iPhone, Apple Watch,
// Android, the desktop (macOS, Windows) and the page's home-screen icon. Run it when the mark
// changes (`npm run icons`); what it makes is kept in git, as the native projects read it there.
// It renders with ImageMagick (`magick`), which only this script needs.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CLOUD, type IconShape, iconSvg } from '../src/mark.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Render one icon to a PNG at `path` (relative to the project), on the cloud; `layer`: no ground (a
 * layer drawn over another, as Android's foreground is); `opaque`: no alpha channel (iOS refuses one).
 */
function png(
  path: string,
  size: number,
  share: number,
  o: { shape?: IconShape; layer?: boolean; opaque?: boolean } = {},
): void {
  const out = join(ROOT, path);
  mkdirSync(dirname(out), { recursive: true });
  const svg = iconSvg(size, share, o.layer ? null : CLOUD, o.shape ?? 'square');
  const alpha = o.opaque ? ['-alpha', 'remove', '-alpha', 'off'] : [];
  execFileSync(
    'magick',
    ['-background', 'none', 'svg:-', ...alpha, '-strip', `${o.opaque ? 'PNG24' : 'PNG32'}:${out}`],
    { input: svg },
  );
}
const json = (path: string, v: unknown): void => {
  mkdirSync(dirname(join(ROOT, path)), { recursive: true });
  writeFileSync(join(ROOT, path), `${JSON.stringify(v, null, 2)}\n`);
};

// iPhone: one 1024 square, opaque (iOS rounds it)
png('ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png', 1024, 0.62, { opaque: true });

// Apple Watch: one 1024 square, opaque (watchOS cuts it to a circle, so the mark sits smaller)
const watch = 'ios/App/Watch/Assets.xcassets';
png(`${watch}/AppIcon.appiconset/AppIcon.png`, 1024, 0.56, { opaque: true });
json(`${watch}/Contents.json`, { info: { author: 'xcode', version: 1 } });
json(`${watch}/AppIcon.appiconset/Contents.json`, {
  images: [{ filename: 'AppIcon.png', idiom: 'universal', platform: 'watchos', size: '1024x1024' }],
  info: { author: 'xcode', version: 1 },
});

// Android: the adaptive icon (a transparent foreground 108 dp, the mark inside its 66 dp safe
// circle, over the ground colour), and the fixed square and round icons older launchers use
const res = 'android/app/src/main/res';
for (const [dir, k] of [
  ['mdpi', 1],
  ['hdpi', 1.5],
  ['xhdpi', 2],
  ['xxhdpi', 3],
  ['xxxhdpi', 4],
] as const) {
  png(`${res}/mipmap-${dir}/ic_launcher_foreground.png`, 108 * k, 0.5, { layer: true });
  png(`${res}/mipmap-${dir}/ic_launcher.png`, 48 * k, 0.62);
  png(`${res}/mipmap-${dir}/ic_launcher_round.png`, 48 * k, 0.56, { shape: 'circle' });
}
writeFileSync(
  join(ROOT, res, 'values/ic_launcher_background.xml'),
  `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">${CLOUD.toUpperCase()}</color>\n</resources>\n`,
);

// the desktop: macOS's rounded square (electron-builder makes the .icns and the Windows .ico from it)
png('desktop/icon.png', 1024, 0.5, { shape: 'rounded' });

// the page on an iPhone's home screen
png('src/apple-touch-icon.png', 180, 0.62, { opaque: true });

process.stdout.write('icons: made for iPhone, Apple Watch, Android, the desktop and the page\n');
