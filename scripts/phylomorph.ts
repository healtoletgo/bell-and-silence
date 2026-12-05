// Build the scene and its three studies as single-file HTML pages. The scene and Body load the adjacent baked body.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(ROOT, 'src/phylomorph');
const DOCS = join(ROOT, 'docs/phylomorph');
const MARK = '<!-- SCENE SCRIPT -->';
const STUDIES = [
  ['ink', 'Ink'],
  ['plant', 'Plant'],
  ['body', 'Body'],
] as const;

function studyPage(key: string, name: string, css: string, content: string): string {
  const links = [
    '<a href="index.html">Phylomorph</a>',
    ...STUDIES.map(
      ([page, label]) => `<a href="${page}.html"${page === key ? ' aria-current="page"' : ''}>${label}</a>`,
    ),
    '<a href="scene.html">Open the scene</a>',
  ];
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${name} · Phylomorph</title>
<style>${css}</style>
</head>
<body>
<main>
<nav aria-label="Phylomorph design">${links.join(' ')}</nav>
${content.trim()}
</main>
${MARK}
</body>
</html>
`;
}

export async function buildPhylomorph(): Promise<string[]> {
  const css = readFileSync(join(SRC, 'studies/studies.css'), 'utf8');
  const pages = [
    { key: 'scene', entry: 'main.ts', html: readFileSync(join(SRC, 'page.html'), 'utf8') },
    ...STUDIES.map(([key, label]) => ({
      key,
      entry: `studies/${key}.ts`,
      html: studyPage(key, label, css, readFileSync(join(SRC, `studies/${key}.html`), 'utf8')),
    })),
  ];
  const output = await Promise.all(
    pages.map(async ({ key, entry, html }) => {
      const result = await build({
        entryPoints: [join(SRC, entry)],
        bundle: true,
        write: false,
        format: 'iife',
        target: 'es2022',
        legalComments: 'none',
        charset: 'utf8',
        minifyWhitespace: true,
      });
      const js = result.outputFiles[0]?.text;
      if (!js || !html.includes(MARK)) throw new Error(`Missing script or script marker for ${key}`);
      const path = join(DOCS, `${key}.html`);
      const page = html.replace(MARK, () => `<script>${js.replaceAll('</script', '<\\/script')}</script>`);
      return { key, path, page };
    }),
  );
  return output.map(({ key, path, page }) => {
    writeFileSync(path, page);
    return `docs/phylomorph/${key}.html (${(Buffer.byteLength(page) / 1024).toFixed(0)} KB)`;
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.stdout.write(`${(await buildPhylomorph()).join('\n')}\n`);
}
