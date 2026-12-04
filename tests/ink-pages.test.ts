// Every design page that carries the ink core carries the one src/ink makes now (npm run build sets it).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { coreIn, inkBundle, inkPages } from '../scripts/ink-pages.ts';

test('every page with the ink core carries the current one', async () => {
  const js = await inkBundle();
  for (const p of inkPages())
    assert.ok(coreIn(readFileSync(p, 'utf8')) === js, `${p} carries an old ink core: npm run build`);
});
