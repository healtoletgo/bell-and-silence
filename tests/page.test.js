// Every element the app looks up by id exists in the page, exactly once.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('every id the app uses exists in the page', () => {
  const app = ['app.js', 'studio.js'].map((f) => fs.readFileSync(path.join(__dirname, '../src', f), 'utf8')).join('\n');
  const page = fs.readFileSync(path.join(__dirname, '../src/page.html'), 'utf8');
  const used = new Set([...app.matchAll(/\$\('([A-Za-z][\w-]*)'\)/g)].map((m) => m[1]));
  for (const s of ['A', 'B']) for (const pre of ['slot', 'name', 'meta']) used.add(pre + s);   // built as $(pre + s)
  used.delete('bell-engine');   // added by build.sh
  const made = new Set([...app.matchAll(/id="([A-Za-z][\w-]*)"/g)].map((m) => m[1]));   // built by the app itself
  for (const id of used) {
    if (made.has(id)) continue;
    const n = (page.match(new RegExp(`id="${id}"`, 'g')) || []).length;
    assert.equal(n, 1, `id "${id}" appears ${n} times in page.html`);
  }
});
