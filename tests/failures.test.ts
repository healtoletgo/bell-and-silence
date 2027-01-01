// The failure policy (DESIGN.md, "When something goes wrong"), held by the source: no catch drops
// its error unless a comment beside it says why, starting "quiet:". (The console is Biome's noConsole.)
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

const ROOTS = ['src', 'desktop', 'scripts', 'ios/App/App', 'ios/App/Session', 'ios/App/Shared', 'ios/App/Watch'].concat(
  ['android/app/src/main/java', 'android/wear/src'],
);
/** What drops an error, by the language. In Swift and Java and Kotlin, `catch` binds the error, so only
 *  an empty one drops it (a comment alone is empty). */
const EMPTY = /\bcatch\s*(\([^)]*\))?\s*\{(\s|\/\/[^\n]*|\/\*[\s\S]*?\*\/)*\}/g;
const SILENT: Record<string, RegExp[]> = {
  ts: [/\bcatch\s*\{|\.catch\(\(\)\s*=>/g],
  html: [/\bcatch\s*\{|\.catch\(\(\)\s*=>/g],
  swift: [/\btry\?/g, EMPTY],
  java: [EMPTY],
  kt: [EMPTY, /\brunCatching\b/g],
};

test('every catch that drops its error says why, as "quiet:"', () => {
  for (const root of ROOTS) {
    const at = new URL(`../${root}/`, import.meta.url);
    for (const f of readdirSync(at, { recursive: true }) as string[]) {
      const ways = SILENT[f.split('.').pop() ?? ''];
      // ios/App/App/public is the built site, copied in by `npm run wrap`: src/ is read as itself
      if (!ways || f.startsWith('public/')) continue;
      const text = readFileSync(new URL(f, at), 'utf8');
      const lines = text.split('\n');
      for (const way of ways) {
        for (const m of text.matchAll(way)) {
          // the line before, every line of it, and the line after
          const first = text.slice(0, m.index).split('\n').length - 1;
          const last = first + m[0].split('\n').length - 1;
          const near = lines.slice(Math.max(0, first - 1), last + 2).join('\n');
          assert.match(near, /quiet:/, `${root}/${f}:${first + 1} drops an error without saying why ("quiet: …")`);
        }
      }
    }
  }
});
