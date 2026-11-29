// Every element the app looks up by id exists in the page exactly once, with the tag the table says.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { IDS, type Id } from '../src/dom.ts';

const page = readFileSync(new URL('../src/page.html', import.meta.url), 'utf8');

test('every id in the table is in page.html once, on the right tag', () => {
  for (const [id, tag] of Object.entries(IDS) as [Id, string][]) {
    const found = [...page.matchAll(new RegExp(`<([a-z0-9]+)\\b[^>]*\\bid="${id}"`, 'g'))].map((m) => m[1]);
    assert.equal(found.length, 1, `id "${id}" appears ${found.length} times in page.html`);
    assert.equal(found[0], tag, `#${id} is a <${found[0]}>, the table says <${tag}>`);
  }
});

test('every id in page.html is in the table, once', () => {
  const ids = [...page.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1] ?? '');
  const seen = new Set<string>();
  for (const id of ids) {
    assert.ok(!seen.has(id), `id "${id}" is duplicated`);
    assert.ok(Object.hasOwn(IDS, id), `id "${id}" is in page.html but not in IDS`);
    seen.add(id);
  }
});
