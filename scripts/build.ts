// Build the one-page app. The render worker is bundled first and inlined as a string; the page is
// the markup, the styles and the app bundle in one file. Writes:
//   dist/bell-and-silence.html   the page as the claude.ai artifact takes it (the viewer adds the skeleton)
//   dist/site/index.html         the same page as a whole document, for GitHub Pages
//   dist/site/privacy/index.html the privacy page (src/privacy.html, as it is), linked from Home's ⋯
//   dist/site/about/index.html   opens the app at About, which is a page of the app (src/about.html, put into
//                                page.html with its sources written in: about.ts)
//   dist/site/support/index.html the support page (src/support.html, as it is), the App Store's support link
//   dist/site/sky/               one scene at the clock's hour (Android's screen saver), and scenes.json
//   dist/site/app/               Get the app (src/app.html, as it is, and its pictures, src/app), linked from the foot of Home in a browser
//   dist/site/review/index.html  what there is to review (src/review.json, review.ts); nothing links to it
// --watch rebuilds on every change under src/.
import { cpSync, mkdirSync, readFileSync, watch, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, type Plugin, transform } from 'esbuild';
import { CLOUD, markNightSvg, markSvg } from '../src/mark.ts';
import { outsideScenes } from '../src/studio/outside.ts';
import { aboutPage } from './about.ts';
import { guideData } from './guide-data.ts';
import { reviewPage } from './review.ts';
import { stamp } from './version.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = (f: string): string => join(ROOT, 'src', f);
const DIST = join(ROOT, 'dist');

const common = {
  bundle: true,
  write: false,
  format: 'iife',
  target: 'es2022',
  legalComments: 'none',
  charset: 'utf8',
  // smaller by a fifth; names stay, so that a report's stack can be read
  minifyWhitespace: true,
  minifySyntax: true,
} as const;

async function bundle(entry: string, plugins: Plugin[] = []): Promise<string> {
  const out = await build({ ...common, entryPoints: [entry], plugins });
  const file = out.outputFiles[0];
  if (!file) throw new Error(`no output for ${entry}`);
  return file.text;
}

/** A module the build makes: `virtual:<name>`, whose default export is `value` (src/virtual.d.ts). */
const virtual = (name: string, value: unknown): Plugin => ({
  name: `virtual-${name}`,
  setup(b) {
    b.onResolve({ filter: new RegExp(`^virtual:${name}$`) }, () => ({ path: name, namespace: `virtual-${name}` }));
    b.onLoad({ filter: /.*/, namespace: `virtual-${name}` }, () => ({
      contents: `export default ${JSON.stringify(value)};`,
      loader: 'js',
    }));
  },
});

/** The small QR reader, as a module of its own: loaded by the page only when its camera is opened
 * (studio/scan.ts), with the licence it is given under beside it. */
async function writeReader(dir: string): Promise<void> {
  const out = await build({ ...common, entryPoints: [src('reader.ts')], format: 'esm', minify: true });
  const js = out.outputFiles[0];
  if (!js) throw new Error('no output for reader.ts');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'reader.js'), `// jsQR, Apache License 2.0: jsQR-LICENSE.txt\n${js.text}`);
  cpSync(join(ROOT, 'node_modules', 'jsqr', 'LICENSE'), join(dir, 'jsQR-LICENSE.txt'));
}

/** Inline text in a <script> safely. */
const scriptSafe = (js: string): string => js.replaceAll('</script', '<\\/script');

/** The favicon: the mark (src/mark.ts), as a data URL. */
const ICON = encodeURIComponent(markSvg());
/** On an iPhone's home screen: the app icon (made by scripts/icons.ts), inline so the one-file app has it too. */
/** The typefaces, carried in the page (Latin; SIL Open Font License, src/fonts): nothing is fetched to draw text. */
const FACES: [family: string, file: string, weight: string, style: string][] = [
  ['Alegreya Sans', 'alegreya-sans-latin-300-normal', '300', 'normal'],
  ['Alegreya Sans', 'alegreya-sans-latin-400-normal', '400', 'normal'],
  ['Alegreya Sans', 'alegreya-sans-latin-500-normal', '500', 'normal'],
  ['Alegreya Sans', 'alegreya-sans-latin-700-normal', '700', 'normal'],
  ['Alegreya', 'alegreya-latin-400-normal', '400', 'normal'],
  ['Alegreya', 'alegreya-latin-500-normal', '500', 'normal'],
  ['Alegreya', 'alegreya-latin-400-italic', '400', 'italic'],
  ['IBM Plex Mono', 'plex-mono-400', '400', 'normal'],
  ['IBM Plex Mono', 'plex-mono-500', '500', 'normal'],
];
/** The letters of the passages' sources (Sūtra, Śāntideva), which the Latin files do not hold. */
const EXT: [string, string, string][] = [
  ['Alegreya', 'alegreya-latin-ext-400-normal', '400'],
  ['Alegreya', 'alegreya-latin-ext-500-normal', '500'],
  ['Alegreya Sans', 'alegreya-sans-latin-ext-400-normal', '400'],
];
const fonts = (): string =>
  `<style>\n${FACES.map(
    ([family, file, weight, style]) =>
      `@font-face{font-family:'${family}';font-style:${style};font-weight:${weight};font-display:swap;src:url(data:font/woff2;base64,${readFileSync(join(ROOT, 'src/fonts', `${file}.woff2`)).toString('base64')}) format('woff2')}`,
  ).join('\n')}\n${EXT.map(
    ([family, file, weight]) =>
      `@font-face{font-family:'${family}';font-style:normal;font-weight:${weight};font-display:swap;unicode-range:U+0100-02BA,U+1E00-1E9F,U+1EF2-1EFF;src:url(data:font/woff2;base64,${readFileSync(join(ROOT, 'src/fonts', `${file}.woff2`)).toString('base64')}) format('woff2')}`,
  ).join('\n')}\n</style>`;
const TOUCH_ICON = `<link rel="apple-touch-icon" href="data:image/png;base64,${readFileSync(join(ROOT, 'src/apple-touch-icon.png')).toString('base64')}">`;

/**
 * A page of the site that stands alone (privacy, support, Get the app, To review) in Sky's face with Sky's mark: the
 * typefaces, the favicon, the app's own colours and what the pages share (src/site.css) where it says <!-- head -->, the
 * mark (day or night) where <!-- mark -->.
 */
const SITE_COLOURS = ['--bg', '--ink', '--muted', '--line', '--select', '--button', '--sage-ink'] as const;
/** The app's colours for those pages, read from its stylesheet: night is its first block, day its second. */
function siteColours(): string {
  const css = readFileSync(src('styles.css'), 'utf8');
  const block = (head: string): string => {
    const at = css.indexOf(`\n${head} {\n`);
    if (at < 0) throw new Error(`styles.css has no block "${head}" to take the site's colours from`);
    return css.slice(at, css.indexOf('\n}', at));
  };
  const night = block(':root');
  const day = block(':root[data-theme="day"]');
  const read = (from: string, name: string): string => {
    const said =
      new RegExp(`\\n  ${name}: ([^;]+);`).exec(from)?.[1] ?? new RegExp(`\\n  ${name}: ([^;]+);`).exec(night)?.[1];
    if (!said) throw new Error(`styles.css gives no ${name}, which the site's pages need`);
    const of = /^var\((--[\w-]+)\)$/.exec(said)?.[1];
    return of ? read(from, of) : said;
  };
  const list = (from: string): string => SITE_COLOURS.map((c) => `${c}:${read(from, c)}`).join(';');
  return `:root{${list(day)};color-scheme:light dark}\n@media (prefers-color-scheme:dark){:root{${list(night)}}}`;
}
function skyPage(html: string, name: string): string {
  for (const place of ['<!-- head -->', '<!-- mark -->'])
    if (html.split(place).length !== 2) throw new Error(`${name} should have ${place} once`);
  const night = encodeURIComponent(markNightSvg());
  return html
    .replace(
      '<!-- head -->',
      () =>
        `<link rel="icon" href="data:image/svg+xml,${ICON}">\n${fonts()}\n<style>\n${siteColours()}\n${readFileSync(src('site.css'), 'utf8')}</style>`,
    )
    .replace(
      '<!-- mark -->',
      () =>
        `<picture><source media="(prefers-color-scheme: dark)" srcset="data:image/svg+xml,${night}"><img class="mark" src="data:image/svg+xml,${ICON}" alt=""></picture>`,
    );
}

/** A whole document: the head lines, the styles, the body and a script. */
/** A whole page: the one head every page has, then its own (its title replaced, when given). */
function documentOf(title: string | null, headLines: string[], css: string, body: string, js: string): string {
  return [
    '<!doctype html>',
    '<html lang="en">',
    '<head>',
    '<meta charset="utf-8">',
    // maximum-scale: iOS no longer zooms into a field when it is tapped (pinch still zooms there)
    '<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover, interactive-widget=resizes-visual">',
    `<meta name="theme-color" content="${CLOUD}">`,
    `<link rel="icon" href="data:image/svg+xml,${ICON}">`,
    TOUCH_ICON,
    ...headLines.map((l) => (title !== null && l.startsWith('<title>') ? `<title>${title}</title>` : l)),
    `<style>\n${css}</style>`,
    '</head>',
    '<body>',
    body,
    `<script>\n${scriptSafe(js)}</script>`,
    '</body>',
    '</html>',
    '',
  ].join('\n');
}

/**
 * The style guide (dist/guide): the guide page, drawn by the app's own code with the app's own
 * stylesheet, and the stage, the real app put into one named state for the guide's frames. The
 * same two files go to dist/site/guide for GitHub Pages.
 */
async function buildGuide(headLines: string[], css: string, appBody: string, made: Plugin[]): Promise<void> {
  const [guideJs, stageJs] = await Promise.all([
    bundle(src('guide/guide.ts'), [virtual('guide-data', guideData(css)), ...made]),
    bundle(src('guide/stage.ts'), made),
  ]);
  const gcss = `${css}\n${readFileSync(src('guide/guide.css'), 'utf8')}`;
  const gbody = readFileSync(src('guide/guide.html'), 'utf8');
  const guideHead = headLines.map((l) =>
    l.startsWith('<title>') ? '<title>Bell &amp; Silence Style Guide</title>' : l,
  );
  const fragment = `${guideHead.join('\n')}\n<style>\n${gcss}</style>\n${gbody}\n<script>\n${scriptSafe(guideJs)}</script>\n`;
  const stage = documentOf('Bell &amp; Silence', headLines, css, appBody, stageJs);
  for (const dir of [join(DIST, 'guide'), join(DIST, 'site', 'guide')]) mkdirSync(dir, { recursive: true });
  writeFileSync(join(DIST, 'guide', 'guide.html'), fragment);
  writeFileSync(join(DIST, 'guide', 'stage.html'), stage);
  writeFileSync(
    join(DIST, 'site', 'guide', 'index.html'),
    documentOf('Bell &amp; Silence Style Guide', guideHead, gcss, gbody, guideJs),
  );
  writeFileSync(join(DIST, 'site', 'guide', 'stage.html'), stage);
}

/**
 * The certificates Android lets open `/play/` links in the app, by their SHA-256: the upload key's (a
 * build sent by hand), and Play's app signing key's, which only Play Console shows. Both are public.
 */
const CERTIFICATES: Record<'upload' | 'play', string> = {
  upload: '35:B3:F0:53:D1:8B:E9:E9:57:0D:77:5B:16:CB:37:E9:9C:19:E8:C2:BA:AE:60:84:42:3D:69:6A:B8:37:46:F1',
  play: 'E1:FF:AB:32:88:3A:36:6F:61:24:FC:47:A4:2E:7B:4D:B6:A1:99:D1:EA:DF:5F:58:1C:79:10:6F:30:1B:80:90',
};
/** The links' pages (a practice's, a join's), and the two files that let the phones' apps open them (docs/design/ways-in.md). */
function writeWaysIn(site: string): void {
  for (const dir of ['play', 'join', '.well-known']) mkdirSync(join(site, dir), { recursive: true });
  // a browser goes on to the web app, which plays the practice, or asks "Join X?"
  for (const [dir, to] of [
    ['play', 'play'],
    ['join', 'join'],
  ] as const)
    writeFileSync(
      join(site, dir, 'index.html'),
      skyPage(
        `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Bell &amp; Silence</title><!-- head --><style>
:root{color-scheme:light dark}body{margin:0;padding:48px 16px;background:#edf4f9;color:#14252f;font:18px/1.55 "Alegreya Sans",sans-serif;text-align:center}a{color:#0d6480}.mark{width:46px}
@media (prefers-color-scheme:dark){body{background:#0b1022;color:#eef1f8}a{color:#7fd0e6}}
</style><!-- mark --><p><a href="/">Open Bell &amp; Silence</a></p><script>location.replace('/#${to}=' + location.hash.slice(1));</script></html>
`,
        dir,
      ),
    );
  const app = 'com.healtoletgo.bellsilence';
  writeFileSync(
    join(site, '.well-known', 'apple-app-site-association'),
    `${JSON.stringify({ applinks: { details: [{ appIDs: [`6Z2R9MJPUC.${app}`], components: [{ '/': '/play/' }, { '/': '/join/' }] }] } })}\n`,
  );
  // without one, the copies it signs would not open links, and nothing would say so
  for (const [which, sha] of Object.entries(CERTIFICATES))
    if (!/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(sha))
      throw new Error(`build: CERTIFICATES.${which} is not a SHA-256 of 32 bytes as AA:BB:…: "${sha}"`);
  writeFileSync(
    join(site, '.well-known', 'assetlinks.json'),
    `${JSON.stringify([
      {
        relation: ['delegate_permission/common.handle_all_urls'],
        target: {
          namespace: 'android_app',
          package_name: app,
          sha256_cert_fingerprints: Object.values(CERTIFICATES),
        },
      },
    ])}\n`,
  );
}

/** The folders of dist/site that are the website's alone: the apps go without them (wrap.ts, electron.ts). */
export const WEBSITE_ONLY = ['review', 'spike', 'guide'];

export async function buildAll(): Promise<{ ms: number; bytes: number }> {
  const t0 = performance.now();
  const made = [virtual('worker', await bundle(src('bells/worker.ts'))), virtual('build', stamp())];
  const [app, chimeJs] = await Promise.all([bundle(src('main.ts'), made), bundle(src('spike/chime.ts'))]);
  // head.html: the title, metadata and font links; page.html: the markup
  const first = `<script>\n${scriptSafe(await bundle(src('first.ts')))}</script>`;
  const headLines = readFileSync(src('head.html'), 'utf8')
    .trimEnd()
    .split('\n')
    .map((l) => (l.startsWith('<!-- first.ts') ? first : l.startsWith('<!-- fonts:') ? fonts() : l));
  if (!headLines.includes(first)) throw new Error('head.html has no <!-- first.ts --> line');
  if (!headLines.some((l) => l.startsWith('<style>\n@font-face')))
    throw new Error('head.html has no <!-- fonts: --> line');
  const ABOUT = '<!-- about.html -->';
  const markup = readFileSync(src('page.html'), 'utf8');
  if (markup.split(ABOUT).length !== 2) throw new Error(`page.html should have ${ABOUT} once`);
  const body = markup.replace(ABOUT, () => aboutPage(readFileSync(src('about.html'), 'utf8')));
  const source = readFileSync(src('styles.css'), 'utf8');
  // (the style guide, which reads it, has it as written)
  const css = (await transform(source, { loader: 'css', minify: true, charset: 'utf8', target: 'es2022' })).code;
  const fragment = `${headLines.join('\n')}\n<style>\n${css}</style>\n${body}\n<script>\n${scriptSafe(app)}</script>\n`;
  const site = documentOf(null, headLines, css, body, app);
  mkdirSync(join(DIST, 'site'), { recursive: true });
  writeFileSync(join(DIST, 'bell-and-silence.html'), fragment);
  writeFileSync(join(DIST, 'site', 'index.html'), site);
  writeFileSync(join(DIST, 'site', '.nojekyll'), '');
  mkdirSync(join(DIST, 'site', 'about'), { recursive: true });
  writeFileSync(
    join(DIST, 'site', 'about', 'index.html'),
    // the address given before About was a page of the app: it opens the app there
    '<!doctype html>\n<html lang="en"><meta charset="utf-8"><title>About Bell &amp; Silence</title><meta http-equiv="refresh" content="0; url=/#about"><p><a href="/#about">About Bell &amp; Silence</a></p></html>\n',
  );
  for (const page of ['privacy', 'support', 'app']) {
    mkdirSync(join(DIST, 'site', page), { recursive: true });
    const html = readFileSync(src(`${page}.html`), 'utf8');
    writeFileSync(join(DIST, 'site', page, 'index.html'), skyPage(html, `${page}.html`));
  }
  // the sky page (a phone's screen saver: docs/design/sky.md), and the scenes its setting offers
  const sky = await bundle(src('sky/page.ts'), made);
  mkdirSync(join(DIST, 'site', 'sky'), { recursive: true });
  writeFileSync(
    join(DIST, 'site', 'sky', 'index.html'),
    readFileSync(src('sky/page.html'), 'utf8')
      .replace('/* styles.css */', () => css)
      .replace('/* page.ts */', () => scriptSafe(sky)),
  );
  writeFileSync(join(DIST, 'site', 'sky', 'scenes.json'), `${JSON.stringify(outsideScenes)}\n`);
  mkdirSync(join(DIST, 'site', 'review'), { recursive: true });
  writeFileSync(
    join(DIST, 'site', 'review', 'index.html'),
    skyPage(reviewPage(readFileSync(src('review.html'), 'utf8'), src('review.json')), 'review.html'),
  );
  // what is being reviewed, as it was handed over: the look, the audit of the whole app in it, and a page proposed (its first name leads to it)
  for (const it of ['sky', 'audit', 'sync', 'copies', 'time', 'join', 'day', 'whole', 'look', 'toasts', 'fresh'])
    cpSync(join(ROOT, 'review', it), join(DIST, 'site', 'review', it), { recursive: true });
  cpSync(src('app'), join(DIST, 'site', 'app'), { recursive: true });
  writeWaysIn(join(DIST, 'site'));
  await writeReader(join(DIST, 'site', 'join'));
  await buildGuide(headLines, source, body, made);
  // spike/chime: a test page for the chime, phone to laptop (src/spike)
  mkdirSync(join(DIST, 'site', 'spike', 'chime'), { recursive: true });
  writeFileSync(
    join(DIST, 'site', 'spike', 'chime', 'index.html'),
    readFileSync(src('spike/chime.html'), 'utf8').replace('/* chime.ts */', () => scriptSafe(chimeJs)),
  );
  return { ms: performance.now() - t0, bytes: Buffer.byteLength(fragment) };
}

async function once(): Promise<void> {
  const { ms, bytes } = await buildAll();
  process.stdout.write(
    `built dist/bell-and-silence.html and dist/site/index.html: ${(bytes / 1024).toFixed(0)} KB in ${ms.toFixed(0)} ms\n`,
  );
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await once();
  if (process.argv.includes('--watch')) {
    let timer: NodeJS.Timeout | undefined;
    watch(join(ROOT, 'src'), { recursive: true }, () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        once().catch((e: unknown) => process.stderr.write(`${e instanceof Error ? e.message : String(e)}\n`));
      }, 60);
    });
    process.stdout.write('watching src/\n');
  }
}
