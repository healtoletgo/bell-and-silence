// The site's pages that stand alone are styled by one sheet, in the app's own colours.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (f: string): string => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');

test('a page that stands alone has no colours of its own, and styles nothing the pages share', () => {
  const shared = [...read('site.css').matchAll(/^([^\s/*}][^{]*?)\s*\{/gm)].map((m) => (m[1] ?? '').trim());
  assert.ok(shared.includes('body') && shared.includes('h1'), 'site.css was read');
  for (const page of ['privacy', 'support', 'app', 'review']) {
    const html = read(`${page}.html`);
    assert.ok(!/--(bg|ink|muted|line|select|button)\s*:/.test(html), `${page}.html sets one of the app's colours`);
    for (const rule of ['body', 'h1', 'a', '.mark', 'footer'])
      assert.ok(
        !new RegExp(`^\\s*${rule.replace('.', '\\.')}\\s*\\{`, 'm').test(html),
        `${page}.html styles ${rule} itself`,
      );
  }
  assert.ok(!/#[0-9a-f]{3,8}\b/i.test(read('site.css')), 'site.css names a colour itself');
});
