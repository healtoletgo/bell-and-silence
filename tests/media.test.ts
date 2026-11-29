// Pictures that are videos: decided by the file, fitted like any picture
import assert from 'node:assert/strict';
import test from 'node:test';
import { isVideo } from '../src/studio/media.ts';
import { cover, sceneOf } from '../src/studio/scene.ts';

test('a video is known by its file: its type, or its name when it has no type', () => {
  assert.ok(isVideo('video/mp4', 'waves'));
  assert.ok(isVideo('video/quicktime', 'waves.jpg'), 'the type wins over the name');
  assert.ok(!isVideo('image/jpeg', 'waves.mp4'));
  assert.ok(isVideo('', 'waves.MOV'));
  assert.ok(isVideo('', 'https://example.org/a/waves.webm?v=2'));
  assert.ok(isVideo('', 'data:video/mp4;base64,AAAA'));
  assert.ok(!isVideo('', 'https://example.org/mp4/waves.jpg'));
  assert.ok(!isVideo('', 'data:image/svg+xml,<svg/>'));
});

test('a video is not a new shape of choice: it is a picture', () => {
  const m = { name: 'waves.mp4', src: 'asset:a1' };
  assert.deepEqual(sceneOf(m), { draw: 'picture', media: m });
});

test('a picture covers the canvas: filled, centred, cropped on one axis only', () => {
  assert.deepEqual(cover(1920, 1080, 960, 540), { x: 0, y: 0, w: 960, h: 540 });
  // wide picture, tall canvas: the sides are cropped
  assert.deepEqual(cover(200, 100, 100, 100), { x: -50, y: 0, w: 200, h: 100 });
  // tall picture, wide canvas: top and bottom are cropped
  assert.deepEqual(cover(100, 200, 100, 100), { x: 0, y: -50, w: 100, h: 200 });
});
