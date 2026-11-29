// Build the one-page app. The render worker is bundled first and inlined as a string; the page is
// the markup, the styles and the app bundle in one file. Writes:
//   dist/bell-and-silence.html   the page as the claude.ai artifact takes it (the viewer adds the skeleton)
//   dist/site/index.html         the same page as a whole document, for GitHub Pages
// --watch rebuilds on every change under src/.
import { mkdirSync, readFileSync, watch, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, type Plugin } from 'esbuild';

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
} as const;

async function bundle(entry: string, plugins: Plugin[] = []): Promise<string> {
  const out = await build({ ...common, entryPoints: [entry], plugins });
  const file = out.outputFiles[0];
  if (!file) throw new Error(`no output for ${entry}`);
  return file.text;
}

/** Inline text in a <script> safely. */
const scriptSafe = (js: string): string => js.replaceAll('</script', '<\\/script');

const ICON =
  "%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 72'%3E%3Ccircle cx='50' cy='11' r='9.5' fill='%23d6a64b'/%3E%3Cpath d='M47 68C22 68 5 50 6 22c24 1 41 18 41 46z' fill='%233f533a'/%3E%3Cpath d='M53 68c25 0 42-18 41-46-24 1-41 18-41 46z' fill='%237a8f63'/%3E%3C/svg%3E";

export async function buildAll(): Promise<{ ms: number; bytes: number }> {
  const t0 = performance.now();
  const worker = await bundle(src('bells/worker.ts'));
  const virtualWorker: Plugin = {
    name: 'virtual-worker',
    setup(b) {
      b.onResolve({ filter: /^virtual:worker$/ }, () => ({ path: 'worker', namespace: 'virtual' }));
      b.onLoad({ filter: /.*/, namespace: 'virtual' }, () => ({
        contents: `export default ${JSON.stringify(worker)};`,
        loader: 'js',
      }));
    },
  };
  const app = await bundle(src('main.ts'), [virtualWorker]);
  const page = readFileSync(src('page.html'), 'utf8');
  const css = readFileSync(src('styles.css'), 'utf8');
  // the head-like lines at the top of page.html (title, meta, links) go in the document's head
  const lines = page.split('\n');
  const headLines = lines.filter((l) => /^<(title|meta|link)\b/.test(l.trim()));
  const body = lines.filter((l) => !/^<(title|meta|link)\b/.test(l.trim())).join('\n');
  const fragment = `${headLines.join('\n')}\n<style>\n${css}</style>\n${body}\n<script>\n${scriptSafe(app)}</script>\n`;
  const site = [
    '<!doctype html>',
    '<html lang="en">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">',
    '<meta name="theme-color" content="#fbf9f4">',
    `<link rel="icon" href="data:image/svg+xml,${ICON}">`,
    ...headLines,
    `<style>\n${css}</style>`,
    '</head>',
    '<body>',
    body,
    `<script>\n${scriptSafe(app)}</script>`,
    '</body>',
    '</html>',
    '',
  ].join('\n');
  mkdirSync(join(DIST, 'site'), { recursive: true });
  writeFileSync(join(DIST, 'bell-and-silence.html'), fragment);
  writeFileSync(join(DIST, 'site', 'index.html'), site);
  writeFileSync(join(DIST, 'site', '.nojekyll'), '');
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
