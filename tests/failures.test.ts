// The failure policy (DESIGN.md, "When something goes wrong"), held by the source: no catch drops
// its error unless a comment beside it says why, starting "quiet:". (The console is Biome's noConsole.)
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

const SRC = new URL('../src/', import.meta.url);
const sources = (readdirSync(SRC, { recursive: true }) as string[]).filter((f) => /\.(ts|html)$/.test(f));
/** A catch that keeps nothing of the error: `catch {` or `.catch(() => …)`. */
const SILENT = /\bcatch\s*\{|\.catch\(\(\)\s*=>/;

test('every catch that drops its error says why, as "quiet:"', () => {
  for (const f of sources) {
    const lines = readFileSync(new URL(f, SRC), 'utf8').split('\n');
    lines.forEach((line, i) => {
      if (!SILENT.test(line)) return;
      const near = lines.slice(Math.max(0, i - 1), i + 2).join('\n');
      assert.match(near, /quiet:/, `src/${f}:${i + 1} drops an error without saying why ("quiet: …")`);
    });
  }
});
