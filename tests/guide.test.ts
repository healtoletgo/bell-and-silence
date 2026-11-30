// The style guide reads the colour tokens from the stylesheet in both themes, as theme.ts sets them.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { guideData } from '../scripts/guide-data.ts';

test('the guide reads each token by night and by day', () => {
  const { tokens } = guideData(readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8'));
  const bg = tokens.find((t) => t.name === '--bg');
  assert.ok(bg, '--bg is a token');
  assert.notEqual(bg.night, bg.day, 'the page ground differs between night and day');
});
