// Words people read use the curly apostrophe (’), in one voice with the rest.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

const root = new URL('..', import.meta.url).pathname;
const walk = (d: string): string[] =>
  readdirSync(root + d, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(`${d}/${e.name}`) : [`${d}/${e.name}`],
  );
// the guide is the makers' page; the privacy page's words change only with its owner's word
const LEFT_OUT = /^src\/(guide\/|privacy\.html$)/;
const APOSTROPHE = /[A-Za-z]\\?'(t|s|re|ll|ve|d|m)\b/;

test('no straight apostrophe in a shown word', () => {
  const bad: string[] = [];
  for (const f of [
    ...walk('src'),
    ...walk('android/app/src/main/java'),
    ...walk('android/wear/src/main'),
    ...walk('ios/App'),
  ]) {
    // (public/: the built site copied into a phone project, made anew by each wrap)
    if (!/\.(ts|html|java|kt|swift)$/.test(f) || f.includes('/public/') || LEFT_OUT.test(f)) continue;
    const s = readFileSync(root + f, 'utf8').replace(/\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->/g, (m) =>
      m.replace(/[^\n]/g, ' '),
    );
    s.split('\n').forEach((line, i) => {
      const code = line.replace(/(^|\s)\/\/.*$/, '');
      // a web page's lines are words; a program's words are in its strings
      const words = f.endsWith('.html')
        ? [code]
        : [...code.matchAll(/"((?:\\.|[^"\\])*)"|`((?:\\.|[^`\\])*)`|'((?:\\.|[^'\\])*)'/g)].map(
            (m) => m[1] ?? m[2] ?? m[3] ?? '',
          );
      if (words.some((w) => APOSTROPHE.test(w))) bad.push(`${f}:${i + 1}`);
    });
  }
  assert.deepEqual(bad, []);
});
