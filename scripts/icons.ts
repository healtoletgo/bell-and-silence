// The app icons, drawn from the mark (src/mark.ts) for every place the app is: iPhone, Apple Watch,
// Android, the desktop (macOS, Windows) and the page's home-screen icon. Run it when the mark
// changes (`npm run icons`); what it makes is kept in git, as the native projects read it there.
// It renders with ImageMagick (`magick`), which only this script needs.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ICONS } from '../src/icons.ts';
import { BOWL, CLOUD, type IconShape, iconSvg, MARK, MARK_GLYPH, markNightSvg, SUN } from '../src/mark.ts';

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

// each share is of the mark's box, whose bowl fills 84% of it: 0.84 is a mark three quarters of the icon across

/** The screen an app opens on: the mark alone, `across` of the shorter side, on the cloud. */
function splash(path: string, width: number, height: number, across: number): void {
  const w = Math.round(Math.min(width, height) * across);
  const h = Math.round((w * MARK.height) / MARK.width);
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='${width}' height='${height}'><rect width='${width}' height='${height}' fill='${CLOUD}'/><g transform='translate(${(width - w) / 2} ${(height - h) / 2}) scale(${w / MARK.width})'>${MARK.shapes}</g></svg>`;
  execFileSync('magick', ['svg:-', '-alpha', 'remove', '-alpha', 'off', '-strip', `PNG24:${join(ROOT, path)}`], {
    input: svg,
  });
}
// iPhone fills the screen with one square, cutting its sides off: a phone shows the middle half
for (const name of ['splash-2732x2732', 'splash-2732x2732-1', 'splash-2732x2732-2'])
  splash(`ios/App/App/Assets.xcassets/Splash.imageset/${name}.png`, 2732, 2732, 0.14);
// Android before 12 stretches the one for its shape; from 12 it draws the launcher icon on this colour (styles.xml)
for (const [dir, w, h] of [
  ['drawable', 480, 320],
  ['drawable-port-mdpi', 320, 480],
  ['drawable-port-hdpi', 480, 800],
  ['drawable-port-xhdpi', 720, 1280],
  ['drawable-port-xxhdpi', 960, 1600],
  ['drawable-port-xxxhdpi', 1280, 1920],
  ['drawable-land-mdpi', 480, 320],
  ['drawable-land-hdpi', 800, 480],
  ['drawable-land-xhdpi', 1280, 720],
  ['drawable-land-xxhdpi', 1600, 960],
  ['drawable-land-xxxhdpi', 1920, 1280],
] as const)
  splash(`android/app/src/main/res/${dir}/splash.png`, w, h, 0.3);

// iPhone: one 1024 square, opaque (iOS rounds it)
png('ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png', 1024, 0.84, { opaque: true });

// Apple Watch: one 1024 square, opaque (watchOS cuts it to a circle, so the mark sits smaller)
const watch = 'ios/App/Watch/Assets.xcassets';
png(`${watch}/AppIcon.appiconset/AppIcon.png`, 1024, 0.74, { opaque: true });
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
  png(`${res}/mipmap-${dir}/ic_launcher.png`, 48 * k, 0.84);
  png(`${res}/mipmap-${dir}/ic_launcher_round.png`, 48 * k, 0.74, { shape: 'circle' });
}
writeFileSync(
  join(ROOT, res, 'values/ic_launcher_background.xml'),
  `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">${CLOUD.toUpperCase()}</color>\n</resources>\n`,
);

// the notification of a practice playing: the mark and the page's Play and Pause, as Android's vectors
// (one colour: Android gives it)
const drawable = (name: string, side: number, top: number, paths: readonly string[]): void =>
  writeFileSync(
    join(ROOT, res, `drawable/${name}.xml`),
    `<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="24dp" android:height="24dp" android:viewportWidth="${side}" android:viewportHeight="${side}">\n    <group android:translateY="${top}">\n${paths.map((d) => `        <path android:fillColor="#FFFFFF" android:pathData="${d}" />\n`).join('')}    </group>\n</vector>\n`,
  );
const { cx, cy, r } = SUN;
const sun = `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;
drawable('ic_mark', MARK.width, (MARK.width - MARK.height) / 2, [BOWL, sun]);
/** A solid page icon's shapes as paths (Android's vectors have no rect). */
const pathsOf = (name: 'play' | 'pause'): string[] => {
  const paths = [
    ...[...ICONS[name].matchAll(/<path d="([^"]+)"/g)].map((m) => m[1] ?? ''),
    ...[...ICONS[name].matchAll(/<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/g)].map(
      ([, x, y, w, h]) => `M${x} ${y}h${w}v${h}h-${w}z`,
    ),
  ];
  if (paths.length === 0) throw new Error(`icons: ${name} has no path or rect to draw`);
  return paths;
};
// Android 13's themed icon: the same mark in one colour, within the adaptive icon's safe middle
writeFileSync(
  join(ROOT, res, 'drawable/ic_mark_mono.xml'),
  `<?xml version="1.0" encoding="utf-8"?>\n<!-- the mark in one colour, inside the adaptive icon's safe middle: Android 13's themed icon -->\n<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="108dp" android:height="108dp" android:viewportWidth="${2 * MARK.width}" android:viewportHeight="${2 * MARK.width}">\n    <group android:translateX="${MARK.width / 2}" android:translateY="${MARK.width - MARK.height / 2}">\n${[BOWL, sun].map((d) => `        <path android:fillColor="#FFFFFF" android:pathData="${d}" />\n`).join('')}    </group>\n</vector>\n`,
);
drawable('ic_play', 24, 0, pathsOf('play'));
drawable('ic_pause', 24, 0, pathsOf('pause'));

// the desktop: macOS's rounded square (electron-builder makes the .icns and the Windows .ico from it)
png('desktop/icon.png', 1024, 0.67, { shape: 'rounded' });

// the page on an iPhone's home screen
png('src/apple-touch-icon.png', 180, 0.84, { opaque: true });

// the app's own icons where SwiftUI draws (the watch, the Lock Screen's Live Activity), as vectors in
// their asset catalogs: Play, Pause and the bell drawn as the page draws them (src/icons.ts), as
// templates taking the colour they are drawn in; and the mark in its own colours. One drawing each.
const vector = (catalog: string, name: string, svg: string, template: boolean): void => {
  const dir = `${catalog}/${name}.imageset`;
  mkdirSync(join(ROOT, dir), { recursive: true });
  writeFileSync(join(ROOT, dir, `${name}.svg`), svg);
  json(`${dir}/Contents.json`, {
    images: [{ filename: `${name}.svg`, idiom: 'universal' }],
    info: { author: 'xcode', version: 1 },
    properties: {
      'preserves-vector-representation': true,
      ...(template ? { 'template-rendering-intent': 'template' } : {}),
    },
  });
};
/** A page icon as an SVG document: 24 pt, drawn in black (a template's colour is given where it is drawn). */
const glyph = (name: keyof typeof ICONS): string =>
  ICONS[name]
    .replace('<svg ', "<svg xmlns='http://www.w3.org/2000/svg' width='24' height='24' ")
    .replace(' aria-hidden="true"', '')
    .replaceAll('currentColor', '#000');
// a practice's glyph on the watch's rows: the mark in line, as the page's rows draw it (notation.ts)
vector(
  watch,
  'practice',
  `<svg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24' fill='none' stroke='#000' stroke-linecap='round' stroke-linejoin='round'>${MARK_GLYPH.replaceAll('currentColor', '#000')}</svg>`,
  true,
);
const session = 'ios/App/Session/Assets.xcassets';
json(`${session}/Contents.json`, { info: { author: 'xcode', version: 1 } });
for (const catalog of [watch, session]) {
  for (const name of ['play', 'pause', 'bell'] as const) vector(catalog, name, glyph(name), true);
  // the watch and the Dynamic Island are always dark: the mark as Night draws it
  vector(catalog, 'mark', markNightSvg().replace('<svg ', `<svg width='${100 / 4}' height='${72 / 4}' `), false);
}

process.stdout.write(
  'icons: made the icons and opening screens for iPhone, Apple Watch, Android, the desktop and the page; the glyphs for the watch and the Lock Screen\n',
);
