// The About page's words (src/about.html) with its lists, written from what the app itself shows (src/passages.ts, src/quotes.ts) and the
// typefaces' own licence files, so the page and the app cannot disagree.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PASSAGES } from '../src/passages.ts';
import { QUOTES } from '../src/quotes.ts';
import { linesOf, type TextSource } from '../src/sources.ts';

const FONTS = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'fonts');

export const asText = (s: string): string =>
  s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

function entry(s: TextSource): string {
  for (const k of ['work', 'year', 'licence', 'url'] as const)
    if (!s[k]) throw new Error(`about: the source “${s.work || s.url}” has no ${k}`);
  if (!s.url.startsWith('https://')) throw new Error(`about: “${s.work}” has the url ${s.url}, not an https one`);
  if (!s.lines.length) throw new Error(`about: “${s.work}” has no lines`);
  const by = [s.author, s.translator && `translated by ${s.translator}`, s.year].filter((x) => x !== undefined);
  const right = s.licence === 'CC0 1.0' ? 'CC0 1.0' : 'Public domain';
  return `<li><a href="${asText(s.url)}" target="_blank" rel="noopener">${asText(s.work)}</a><span>${asText(by.join(', '))}. ${right}.</span></li>`;
}
// about.ts (studio) draws these as rows of the app's one list
const list = (sources: readonly TextSource[]): string =>
  `<ul class="sources">\n${sources.map(entry).join('\n')}\n</ul>`;

/** Each typeface's notice, then the one licence they share, whole (its terms ask that it goes with the fonts). */
function typefaces(): string {
  const files = ['alegreya', 'alegreyasans', 'ibmplexmono'].map((f) =>
    readFileSync(join(FONTS, `OFL-${f}.txt`), 'utf8'),
  );
  const notices = files.map((t) => (t.split('\n')[0] ?? '').trim());
  for (const n of notices) if (!n.startsWith('Copyright')) throw new Error(`about: a typeface's notice reads “${n}”`);
  const terms = files.map((t) => t.slice(t.indexOf('SIL OPEN FONT LICENSE Version 1.1')).trim());
  if (new Set(terms.map((t) => t.replace(/\s+/g, ' '))).size !== 1)
    throw new Error('about: the typefaces’ licences differ; show each');
  return `<div class="prose">\n${notices.map((n) => `<p>${asText(n)}</p>`).join('\n')}\n</div>\n<details><summary>The licence</summary><pre>${asText(terms[0] ?? '')}</pre></details>`;
}

export function aboutPage(page: string): string {
  const fill: Record<string, string> = {
    'passage-count': String(linesOf(PASSAGES).length),
    passages: list(PASSAGES),
    quotes: list(QUOTES),
    typefaces: typefaces(),
  };
  let out = page;
  for (const [k, v] of Object.entries(fill)) {
    if (page.split(`{{${k}}}`).length !== 2) throw new Error(`about.html should have {{${k}}} once`);
    out = out.replace(`{{${k}}}`, () => v);
  }
  return out;
}
