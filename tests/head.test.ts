// One shell for every page: only pages.ts makes a page's head (an owner's rule: heads that can differ
// are drawn by different code).
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path: string): string => readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8');

test('page.html has no header, h1 or page title of its own', () => {
  // the bell's details have headings of their own; a page's head is a header, an h1 or an h2
  assert.deepEqual(read('page.html').match(/<(header|h1|h2)\b(?![^>]*class="wm")[^>]*>/g), null);
});

test('only pages.ts makes a header', () => {
  const files = readdirSync(new URL('../src/studio', import.meta.url), { recursive: true, encoding: 'utf8' })
    .filter((f) => f.endsWith('.ts'))
    .map((f) => `studio/${f}`);
  assert.ok(files.length > 20);
  for (const f of [...files, 'dom.ts', 'main.ts'])
    assert.doesNotMatch(
      read(f),
      /(el|createElement)\(\s*['"`](header|h1)['"`]|<header|<h1|el\([^)]*['"`]head['"`]|class(Name)?\s*=\s*['"`]head\b|classList\.add\(\s*['"`]head['"`]/,
      f,
    );
  assert.equal(read('pages.ts').match(/el\('header'/g)?.length, 1);
});

test('no page styles the head or its title its own way', () => {
  const css = read('styles.css').replace(/\/\*[\s\S]*?\*\//g, '');
  const pages = /(\.(home|practice|editor|ehead|time|sync|about|page)\b|#(home|practice|editor|time|sync|about)\b)/;
  let titles = 0;
  for (const [, selector = '', body = ''] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g))
    for (const one of selector.split(/,(?![^(]*\))/)) {
      assert.doesNotMatch(one, new RegExp(`${pages.source}[^,]*\\.head\\b`), `${one.trim()} reaches into the head`);
      if (!/(\.head|\.htitle|\.hname)\b/.test(one) || !/(^|;)\s*font(-size)?\s*:/.test(body)) continue;
      if (/h2$|\.hname$/.test(one.trim())) {
        titles++;
        assert.doesNotMatch(one, pages, `${one.trim()} sizes the title for one page`);
      }
    }
  assert.equal(titles, 1, 'one rule sizes a page’s title');
});

test('only pages.ts makes the sky behind a page of words, and no page styles it its own way', () => {
  for (const f of readdirSync(new URL('../src/studio', import.meta.url), { recursive: true, encoding: 'utf8' }))
    if (f.endsWith('.ts')) assert.doesNotMatch(read(`studio/${f}`), /el\(\s*'\w+',\s*'sky'/, f);
  const css = read('styles.css').replace(/\/\*[\s\S]*?\*\//g, '');
  for (const [, selector = ''] of css.matchAll(/([^{}]+)\{[^{}]*\}/g))
    assert.doesNotMatch(selector, /(\.(about|sync)\b|#(about|sync)\b)[^,]*\.sky\b/, selector.trim());
});
