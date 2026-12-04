// The ink core in the single-file design pages (docs/ink/core.html, section 5). Every page under docs/ that carries
// <script id="ink-core"></script> gets src/ink bundled into that element, as one script that sets the global Ink. A page is
// rewritten only when its core differs; tests/ink-pages.test.ts fails if any page carries a core other than this one.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OPEN = '<script id="ink-core">';
const CLOSE = '</script>';

/** The core as one script for a page. */
export async function inkBundle(): Promise<string> {
  const out = await build({
    entryPoints: [join(ROOT, 'src/ink/index.ts')],
    bundle: true,
    write: false,
    format: 'iife',
    globalName: 'Ink',
    target: 'es2022',
    legalComments: 'none',
    charset: 'utf8',
  });
  const js = out.outputFiles[0]?.text;
  if (!js) throw new Error('no ink bundle');
  return `\n// The ink core (src/ink), set here by npm run build. Do not edit: change src/ink and build.\n${js.replaceAll('</script', '<\\/script')}`;
}

/** Every page under docs/ that carries the core's element. */
export function inkPages(): string[] {
  const out: string[] = [];
  const walk = (dir: string): void => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.html') && readFileSync(p, 'utf8').includes(OPEN)) out.push(p);
    }
  };
  walk(join(ROOT, 'docs'));
  return out.sort();
}

/** The core a page carries now. */
export function coreIn(html: string): string | null {
  const i = html.indexOf(OPEN);
  if (i < 0) return null;
  const j = html.indexOf(CLOSE, i + OPEN.length);
  return j < 0 ? null : html.slice(i + OPEN.length, j);
}

/** Set the core into every page that carries it; says which pages changed. */
export async function setInk(): Promise<string[]> {
  const js = await inkBundle();
  const changed: string[] = [];
  for (const p of inkPages()) {
    const html = readFileSync(p, 'utf8');
    const now = coreIn(html);
    if (now === null || now === js) continue;
    const i = html.indexOf(OPEN) + OPEN.length;
    writeFileSync(p, html.slice(0, i) + js + html.slice(i + now.length));
    changed.push(relative(ROOT, p));
  }
  return changed;
}
