import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

test('a dark scene by day takes every colour that day sets: none of day’s is left under light words', () => {
  const css = readFileSync('src/styles.css', 'utf8');
  const names = (start: string): Set<string> => {
    const at = css.indexOf(start);
    assert.ok(at >= 0, `styles.css has no ${start}`);
    return new Set(css.slice(at, css.indexOf('\n}', at)).match(/--[\w-]+(?=:)/g));
  };
  // the mark and the land are Home's alone: a practice shows neither
  const elsewhere = ['--mark', '--land', '--onland', '--onland2'];
  const dark = names('.practice.dark {');
  const left = [...names(':root[data-theme="day"] {')].filter((n) => !dark.has(n) && !elsewhere.includes(n));
  assert.deepEqual(left, []);
});
