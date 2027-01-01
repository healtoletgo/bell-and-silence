// One code for one thing: what would be a second way to do it is refused.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { asName, renames } from '../src/rename.ts';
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

test('a name is changed in one way: src/rename.ts', () => {
  const fields = files.filter(([, s]) => /'contenteditable', '|'sname'\);/.test(s));
  assert.deepEqual(fields.map(([f]) => f).sort(), ['pages.ts', 'studio/time-page.ts'], 'where a name can be typed in');
  for (const [f, s] of fields) assert.match(s, /\brenames\(/, `${f} uses renames (rename.ts)`);
  assert.equal(asName('  two \n words '), 'two words');
});

test('a name is kept once, though keeping it takes the field away (and so leaves it again)', () => {
  const heard = new Map<string, (e: unknown) => void>();
  const tell = (k: string, e: unknown): void => heard.get(k)?.(e);
  const field = {
    textContent: '',
    scrollLeft: 0,
    addEventListener: (k: string, f: (e: unknown) => void) => heard.set(k, f),
    blur: () => tell('blur', {}),
  };
  const kept: string[] = [];
  const press = (key: string): void =>
    tell('keydown', { key, preventDefault: () => undefined, stopPropagation: () => undefined });
  const had = globalThis.HTMLInputElement;
  globalThis.HTMLInputElement = class {} as typeof HTMLInputElement;
  try {
    renames(field as unknown as HTMLElement, {
      kept: '',
      byDefault: 'Sit',
      keep: (v) => {
        kept.push(v);
        if (kept.length < 9) field.blur();
      },
    });
  } finally {
    globalThis.HTMLInputElement = had;
  }
  assert.equal(field.textContent, 'Sit');
  field.textContent = ' Morning  rain ';
  press('Enter');
  assert.deepEqual([kept, field.textContent], [['Morning rain'], 'Morning rain']);
  field.textContent = 'Nonsense';
  press('Escape');
  assert.deepEqual([kept.length, field.textContent], [1, 'Morning rain']);
  field.textContent = '';
  press('Enter');
  assert.deepEqual([kept, field.textContent], [['Morning rain', ''], 'Sit'], 'emptied, the default is back');
});

test('two typefaces, each named once: what is read, and what is used', () => {
  const css = readFileSync(new URL('styles.css', SRC), 'utf8');
  const faces = [...css.matchAll(/^ {2}(--f-[\w-]+):/gm)].map((m) => m[1]);
  assert.deepEqual([...new Set(faces)].sort(), ['--f-body', '--f-mono', '--f-read']);
});

test('what a copied report takes from the browser is what the app keeps there', () => {
  const state = files.find(([f]) => f === 'studio/state.ts')?.[1] ?? '';
  const named = [...(/const KEPT = \[([^\]]*)\]/.exec(state)?.[1] ?? '').matchAll(/'([^']+)'/g)].map((m) => m[1] ?? '');
  assert.ok(named.length > 5, 'the list was read');
  const elsewhere = files.filter(([f]) => f !== 'studio/state.ts').map(([, s]) => s);
  assert.deepEqual(
    named.filter((k) => !elsewhere.some((s) => s.includes(`'${k.replace('.damaged', '')}'`))),
    [],
    'kept nowhere',
  );
});
