// The lock screen's scene (src/studio/lock-scene.ts): the practice's first, never a person's own picture.
import assert from 'node:assert/strict';
import test from 'node:test';
import type { Layout } from '../src/score/index.ts';
import { lockScene } from '../src/studio/lock-scene.ts';

const showing = (...src: string[]): Layout =>
  ({ events: src.map((s, t) => ({ t, kind: 'image', id: s, choice: { src: s, name: s } })) }) as unknown as Layout;

test('the first scene, not a later one', () => {
  assert.deepEqual(lockScene(showing('scene:ocean', 'scene:space'), undefined), { draw: 'drawn', name: 'ocean' });
});

test('a person’s own picture is never on the lock screen: hills', () => {
  assert.deepEqual(lockScene(showing('asset:mine'), undefined), { draw: 'drawn', name: 'hills' });
});

const dark = { src: 'scene:colour:#000000', name: 'Darkness' };

test('darkness stays dark, and so does a practice with no scene', () => {
  assert.equal(lockScene(showing('scene:colour:#000000'), undefined).draw, 'colour');
  assert.equal(lockScene(showing(), dark as never).draw, 'colour');
});
