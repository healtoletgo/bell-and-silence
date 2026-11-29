// Words over a scene: they pick the side that reads, and do not flip on small changes.
import assert from 'node:assert/strict';
import test from 'node:test';
import { judge, type Words } from '../src/studio/legible.ts';
import { rgb } from '../src/studio/sky.ts';

const w = (): Words => ({
  el: null as unknown as HTMLElement,
  ink: { value: 0, velocity: 0 },
  halo: { value: 0, velocity: 0 },
  side: 0,
  under: null,
  written: '',
});
const flat = (hex: string) => ({ dark: rgb(hex), light: rgb(hex), mean: rgb(hex) });

test('on a pale scene the words go dark; on a dark one they stay light', () => {
  const a = w();
  judge(a, flat('#f4efe4'));
  assert.equal(a.side, 1);
  const b = w();
  judge(b, flat('#101820'));
  assert.equal(b.side, 0);
});

test('a middling scene does not flip the words back and forth', () => {
  const a = w();
  judge(a, flat('#777777'));
  const first = a.side;
  for (const hex of ['#7a7a7a', '#747474', '#797979', '#757575']) judge(a, flat(hex));
  assert.equal(a.side, first);
});
