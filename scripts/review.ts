// The page to review from (dist/site/review/): what has been done to the app, what is being done, and what waits for Shawn,
// from src/review.json. Nothing links to it and search engines are asked to pass it by, but the site is public: nothing private
// goes in it. DESIGN.md, "To review".
import { readFileSync } from 'node:fs';
import { asText } from './about.ts';

interface Item {
  name: string;
  what: string;
  /** where to see it: words, address */
  look: [string, string][];
  /** what is Shawn's to judge */
  judge: string;
}
interface Review {
  updated: string;
  parts: { title: string; about: string; items: Item[] }[];
  /** what was decided for Shawn, and why: may be changed */
  decided: [string, string][];
  /** what waits for Shawn */
  waits: [string, string][];
}

const PLACE = '<!-- review.json -->';
const item = (name: string, inner: string): string => `<div class="item"><h3>${asText(name)}</h3>${inner}</div>`;
const pairs = (all: [string, string][]): string =>
  all.map(([name, why]) => item(name, `<p>${asText(why)}</p>`)).join('\n');

export function reviewPage(html: string, file: string): string {
  if (html.split(PLACE).length !== 2) throw new Error(`review.html should have ${PLACE} once`);
  const r = JSON.parse(readFileSync(file, 'utf8')) as Review;
  for (const key of ['updated', 'parts', 'decided', 'waits'] as const)
    if (!r[key]) throw new Error(`${file} has no ${key}`);
  const parts = r.parts.map((p) => {
    const items = p.items.map((i) => {
      const links = i.look.map(([words, url]) => `<a href="${asText(url)}">${asText(words)}</a>`).join('');
      return item(
        i.name,
        `<p>${asText(i.what)}</p><p class="judge">Yours to judge: ${asText(i.judge)}</p>${links ? `<p class="look">${links}</p>` : ''}`,
      );
    });
    return `<h2>${asText(p.title)}</h2><p class="about">${asText(p.about)}</p>\n${items.join('\n')}`;
  });
  const said = [
    `<p class="when">Updated ${asText(r.updated)}</p>`,
    '<h2>Waiting for you</h2>',
    pairs(r.waits),
    ...parts,
    '<h2>Decided for you</h2><p class="about">You accepted these for now. Any of them can change.</p>',
    pairs(r.decided),
  ];
  return html.replace(PLACE, () => said.join('\n'));
}
