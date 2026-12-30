// What others wrote: every line says where it is from, and the About page names every source.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { aboutPage } from '../scripts/about.ts';
import { PASSAGES } from '../src/passages.ts';
import { QUOTES } from '../src/quotes.ts';
import { linesOf } from '../src/sources.ts';

const page = readFileSync(new URL('../src/about.html', import.meta.url), 'utf8');

test('500 passages, no two alike, each a line and where it is from', () => {
  const lines = linesOf(PASSAGES);
  assert.equal(lines.length, 500);
  assert.equal(new Set(lines).size, 500);
  for (const l of [...lines, ...linesOf(QUOTES)]) {
    assert.match(l, /^\S.*[.!?”’] — \S.*\S$/, l);
    assert.ok(l.length <= 250, `${l.length} characters: ${l}`);
  }
});

test('a source is free to use, and old enough where it is not given', () => {
  for (const s of [...PASSAGES, ...QUOTES])
    assert.ok(
      s.licence === 'CC0 1.0' || (s.year.match(/\d{4}/g) ?? ['9999']).every((y) => Number(y) < 1931),
      `${s.work}: ${s.licence}, ${s.year}`,
    );
});

test('the About page links every source, and refuses a page without its places', () => {
  const html = aboutPage(page);
  for (const s of [...PASSAGES, ...QUOTES]) assert.ok(html.includes(`href="${s.url}"`), s.work);
  assert.ok(!html.includes('{{'));
  assert.throws(() => aboutPage(page.replace('{{quotes}}', '')), /\{\{quotes\}\} once/);
});
