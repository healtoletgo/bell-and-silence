// One row for every list: only row.ts makes one (an owner's rule: what is drawn twice can differ).
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path: string): string => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const sources = (): string[] =>
  readdirSync(new URL('../src/studio', import.meta.url), { recursive: true, encoding: 'utf8' })
    .filter((f) => f.endsWith('.ts'))
    .map((f) => `src/studio/${f}`);

test('only row.ts makes a row or a list', () => {
  for (const f of [...sources(), 'src/dom.ts', 'src/pages.ts', 'src/main.ts'])
    assert.doesNotMatch(
      read(f),
      /el\(\s*'(ul|ol)',\s*'rows'|el\(\s*'(div|button|a)',\s*'(ritem|ropen|rmore)'|class="(rows|ritem|ropen)/,
      f,
    );
  assert.doesNotMatch(read('scripts/about.ts'), /class="(rows|ritem|ropen)/);
});

test('in a row the act comes before what opens, and neither holds the other', () => {
  const row = read('src/row.ts');
  assert.ok(row.indexOf('top.append(spec.act)') < row.indexOf('top.append(open)'), 'act precedes open');
  // the act goes beside what opens, never into it
  assert.doesNotMatch(row, /open\.append\([^)]*spec\.act/);
  assert.doesNotMatch(read('src/styles.css'), /\border:\s*-1\b/);
});

test('the rows that row.ts replaced are gone', () => {
  const gone = /\b(citem|crow|ctext|splace|stop|schev|sadds|ckicker)\b/;
  const css = read('src/styles.css').replace(/\/\*[\s\S]*?\*\//g, '');
  for (const [, selector = ''] of css.matchAll(/([^{}]+)\{[^{}]*\}/g))
    assert.doesNotMatch(
      selector.replace(/\.(?=\d)/g, ''),
      new RegExp(`\\.${gone.source}|\\.acol li\\b`),
      selector.trim(),
    );
  const made = new RegExp(`el\\(\\s*'\\w+',\\s*['\`][^'\`\\n]*\\b${gone.source.slice(2, -2)}\\b`);
  for (const f of sources()) assert.doesNotMatch(read(f), made, f);
});
