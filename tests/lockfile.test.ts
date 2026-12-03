// The lock file must hold what npm ci on Linux (the Pages build) asks for. npm on macOS has twice
// left out electron-winstaller's optional @electron/windows-sign and what it needs, and the site then
// stopped deploying; the fix is a lock made afresh (rm -rf node_modules package-lock.json; npm install).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

test('the lock file holds the optional packages Linux asks for', () => {
  const lock = JSON.parse(readFileSync(new URL('../package-lock.json', import.meta.url), 'utf8')) as {
    packages: Record<string, unknown>;
  };
  for (const p of ['@electron/windows-sign', 'postject', 'cross-dirname'])
    assert.ok(`node_modules/${p}` in lock.packages, `package-lock.json lacks ${p}: make it afresh`);
});
