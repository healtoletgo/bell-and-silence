// Builds the Phylomorph scene page (docs/phylomorph/scene.html): src/phylomorph, with the ink core, as one script in its
// shell, so the page is one file that opens from disk. About a tenth of a second.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = await build({
  entryPoints: [join(ROOT, 'src/phylomorph/main.ts')],
  bundle: true,
  write: false,
  format: 'iife',
  target: 'es2022',
  legalComments: 'none',
  charset: 'utf8',
  minifyWhitespace: true,
});
const js = out.outputFiles[0]?.text;
if (!js) throw new Error('no scene bundle');
const shell = readFileSync(join(ROOT, 'src/phylomorph/page.html'), 'utf8');
const MARK = '<!-- SCENE SCRIPT -->';
if (!shell.includes(MARK)) throw new Error('the shell has no script mark');
const html = shell.replace(MARK, () => `<script>${js.replaceAll('</script', '<\\/script')}</script>`);
writeFileSync(join(ROOT, 'docs/phylomorph/scene.html'), html);
process.stdout.write(`docs/phylomorph/scene.html ${(html.length / 1024).toFixed(0)} KB\n`);
