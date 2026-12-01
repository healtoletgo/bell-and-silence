import assert from 'node:assert/strict';
import { test } from 'node:test';
import { project, STARS } from '../src/studio/scenes/stars.ts';

const at = (name: string): { x: number; y: number } => {
  const s = STARS.find((x) => x[0] === name);
  if (!s) throw new Error(`no ${name}`);
  return project(s[1], s[2]);
};

test('the stars are where they are: Orion as seen, east to the left', () => {
  const [betelgeuse, rigel, alnitak, mintaka] = ['Betelgeuse', 'Rigel', 'Alnitak', 'Mintaka'].map(at) as [
    { x: number; y: number },
    { x: number; y: number },
    { x: number; y: number },
    { x: number; y: number },
  ];
  // Betelgeuse stands above and to the left of Rigel
  assert.ok(betelgeuse.y > rigel.y && betelgeuse.x < rigel.x);
  // the belt runs from Mintaka (right, higher) to Alnitak (left, lower)
  assert.ok(alnitak.x < mintaka.x && alnitak.y < mintaka.y);
  // Sirius lies below and left of the belt; Aldebaran up and right
  assert.ok(at('Sirius').x < alnitak.x && at('Sirius').y < alnitak.y);
  assert.ok(at('Aldebaran').x > mintaka.x && at('Aldebaran').y > mintaka.y);
});

test('the catalog is the brightest only, each with a distance', () => {
  for (const [name, ra, dec, mag, ly] of STARS) {
    assert.ok(mag <= 4.5, name);
    assert.ok(ly > 0 && ra >= 0 && ra < 24 && dec >= -90 && dec <= 90, name);
  }
  assert.equal(new Set(STARS.map((s) => s[0])).size, STARS.length);
});
