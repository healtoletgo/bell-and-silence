// One code for one thing: what would be a second way to do it is refused.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { fmtDate } from '../src/score/names.ts';
import { nothingMatches, numberSaid } from '../src/time/words.ts';

const SRC = new URL('../src/', import.meta.url);
/** Every TypeScript file of the app, by its path in src/, with its words. */
const files: [string, string][] = readdirSync(SRC, { recursive: true })
  .map(String)
  .filter((f) => f.endsWith('.ts'))
  .map((f) => [f, readFileSync(new URL(f, SRC), 'utf8')]);

test('dates and numbers are written by one pair of functions, in English figures on every device', () => {
  assert.equal(numberSaid(1204), '1,204');
  assert.equal(fmtDate(new Date(2026, 11, 22), 2026), 'Dec 22');
  assert.equal(fmtDate(new Date(2026, 11, 22)), 'Dec 22 2026');
  const own = files.filter(([f, s]) => f !== 'time/words.ts' && /\.toLocale(Date|Time)?String\(/.test(s));
  assert.deepEqual(
    own.map(([f]) => f),
    [],
    'use numberSaid (time/words.ts) or fmtDate (score/names.ts)',
  );
  const months = files.filter(([, s]) => /'Jan(uary)?',\s*'Feb/.test(s));
  assert.deepEqual(
    months.map(([f]) => f),
    ['score/names.ts'],
    'the months are named once',
  );
});

test('a search that finds nothing says so in one way', () => {
  assert.equal(nothingMatches(' rain '), 'Nothing matches ‘rain’.');
  const own = files.filter(([f, s]) => f !== 'time/words.ts' && /[`'"]Nothing (matches|with|found for)\b/.test(s));
  assert.deepEqual(
    own.map(([f]) => f),
    [],
    'use nothingMatches (time/words.ts)',
  );
});

test('a word pressed on a scene is one pill', () => {
  const css = readFileSync(new URL('styles.css', SRC), 'utf8');
  const pedit = /\n\.pedit \{([^}]*)\}/.exec(css)?.[1] ?? '';
  assert.ok(pedit.includes('position'), '.pedit was read');
  assert.ok(!/background|color|font|border/.test(pedit), '.pedit only says where it stands; .scenepill how it looks');
  assert.ok(!/\.pword\b/.test(css), '.pword is .scenepill now');
});
